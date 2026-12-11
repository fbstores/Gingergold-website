// Abonnementen. Wij plannen de leveringen zelf; Stripe bewaart alleen de betaalmethode
// (iDEAL wordt SEPA-incasso, of creditcard). Zo kan de klant alles zelf: overslaan,
// verschuiven, pauzeren, inhoud wijzigen, opzeggen.
const db = require('./db');
const T = require('./time');
const settings = require('./settings');
const delivery = require('./delivery');
const pricing = require('./pricing');
const orders = require('./orders');
const payments = require('./payments');
const mail = require('./mail');
const { html, euro } = require('./html');

const FREQUENCIES = [1, 2, 3, 4]; // Frank (9 dec): max 4 weken, langer is het sap niet houdbaar.
const CANCEL_REASONS = ['Te duur', 'Te sterk', 'Ik heb nog genoeg', 'Ik drink het minder vaak', 'Niet tevreden over de levering', 'Ik probeer iets anders', 'Anders'];

const get = (id) => db.prepare('SELECT * FROM subscriptions WHERE id = ?').get(id);
const forCustomer = (cid) => db.prepare("SELECT * FROM subscriptions WHERE customer_id = ? AND status != 'wacht_op_betaling' ORDER BY id DESC").all(cid);
const items = (s) => JSON.parse(s.items);
const extras = (s) => JSON.parse(s.extra_next || '[]');
function event(s, type, data = null, byAdmin = null) {
  db.prepare('INSERT INTO subscription_events (subscription_id, type, data, by_admin) VALUES (?,?,?,?)').run(s.id, type, data ? JSON.stringify(data) : null, byAdmin);
}
// Leesbare regel voor de wijzigingslog (Frank 9 dec: elke wijziging aan een abonnement kunnen terugzien).
function itemsLine(its) {
  const ps = pricing.products();
  return (its || []).map((i) => { const p = ps.find((x) => x.id === Number(i.product_id)); return `${i.qty}× ${p ? p.name.toLowerCase() : 'product'}`; }).join(', ') || 'niets';
}
function describeEvent(e) {
  const d = e.data ? JSON.parse(e.data) : {};
  const n = (x) => (x ? T.num(x) : '–');
  switch (e.type) {
    case 'gestart': return `Abonnement gestart, eerste levering ${n(d.first_delivery)}`;
    case 'overgeslagen': return `Levering ${n(d.from)} overgeslagen, volgende ${n(d.to)}`;
    case 'verschoven': return `Levering verschoven van ${n(d.from)} naar ${n(d.to)}${d.reason === 'leverkalender' ? ' (leverdag gesloten)' : ''}`;
    case 'gepauzeerd': return `Gepauzeerd${d.until ? ` tot ${n(d.until)}` : ' (zonder einddatum)'}${d.skipped ? ` (volgende levering stond op ${n(d.skipped)})` : ''}`;
    case 'hervat': return `Hervat, volgende levering ${n(d.next)}`;
    case 'opgezegd': return `Opgezegd${d.reason ? `: ${d.reason}` : ''}${d.note ? ` ("${d.note}")` : ''}`;
    case 'gewijzigd': {
      const parts = [];
      if (d.old_items === undefined || itemsLine(d.old_items) !== itemsLine(d.items)) parts.push(d.old_items ? `inhoud ${itemsLine(d.old_items)} → ${itemsLine(d.items)}` : `inhoud ${itemsLine(d.items)}`);
      if (d.old_frequency === undefined || d.old_frequency !== d.frequency) parts.push(d.old_frequency ? `${freqText(d.old_frequency)} → ${freqText(d.frequency)}` : freqText(d.frequency));
      return `Gewijzigd: ${parts.join(', ') || 'niets veranderd'}`;
    }
    case 'extra': return d.items && d.items.length ? `Eenmalig extra${d.for ? ` bij ${n(d.for)}` : ''}: ${itemsLine(d.items)}` : 'Eenmalige extra\'s weggehaald';
    default: return e.type;
  }
}
function whoText(e) { return e.by_admin === 0 ? 'systeem' : e.admin_name ? `admin (${e.admin_name})` : e.by_admin ? 'admin' : 'klant'; }
const eventsFor = (where, arg) => db.prepare(`SELECT e.*, a.name admin_name FROM subscription_events e LEFT JOIN admin_users a ON a.id = e.by_admin JOIN subscriptions s ON s.id = e.subscription_id WHERE ${where} ORDER BY e.created_at DESC, e.id DESC`).all(arg);
function freqText(w) { return w === 1 ? 'elke week' : `elke ${w} weken`; }
function canChange(s) { return s.next_delivery && !delivery.cutoffPassed(s.next_delivery); }
function quoteFor(s, withExtras = true) {
  return pricing.quote(withExtras ? mergeItems(items(s), extras(s)) : items(s), { subscription: true });
}
function mergeItems(a, b) {
  const m = new Map();
  for (const it of [...a, ...b]) m.set(Number(it.product_id), (m.get(Number(it.product_id)) || 0) + Number(it.qty));
  return [...m].map(([product_id, qty]) => ({ product_id, qty }));
}

function create(customer, its, frequency) {
  const r = db.prepare('INSERT INTO subscriptions (customer_id, frequency_weeks, items) VALUES (?,?,?)').run(customer.id, frequency, JSON.stringify(its));
  return get(r.lastInsertRowid);
}

// Na een geslaagde betaling (los of eerste abonnementslevering).
function afterPayment(order, { paymentIntent, method, reusable, label, stripeCustomer } = {}) {
  const paid = orders.markPaid(order.id, { paymentIntent, method });
  if (stripeCustomer && order.customer_id) db.prepare('UPDATE customers SET stripe_customer_id = COALESCE(stripe_customer_id, ?) WHERE id = ?').run(stripeCustomer, order.customer_id);
  if (order.type === 'abonnement' && order.subscription_id) {
    const s = get(order.subscription_id);
    if (s && s.status === 'wacht_op_betaling') {
      const next = delivery.nextAfterWeeks(order.delivery_date, s.frequency_weeks);
      db.prepare("UPDATE subscriptions SET status = 'actief', next_delivery = ?, stripe_payment_method = ?, payment_label = ? WHERE id = ?")
        .run(next, order.test_mode ? 'proefdata' : (reusable || null), label || null, s.id); // testabonnement: planner slaat het over
      event(s, 'gestart', { first_delivery: order.delivery_date });
    }
  }
  return paid;
}

function skip(s, byAdmin = null) {
  const next = delivery.nextAfterWeeks(s.next_delivery, s.frequency_weeks);
  db.prepare('UPDATE subscriptions SET next_delivery = ?, extra_next = NULL WHERE id = ?').run(next, s.id);
  event(s, 'overgeslagen', { from: s.next_delivery, to: next }, byAdmin);
}
function shift(s, date, byAdmin = null) {
  if (!delivery.isDeliveryDay(date) || delivery.cutoffPassed(date)) throw new Error('Op die dag kunnen we niet leveren.');
  db.prepare('UPDATE subscriptions SET next_delivery = ? WHERE id = ?').run(date, s.id);
  event(s, 'verschoven', { from: s.next_delivery, to: date }, byAdmin);
}
function pause(s, until, byAdmin = null) {
  db.prepare("UPDATE subscriptions SET status = 'gepauzeerd', pause_until = ? WHERE id = ?").run(until || null, s.id);
  event(s, 'gepauzeerd', { until, skipped: s.next_delivery }, byAdmin);
}
function resume(s, byAdmin = null) {
  // Niet opnieuw leveren op een dag waarvoor dit abonnement al een bestelling heeft.
  const last = db.prepare("SELECT MAX(delivery_date) AS d FROM orders WHERE subscription_id = ? AND status != 'geannuleerd'").get(s.id).d;
  let from = s.pause_until && s.pause_until > T.today() ? s.pause_until : null;
  if (last && (!from || from <= last)) from = T.addDays(last, 1);
  const next = delivery.firstOpenDay({ from }).date;
  db.prepare("UPDATE subscriptions SET status = 'actief', pause_until = NULL, next_delivery = ? WHERE id = ?").run(next, s.id);
  event(s, 'hervat', { next }, byAdmin);
}
function cancel(s, reason, note, byAdmin = null) {
  db.prepare("UPDATE subscriptions SET status = 'opgezegd', cancel_reason = ?, cancel_note = ?, cancelled_at = CURRENT_TIMESTAMP WHERE id = ?").run(reason || null, note || null, s.id);
  event(s, 'opgezegd', { reason, note }, byAdmin);
}
function update(s, its, frequency, byAdmin = null) {
  db.prepare('UPDATE subscriptions SET items = ?, frequency_weeks = ? WHERE id = ?').run(JSON.stringify(its), frequency, s.id);
  event(s, 'gewijzigd', { items: its, frequency, old_items: items(s), old_frequency: s.frequency_weeks }, byAdmin);
}
function setExtra(s, its, byAdmin = null) {
  db.prepare('UPDATE subscriptions SET extra_next = ? WHERE id = ?').run(its.length ? JSON.stringify(its) : null, s.id);
  event(s, 'extra', { items: its, for: s.next_delivery }, byAdmin);
}

// Maak de bestelling voor een abonnementslevering en schrijf af. Draait automatisch na de besteltermijn.
async function processDelivery(s) {
  const c = db.prepare('SELECT * FROM customers WHERE id = ?').get(s.customer_id);
  // Breng een vriend: staat "gratis flessen meesturen" aan, dan alle beschikbare beloningen erbij.
  const referral = require('./referral');
  const free = c.auto_add_free_bottles ? referral.available(c.id) : 0;
  const q = free ? pricing.quote(mergeItems(items(s), extras(s)), { subscription: true, freeBottles: free }) : quoteFor(s);
  const order = orders.create({ customer: c, data: { ...c }, quote: q, deliveryDate: s.next_delivery, type: 'abonnement', subscriptionId: s.id });
  if (free) referral.reserveForOrder(c.id, free, order.id);
  const next = delivery.nextAfterWeeks(s.next_delivery, s.frequency_weeks);
  db.prepare('UPDATE subscriptions SET next_delivery = ?, extra_next = NULL WHERE id = ?').run(next, s.id);
  try {
    const r = await payments.chargeSaved({ customerId: c.stripe_customer_id, paymentMethod: s.stripe_payment_method, amount: q.total_cents, orderId: order.id, description: `Ginger Gold abonnement ${order.number}` });
    db.prepare('UPDATE orders SET stripe_payment_intent = ?, payment_method = ? WHERE id = ?').run(r.id, s.payment_label, order.id);
    if (r.status === 'succeeded') orders.markPaid(order.id, { paymentIntent: r.id });
    // SEPA-incasso staat eerst op 'processing'; de webhook zet hem later op betaald.
    else if (r.status === 'processing') { db.prepare("UPDATE orders SET status = 'betaald', paid_at = CURRENT_TIMESTAMP WHERE id = ?").run(order.id); require('./referral').onPaid(order.id); orders.createInvoice(orders.get(order.id)); }
  } catch (e) {
    paymentFailed(order.id, e.message);
  }
  return orders.get(order.id);
}

function paymentFailed(orderId, reason) {
  const o = orders.get(orderId);
  require('./referral').releaseOrder(orderId);
  db.prepare("UPDATE orders SET status = 'mislukt', notes = COALESCE(notes || char(10), '') || ? WHERE id = ?").run('Betaling mislukt: ' + reason, orderId);
  mail.send({ to: o.email, kind: 'betaling_mislukt', customer_id: o.customer_id, order_id: o.id, subject: 'Je betaling voor Ginger Gold is niet gelukt',
    title: 'Je betaling is niet gelukt',
    body: html`<p>Hoi ${o.first_name}, de betaling voor je levering van ${T.nice(o.delivery_date)} (${euro(o.total_cents)}) is niet gelukt. Werk je betaalmethode bij in je account, dan proberen we het opnieuw.</p>` });
}

// Proefabonnementen (voorbeelddata in de admin) slaan we over: geen bestellingen, afschrijvingen of mails.
const ECHT = "COALESCE(stripe_payment_method, '') != 'proefdata'";
// Elke paar minuten: herinneringen, hervatten na vakantie, leveringen verwerken.
async function tick(now = new Date()) {
  const today = T.today(now);
  // Vakantie voorbij: automatisch weer actief
  for (const s of db.prepare(`SELECT * FROM subscriptions WHERE status = 'gepauzeerd' AND pause_until IS NOT NULL AND pause_until <= ? AND ${ECHT}`).all(today)) resume(s, 0);
  for (const s of db.prepare(`SELECT * FROM subscriptions WHERE status = 'actief' AND next_delivery IS NOT NULL AND ${ECHT}`).all()) {
    // Leverdag gesloten of in de pauze van Ginger Gold? Schuif op en laat het weten.
    const blocked = !delivery.isDeliveryDay(s.next_delivery) || (settings.get('delivery_status') === 'pauze' && s.next_delivery < settings.get('pause_until'));
    if (blocked && !delivery.cutoffPassed(s.next_delivery, now)) {
      const nd = delivery.firstOpenDay({ from: s.next_delivery, now }).date;
      if (nd && nd !== s.next_delivery) {
        db.prepare('UPDATE subscriptions SET next_delivery = ? WHERE id = ?').run(nd, s.id);
        event(s, 'verschoven', { from: s.next_delivery, to: nd, reason: 'leverkalender' }, 0);
        const c = db.prepare('SELECT * FROM customers WHERE id = ?').get(s.customer_id);
        mail.send({ to: c.email, kind: 'levering_verschoven', customer_id: c.id, subject: 'Je Ginger Gold-levering schuift op', title: 'Je levering schuift op',
          body: html`<p>Hoi ${c.first_name}, op ${T.nice(s.next_delivery)} leveren we niet. Je volgende levering komt daarom op <b>${T.nice(nd)}</b>.</p>` });
        continue;
      }
    }
    // Herinnering 3 dagen vooraf
    if (T.diffDays(today, s.next_delivery) <= 3 && s.last_reminder_for !== s.next_delivery && !delivery.cutoffPassed(s.next_delivery, now)) {
      const c = db.prepare('SELECT * FROM customers WHERE id = ?').get(s.customer_id);
      const q = quoteFor(s);
      mail.send({ to: c.email, kind: 'herinnering', customer_id: c.id, subject: `Je Ginger Gold komt ${T.nice(s.next_delivery)}`, title: `Je levering komt ${T.nice(s.next_delivery)}`,
        body: html`<p>Hoi ${c.first_name}, je volgende levering komt eraan:</p><p>${q.lines.map((l) => html`${l.qty}× ${l.name}<br>`)}</p><p>Totaal ${euro(q.total_cents)}. Wijzigen, overslaan of verschuiven kan tot ${delivery.cutoffText(s.next_delivery)} in je account.</p>` });
      db.prepare('UPDATE subscriptions SET last_reminder_for = ? WHERE id = ?').run(s.next_delivery, s.id);
    }
    // Termijn verstreken: bestelling maken en afschrijven
    if (delivery.cutoffPassed(s.next_delivery, now) && s.next_delivery >= today) await processDelivery(s);
  }
}

module.exports = { describeEvent, whoText, eventsFor, FREQUENCIES, CANCEL_REASONS, get, forCustomer, items, extras, freqText, canChange, quoteFor, mergeItems, create, afterPayment, skip, shift, pause, resume, cancel, update, setExtra, processDelivery, paymentFailed, tick, event };

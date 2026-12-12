// Bestellingen aanmaken, betaald zetten, facturen en bevestigingsmails.
const db = require('./db');
const T = require('./time');
const mail = require('./mail');
const { html, euro } = require('./html');

function nextNumber(prefix, table, col) {
  const year = T.today().slice(0, 4);
  const like = `${prefix}${year}-%`;
  const last = db.prepare(`SELECT ${col} AS n FROM ${table} WHERE ${col} LIKE ? ORDER BY ${col} DESC LIMIT 1`).get(like);
  const seq = last ? Number(last.n.split('-').pop()) + 1 : 1;
  return `${prefix}${year}-${String(seq).padStart(5, '0')}`;
}
// Bestelnummers (Frank 9 dec): kort, jaar in 2 cijfers + volgnummer van minstens 4 cijfers, zonder streepje, bv. 260001 (daarna 2610000).
function orderPrefix() { return T.today().slice(2, 4); }
function nextOrderNumber() {
  const p = orderPrefix();
  const last = db.prepare("SELECT number FROM orders WHERE number LIKE ? ORDER BY length(number) DESC, number DESC LIMIT 1").get(p + '%');
  const seq = last ? Number(last.number.slice(p.length)) + 1 : 1;
  return p + String(seq).padStart(4, '0');
}
// Eenmalig: oude nummers GG2026-00039 (of 26-0039) -> 260039.
function shortenOrderNumbers() {
  const rows = db.prepare("SELECT id, number FROM orders WHERE number GLOB 'GG[0-9][0-9][0-9][0-9]-*' OR number GLOB '[0-9][0-9]-[0-9]*'").all();
  if (!rows.length) return;
  const up = db.prepare('UPDATE orders SET number = ? WHERE id = ?');
  db.transaction(() => rows.forEach((r) => {
    const yy = r.number.startsWith('GG') ? r.number.slice(4, 6) : r.number.slice(0, 2);
    up.run(yy + String(Number(r.number.split('-')[1])).padStart(4, '0'), r.id);
  }))();
}

function create({ customer, data, quote, deliveryDate, type = 'los', subscriptionId = null, touch = null }) {
  const isFirst = customer ? !db.prepare("SELECT 1 FROM orders WHERE customer_id = ? AND status IN ('betaald','verzonden')").get(customer.id) : 1;
  const tx = db.transaction(() => {
    const number = nextOrderNumber();
    const r = db.prepare(`INSERT INTO orders (number, customer_id, type, subscription_id, delivery_date, email, first_name, last_name, phone, company, vat_number,
      street, house_number, postcode, city, country, subtotal_cents, list_total_cents, discount_cents, shipping_cents, total_cents, vat_cents, carrier,
      source, touch, campaign_code, newsletter, is_first_order, guest) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
      number, customer ? customer.id : null, type, subscriptionId, deliveryDate, data.email, data.first_name, data.last_name, data.phone || null,
      data.company || null, data.vat_number || null, data.street, data.house_number, data.postcode, data.city, data.country || 'NL',
      quote.subtotal_cents, quote.list_total_cents, quote.discount_cents, quote.shipping_cents, quote.total_cents, quote.vat_cents, quote.carrier,
      touch ? touch.source : null, touch ? JSON.stringify(touch) : null, data.campaign_code || null, data.newsletter ? 1 : 0, isFirst ? 1 : 0,
      customer && customer.password_hash ? 0 : 1);
    const ins = db.prepare('INSERT INTO order_items (order_id, product_id, name, kind, qty, unit_cents, list_unit_cents, vat_rate, free_reason) VALUES (?,?,?,?,?,?,?,?,?)');
    for (const l of quote.lines) ins.run(r.lastInsertRowid, l.product_id, l.name, l.kind, l.qty, l.unit_cents, l.list_unit_cents, l.vat_rate, l.free_reason);
    if (quote.korting) db.prepare('UPDATE orders SET korting_id = ?, korting_cents = ? WHERE id = ?').run(quote.korting.id, quote.korting.cents, r.lastInsertRowid);
    if (require('./testmode').on()) db.prepare("UPDATE orders SET test_mode = 1, source = 'test', notes = 'TESTBESTELLING (testmodus beheerder), niet leveren' WHERE id = ?").run(r.lastInsertRowid);
    return r.lastInsertRowid;
  });
  return get(tx());
}

const get = (id) => db.prepare('SELECT * FROM orders WHERE id = ?').get(id);
const items = (id) => db.prepare('SELECT * FROM order_items WHERE order_id = ?').all(id);

function createInvoice(order, type = 'factuur', total = order.total_cents, vat = order.vat_cents) {
  // Testbestellingen krijgen een eigen reeks (T/TC), zodat de echte factuurnummers zonder gaten doorlopen.
  const pre = (type === 'factuur' ? 'F' : 'C');
  const number = nextNumber(order.test_mode ? 'T' + (pre === 'F' ? '' : 'C') : pre, 'invoices', 'number');
  db.prepare('INSERT INTO invoices (number, order_id, type, total_cents, vat_cents) VALUES (?,?,?,?,?)').run(number, order.id, type, total, vat);
  return number;
}

// Zet een bestelling op betaald (idempotent), maak factuur, stuur bevestiging.
function markPaid(orderId, { paymentIntent = null, method = null } = {}) {
  const o = get(orderId);
  if (!o || o.status !== 'open' && o.status !== 'mislukt') return o;
  db.prepare("UPDATE orders SET status = 'betaald', paid_at = CURRENT_TIMESTAMP, stripe_payment_intent = COALESCE(?, stripe_payment_intent), payment_method = COALESCE(?, payment_method) WHERE id = ?")
    .run(paymentIntent, method, orderId);
  // Gratis account-shot is nu gebruikt
  if (items(orderId).some((i) => i.free_reason === 'account') && o.customer_id) db.prepare('UPDATE customers SET free_shot_available = 0 WHERE id = ?').run(o.customer_id);
  // Herkomst bij eerste bestelling vastleggen op de klant
  if (o.customer_id && o.is_first_order && o.touch) db.prepare('UPDATE customers SET last_touch = COALESCE(last_touch, ?), source = COALESCE(source, ?) WHERE id = ?').run(o.touch, o.source, o.customer_id);
  if (o.korting_id) try { require('./kortingen').used(o.korting_id, orderId); } catch (e) { console.error('Korting:', e); }
  try { require('./referral').onPaid(orderId); } catch (e) { console.error('Breng een vriend:', e); }
  const inv = createInvoice(get(orderId));
  const paid = get(orderId);
  mail.send({
    to: paid.email, kind: 'orderbevestiging', customer_id: paid.customer_id, order_id: paid.id,
    subject: `Je bestelling ${paid.number} bij Ginger Gold`, title: `Dank je wel, ${paid.first_name}!`,
    body: html`<p>We hebben je bestelling ontvangen. We persen hem vers op <b>${T.nice(paid.delivery_date)}</b> en versturen hem dezelfde dag.</p>
      ${mail.orderTable(paid, items(orderId))}
      <p style="font-size:13px;color:#9fb3a3">Factuur ${inv} vind je in je account (of vraag hem op via WhatsApp of e-mail).</p>`,
  });
  return paid;
}

// Frank 12 dec: een gesloten leverdag moet overal gelden. Betaalde (nog niet verzonden) bestellingen op een
// gesloten dag schuiven naar de eerstvolgende open verzenddag; de klant krijgt een mail (proefklanten niet).
function moveFromClosedDays(now = new Date()) {
  const delivery = require('./delivery');
  const moved = [];
  const rows = db.prepare("SELECT * FROM orders WHERE status = 'betaald' AND shipped_at IS NULL AND delivery_date >= ?").all(T.today(now));
  for (const o of rows) {
    if (delivery.isDeliveryDay(o.delivery_date)) continue;
    const nd = delivery.firstOpenDay({ from: o.delivery_date, now }).date;
    if (!nd || nd === o.delivery_date) continue;
    const note = `Verschoven van ${T.num(o.delivery_date)} naar ${T.num(nd)} (leverdag gesloten)`;
    db.prepare("UPDATE orders SET delivery_date = ?, notes = TRIM(COALESCE(notes, '') || CASE WHEN COALESCE(notes, '') = '' THEN '' ELSE ' · ' END || ?) WHERE id = ?").run(nd, note, o.id);
    if (!o.test_mode) mail.send({ to: o.email, kind: 'levering_verschoven', customer_id: o.customer_id, order_id: o.id,
      subject: 'Je Ginger Gold-bestelling schuift op', title: 'Je bestelling schuift op',
      body: html`<p>Hoi ${o.first_name}, op ${T.nice(o.delivery_date)} versturen we helaas niet. Je bestelling ${o.number} versturen we daarom op <b>${T.nice(nd)}</b>, vers geperst.</p><p>Komt dat niet goed uit? Laat het ons weten, dan zoeken we samen een oplossing.</p>` });
    moved.push({ id: o.id, from: o.delivery_date, to: nd });
  }
  // Voorbeeldabonnementen (proefdata) schuiven ook mee, zonder mail.
  for (const sub of db.prepare("SELECT * FROM subscriptions WHERE status = 'actief' AND next_delivery >= ? AND stripe_payment_method = 'proefdata'").all(T.today(now))) {
    if (delivery.isDeliveryDay(sub.next_delivery)) continue;
    const nd = delivery.firstOpenDay({ from: sub.next_delivery, now }).date;
    if (nd && nd !== sub.next_delivery) db.prepare('UPDATE subscriptions SET next_delivery = ? WHERE id = ?').run(nd, sub.id);
  }
  return moved;
}

module.exports = { moveFromClosedDays, create, get, items, markPaid, createInvoice, nextNumber, nextOrderNumber, shortenOrderNumbers };

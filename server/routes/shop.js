// Klantkant: pagina's, winkelmand, afrekenen, wachtlijst, contact.
const express = require('express');
const db = require('../lib/db');
const T = require('../lib/time');
const settings = require('../lib/settings');
const delivery = require('../lib/delivery');
const pricing = require('../lib/pricing');
const referral = require('../lib/referral');
const kortingen = require('../lib/kortingen');
const orders = require('../lib/orders');
const payments = require('../lib/payments');
const mail = require('../lib/mail');
const { html } = require('../lib/html');
const { page } = require('../views/layout');
const P = require('../views/pages');
const S = require('../views/shop');
const C = require('../views/content');

const r = express.Router();
// Vriendencode uit een deellink (?ref=CODE) onthouden, op elke pagina.
r.use((req, res, next) => {
  if (req.method === 'GET' && req.query.ref) {
    const c = referral.referrerByCode(req.query.ref);
    if (c && !c.referral_blocked && !(req.customer && req.customer.id === c.id)) req.session.ref = { code: c.referral_code, at: Date.now() };
  }
  next();
});

// Server-side slot op bestellen: knoppen uitzetten is niet genoeg.
function needOrdering(req, res, next) {
  if (delivery.orderingOpen()) return next();
  res.redirect(303, '/#wachtlijst');
}
function needPayments(req, res, next) {
  if (payments.available) return next();
  res.redirect(303, '/');
}

r.get('/', (req, res) => res.send(page(req, { body: P.home(req) })));

for (const [path, fn, title, active] of [
  ['/ons-verhaal', C.story, 'Ons verhaal'], ['/wat-zit-erin', C.ingredients, 'Wat zit erin'],
  ['/veelgestelde-vragen', C.faq, 'Veelgestelde vragen'], ['/breng-een-vriend', C.referral, 'Breng een vriend'],
  ['/algemene-voorwaarden', C.terms, 'Algemene voorwaarden'], ['/privacy', C.privacy, 'Privacyverklaring'],
  ['/actievoorwaarden', C.referralTerms, 'Actievoorwaarden Breng een vriend'],
]) r.get(path, (req, res) => res.send(page(req, { title, active: path, body: fn(req) })));

r.get('/contact', (req, res) => res.send(page(req, { title: 'Contact', active: '/contact', body: C.contact(req, { sent: req.query.verstuurd }) })));
r.post('/contact', (req, res) => {
  const { name, email, message } = req.body;
  if (!email || !message || req.body.website) return res.redirect('/contact');
  // Het bericht komt in de admin-inbox (daar beantwoordt Frank het); in contact_messages als afgehandeld voor het archief.
  db.prepare('INSERT INTO contact_messages (name, email, message, handled) VALUES (?, ?, ?, 1)').run(String(name || '').slice(0, 120), String(email).slice(0, 200), String(message).slice(0, 5000));
  if (/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(String(email).trim())) {
    const stored = require('../lib/inbox').fromContactForm({ name: String(name || '').slice(0, 120) || null, email: String(email).trim().slice(0, 200), message: String(message).slice(0, 5000) });
    if (stored) require('../lib/inbox-worker').handle(stored).catch((e) => console.error('Inbox (contactformulier):', e));
  }
  res.redirect('/contact?verstuurd=1');
});

r.post('/wachtlijst', (req, res) => {
  const email = String(req.body.email || '').trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || !req.body.consent) return res.redirect('/#wachtlijst');
  db.prepare('INSERT INTO waitlist (email, first_name, kind, touch) VALUES (?, ?, ?, ?) ON CONFLICT(email) DO NOTHING')
    .run(email, String(req.body.first_name || '').slice(0, 80), req.body.kind === 'abonnement' ? 'abonnement' : 'levering', JSON.stringify(lastTouch(req)));
  res.send(page(req, { title: 'Je staat op de lijst', body: html`<section class="page-head"><div class="wrap narrow"><p class="eyebrow">Wachtlijst</p><h1>Je staat <span class="gold">op de lijst</span></h1><p>Zodra we leveren, hoor je het als eerste. Tot snel!</p><a class="btn ghost" href="/">Terug naar de homepage</a></div></section>` }));
});

// ---- Winkelmand en bestellen ----
function cartItems(req) {
  const cart = req.session.cart || {};
  return Object.entries(cart).map(([product_id, qty]) => ({ product_id: Number(product_id), qty: Number(qty) })).filter((i) => i.qty > 0);
}
function lastTouch(req) {
  const t = req.session.touches || [];
  const days = settings.get('attribution_days');
  const valid = t.filter((x) => Date.now() - new Date(x.at) < days * 86400000);
  return valid.length ? { ...valid[valid.length - 1], all: valid } : null;
}
// Breng een vriend: beschikbare gratis flessen van de ingelogde klant (standaard allemaal meenemen).
function rewardInfo(req) {
  const n = req.customer ? referral.available(req.customer.id) : 0;
  const use = n > 0 && req.session.useRewards !== false;
  return { n, use, free: use ? n : 0 };
}
// Persoonlijke korting: ingevulde code, anders een korting op het e-mailadres (ingelogd of al ingevuld bij afrekenen).
function kortingFor(req, email) {
  return kortingen.pick({ code: req.session.kortingCode, email: email || (req.customer && req.customer.email) || (req.session.checkout && req.session.checkout.email) });
}
function currentQuote(req) {
  return pricing.quote(cartItems(req), { freeShot: !!(req.customer && req.customer.free_shot_available), freeBottles: rewardInfo(req).free, korting: kortingFor(req) });
}
// Vriendencode uit een deellink (?ref=CODE) 30 dagen onthouden.
function sessionRef(req) {
  const r = req.session.ref;
  return r && Date.now() - r.at < 30 * 86400000 ? r.code : '';
}
function checkoutOpts(req) {
  const ri = rewardInfo(req);
  const showRef = !(req.customer && db.prepare("SELECT 1 FROM orders WHERE customer_id = ? AND status IN ('betaald','verzonden','terugbetaald')").get(req.customer.id));
  return { refCode: sessionRef(req), showRef, rewards: ri.n, useRewards: ri.use };
}

r.get('/bestellen', (req, res) => res.send(page(req, { title: 'Bestellen', active: '/bestellen', body: S.orderPage(req, { cart: req.session.cart || {} }) })));

r.post('/winkelmand', needOrdering, (req, res) => {
  const cart = {};
  for (const p of pricing.products()) {
    const q = Math.max(0, Math.min(500, Math.floor(Number(req.body[`qty_${p.id}`]) || 0)));
    if (q) cart[p.id] = q;
  }
  const q = pricing.quote(Object.entries(cart).map(([product_id, qty]) => ({ product_id, qty })));
  if (q.errors.length || !q.lines.length) {
    return res.send(page(req, { title: 'Bestellen', body: S.orderPage(req, { cart, error: q.errors.join(' ') || 'Kies eerst hoeveel flessen of shots je wilt.' }) }));
  }
  req.session.cart = cart;
  res.redirect('/winkelmand');
});

r.get('/winkelmand', (req, res) => {
  const q = currentQuote(req);
  const next = delivery.firstOpenDay({ need: q.equiv });
  res.send(page(req, { title: 'Winkelmand', body: S.cartPage(req, { q, next }) }));
});

// Aantal van één product in de winkelmand zetten (0 = verwijderen).
r.post('/winkelmand/aantal', (req, res) => {
  const id = Number(req.body.product_id);
  const qty = Math.max(0, Math.min(500, Math.floor(Number(req.body.qty) || 0)));
  if (pricing.products().some((p) => p.id === id)) {
    const cart = { ...(req.session.cart || {}) };
    if (qty) cart[id] = qty; else delete cart[id];
    req.session.cart = cart;
  }
  res.redirect(303, '/winkelmand');
});
r.post('/winkelmand/korting', (req, res) => {
  const code = String(req.body.korting_code || '').trim().toUpperCase().slice(0, 40);
  if (!code) { delete req.session.kortingCode; return res.redirect('/winkelmand'); }
  if (!kortingen.byCode(code)) return res.redirect('/winkelmand?korting=onbekend');
  req.session.kortingCode = code;
  res.redirect('/winkelmand');
});

r.get('/afrekenen', needOrdering, (req, res) => {
  const q = currentQuote(req);
  if (!q.lines.length) return res.redirect('/bestellen');
  const next = delivery.firstOpenDay({ need: q.equiv });
  if (!next.date) return res.redirect('/winkelmand');
  res.send(page(req, { title: 'Afrekenen', body: S.checkoutPage(req, { q, next, customer: req.customer, values: req.session.checkout || {}, ...checkoutOpts(req) }) }));
});
// Vinkje "gratis flessen meenemen" aan of uit (ingevulde velden blijven bewaard).
r.post('/afrekenen/beloningen', needOrdering, (req, res) => {
  req.session.useRewards = !!req.body.use_rewards;
  req.session.checkout = { ...cleanAddress(req.body), referral_code: String(req.body.referral_code || '') };
  res.redirect('/afrekenen');
});

// Frank 11 dec: ingevulde gegevens onthouden als je terug gaat naar de winkelmand (alleen in de sessie, geen extra cookie).
r.post('/afrekenen/onthoud', (req, res) => {
  const prev = req.session.checkout || {};
  req.session.checkout = { ...cleanAddress(req.body), referral_code: String(req.body.referral_code || '').slice(0, 40), korting_code: String(req.body.korting_code || prev.korting_code || '').trim().toUpperCase().slice(0, 40) };
  res.status(204).end();
});

function cleanAddress(b) {
  const f = (k, n = 120) => String(b[k] || '').trim().slice(0, n);
  return { email: f('email', 200).toLowerCase(), first_name: f('first_name'), last_name: f('last_name'), street: f('street'), house_number: f('house_number', 20),
    postcode: f('postcode', 10).toUpperCase().replace(/^(\d{4})\s*([A-Z]{2})$/, '$1 $2'), city: f('city'), phone: f('phone', 30), company: f('company'), vat_number: f('vat_number', 30),
    campaign_code: f('campaign_code', 40), newsletter: b.no_newsletter ? 0 : 1, country: 'NL' }; // Frank 11 dec: soft opt-in voor kopers (afvinken = geen nieuwsbrief)
}
function validAddress(d) {
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(d.email)) return 'Vul een geldig e-mailadres in.';
  for (const k of ['first_name', 'last_name', 'street', 'house_number', 'postcode', 'city']) if (!d[k]) return 'Vul alle verplichte velden in.';
  if (!/^\d{4} [A-Z]{2}$/.test(d.postcode)) return 'Vul een Nederlandse postcode in, zoals 3742 AP. We leveren voorlopig alleen in Nederland.';
  return null;
}

// Zoek of maak de klant bij een bestelling (ook gastbestellers worden klant, voor rapportages).
function upsertCustomer(d) {
  let c = db.prepare('SELECT * FROM customers WHERE email = ?').get(d.email);
  if (!c) {
    const id = db.prepare(`INSERT INTO customers (email, first_name, last_name, phone, company, vat_number, street, house_number, postcode, city, newsletter, newsletter_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`).run(d.email, d.first_name, d.last_name, d.phone, d.company, d.vat_number, d.street, d.house_number, d.postcode, d.city, d.newsletter, d.newsletter ? new Date().toISOString() : null).lastInsertRowid;
    return db.prepare('SELECT * FROM customers WHERE id = ?').get(id);
  }
  db.prepare(`UPDATE customers SET first_name = ?, last_name = ?, phone = COALESCE(NULLIF(?, ''), phone), company = COALESCE(NULLIF(?, ''), company), vat_number = COALESCE(NULLIF(?, ''), vat_number),
    street = ?, house_number = ?, postcode = ?, city = ?, newsletter = ?, newsletter_at = CASE WHEN ? = 1 AND newsletter = 0 THEN CURRENT_TIMESTAMP ELSE newsletter_at END WHERE id = ?`)
    .run(d.first_name, d.last_name, d.phone, d.company, d.vat_number, d.street, d.house_number, d.postcode, d.city, d.newsletter, d.newsletter, c.id);
  return db.prepare('SELECT * FROM customers WHERE id = ?').get(c.id);
}

r.post('/afrekenen', needOrdering, async (req, res, next) => {
  try {
    const d = cleanAddress(req.body);
    const kcode = String(req.body.korting_code || '').trim().toUpperCase().slice(0, 40);
    req.session.checkout = { ...d, referral_code: String(req.body.referral_code || ''), korting_code: kcode };
    const kc = kcode ? kortingen.byCode(kcode) : null;
    const kErr = kcode && !kc ? 'Deze kortingscode kennen we niet (of hij is verlopen).' : kc && !kortingen.fitsEmail(kc, d.email) ? 'Deze kortingscode hoort bij een ander e-mailadres.' : null;
    if (kcode && !kErr) req.session.kortingCode = kcode; else if (!kcode) delete req.session.kortingCode;
    if (rewardInfo(req).n) req.session.useRewards = !!req.body.use_rewards;
    let q = currentQuote(req);
    if (!q.lines.length) return res.redirect('/bestellen');
    const nextDay = delivery.firstOpenDay({ need: q.equiv });
    const err = kErr || validAddress(d) || (!nextDay.date && 'Er is geen leverdag met genoeg ruimte meer.') || q.errors[0];
    const rc = referral.checkCodeForCheckout(req.body.referral_code, { email: d.email, customer: req.customer });
    const err2 = err || rc.error;
    if (err2) return res.send(page(req, { title: 'Afrekenen', body: S.checkoutPage(req, { q, next: nextDay, values: { ...d, referral_code: String(req.body.referral_code || ''), korting_code: kcode }, error: err2, customer: req.customer, ...checkoutOpts(req) }) }));
    const customer = req.customer && req.customer.email === d.email ? req.customer : upsertCustomer(d);
    if (req.customer && req.customer.email === d.email) upsertCustomer(d);
    const free = req.customer && req.customer.id === customer.id ? rewardInfo(req).free : 0;
    q = pricing.quote(cartItems(req), { freeShot: !!customer.free_shot_available, freeBottles: free, korting: kortingFor(req, d.email) });
    const order = orders.create({ customer, data: d, quote: q, deliveryDate: nextDay.date, touch: lastTouch(req) });
    if (rc.ok) db.prepare('UPDATE orders SET referral_code = ? WHERE id = ?').run(rc.referrer.referral_code, order.id);
    if (free) referral.reserveForOrder(customer.id, free, order.id);
    referral.logIp(order.id, customer.id, req.ip);
    const pay = await payments.checkout(req, order, q.lines);
    db.prepare('UPDATE orders SET pay_token = ?, stripe_session_id = ? WHERE id = ?').run(pay.token, pay.sessionId || null, order.id);
    req.session.lastOrder = order.id;
    res.redirect(303, pay.url);
  } catch (e) { next(e); }
});

// Betaallink (handmatige bestelling vanuit de admin).
r.get('/betalen/:id', needPayments, async (req, res, next) => {
  try {
    const o = orders.get(req.params.id);
    if (!o || !o.pay_token || o.pay_token !== req.query.t) return res.redirect('/');
    if (o.status !== 'open') return res.redirect(`/bedankt?order=${o.id}&t=${o.pay_token}`);
    const pay = await payments.checkout(req, o, orders.items(o.id));
    db.prepare('UPDATE orders SET pay_token = ?, stripe_session_id = ? WHERE id = ?').run(pay.token, pay.sessionId || null, o.id);
    res.redirect(303, pay.url);
  } catch (e) { next(e); }
});

// Nagebootste betaalpagina (alleen als Stripe nog niet gekoppeld is).
r.get('/betalen/demo/:id', (req, res) => {
  const o = orders.get(req.params.id);
  if (payments.mode !== 'demo' || !o || o.pay_token !== req.query.t || o.status !== 'open') return res.redirect('/');
  res.send(page(req, { title: 'Testbetaling', body: S.demoPay(req, { order: o }) }));
});
r.post('/betalen/demo/:id', (req, res) => {
  const o = orders.get(req.params.id);
  if (payments.mode !== 'demo' || !o || o.pay_token !== req.body.t || o.status !== 'open') return res.redirect('/');
  if (req.body.result !== 'ok') return res.redirect(o.type === 'abonnement' ? '/account' : '/afrekenen?geannuleerd=1');
  require('../lib/subscriptions').afterPayment(o, { paymentIntent: 'demo_' + o.id, method: 'demo', reusable: 'demo_pm', label: 'Testbetaling' });
  res.redirect(`/bedankt?order=${o.id}&t=${o.pay_token}`);
});

r.get('/bedankt', async (req, res, next) => {
  try {
    let o = orders.get(req.query.order);
    if (!o || o.pay_token !== req.query.t) return res.redirect('/');
    const sid = req.query.session_id || o.stripe_session_id;
    if (o.status === 'open' && payments.canLookup(sid)) {
      const d = await payments.sessionDetails(sid).catch((e) => { console.error('Betaling nakijken mislukt', e.message); return {}; });
      // ICEPAY stuurt de klant ook hierheen als de betaling is afgebroken of verlopen: dan terug naar afrekenen.
      if (!d.paid && (d.status === 'cancelled' || d.status === 'expired') && req.session.lastOrder === o.id) return res.redirect(o.type === 'abonnement' ? '/account' : '/afrekenen?geannuleerd=1');
      if (d.paid && (d.amount === undefined || d.amount === o.total_cents)) require('../lib/subscriptions').afterPayment(o, { paymentIntent: d.paymentIntent, method: d.method, reusable: d.reusable, label: d.label, stripeCustomer: d.customer });
      o = orders.get(o.id);
    }
    if (o.status === 'betaald' && req.session.lastOrder === o.id) { req.session.cart = {}; }
    const customer = o.customer_id ? db.prepare('SELECT * FROM customers WHERE id = ?').get(o.customer_id) : null;
    req.session.thanksOrder = o.id;
    res.send(page(req, { title: 'Bedankt', body: S.thanksPage(req, { order: o, items: orders.items(o.id), customer }) }));
  } catch (e) { next(e); }
});

r.post('/bedankt/hoe-gevonden', (req, res) => {
  const id = Number(req.body.order);
  if (req.session.thanksOrder !== id) return res.redirect('/');
  const o = orders.get(id);
  const val = String(req.body.how_found || '').slice(0, 40);
  const other = String(req.body.how_found_other || '').slice(0, 200);
  db.prepare('UPDATE orders SET how_found = ? WHERE id = ?').run(other ? `${val}: ${other}` : val, id);
  if (o.customer_id) db.prepare('UPDATE customers SET how_found = COALESCE(how_found, ?), how_found_other = COALESCE(how_found_other, ?) WHERE id = ?').run(val, other || null, o.customer_id);
  res.redirect(`/bedankt?order=${id}&t=${o.pay_token}`);
});

module.exports = r;
module.exports.helpers = { cleanAddress, validAddress, upsertCustomer, lastTouch };

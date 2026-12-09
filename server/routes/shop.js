// Klantkant: pagina's, winkelmand, afrekenen, wachtlijst, contact.
const express = require('express');
const db = require('../lib/db');
const T = require('../lib/time');
const settings = require('../lib/settings');
const delivery = require('../lib/delivery');
const pricing = require('../lib/pricing');
const orders = require('../lib/orders');
const payments = require('../lib/payments');
const mail = require('../lib/mail');
const { html } = require('../lib/html');
const { page } = require('../views/layout');
const P = require('../views/pages');
const S = require('../views/shop');
const C = require('../views/content');

const r = express.Router();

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
  db.prepare('INSERT INTO contact_messages (name, email, message) VALUES (?, ?, ?)').run(String(name || '').slice(0, 120), String(email).slice(0, 200), String(message).slice(0, 5000));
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
function currentQuote(req) {
  return pricing.quote(cartItems(req), { freeShot: !!(req.customer && req.customer.free_shot_available) });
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

r.get('/afrekenen', needOrdering, (req, res) => {
  const q = currentQuote(req);
  if (!q.lines.length) return res.redirect('/bestellen');
  const next = delivery.firstOpenDay({ need: q.equiv });
  if (!next.date) return res.redirect('/winkelmand');
  res.send(page(req, { title: 'Afrekenen', body: S.checkoutPage(req, { q, next, customer: req.customer, values: req.session.checkout || {} }) }));
});

function cleanAddress(b) {
  const f = (k, n = 120) => String(b[k] || '').trim().slice(0, n);
  return { email: f('email', 200).toLowerCase(), first_name: f('first_name'), last_name: f('last_name'), street: f('street'), house_number: f('house_number', 20),
    postcode: f('postcode', 10).toUpperCase().replace(/^(\d{4})\s*([A-Z]{2})$/, '$1 $2'), city: f('city'), phone: f('phone', 30), company: f('company'), vat_number: f('vat_number', 30),
    campaign_code: f('campaign_code', 40), newsletter: b.newsletter ? 1 : 0, country: 'NL' };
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
    street = ?, house_number = ?, postcode = ?, city = ?, newsletter = MAX(newsletter, ?), newsletter_at = CASE WHEN ? = 1 AND newsletter = 0 THEN CURRENT_TIMESTAMP ELSE newsletter_at END WHERE id = ?`)
    .run(d.first_name, d.last_name, d.phone, d.company, d.vat_number, d.street, d.house_number, d.postcode, d.city, d.newsletter, d.newsletter, c.id);
  return db.prepare('SELECT * FROM customers WHERE id = ?').get(c.id);
}

r.post('/afrekenen', needOrdering, async (req, res, next) => {
  try {
    const d = cleanAddress(req.body);
    req.session.checkout = d;
    let q = currentQuote(req);
    if (!q.lines.length) return res.redirect('/bestellen');
    const nextDay = delivery.firstOpenDay({ need: q.equiv });
    const err = validAddress(d) || (!nextDay.date && 'Er is geen leverdag met genoeg ruimte meer.') || q.errors[0];
    if (err) return res.send(page(req, { title: 'Afrekenen', body: S.checkoutPage(req, { q, next: nextDay, values: d, error: err }) }));
    const customer = req.customer && req.customer.email === d.email ? req.customer : upsertCustomer(d);
    if (req.customer && req.customer.email === d.email) upsertCustomer(d);
    q = pricing.quote(cartItems(req), { freeShot: !!customer.free_shot_available });
    const order = orders.create({ customer, data: d, quote: q, deliveryDate: nextDay.date, touch: lastTouch(req) });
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
  if (payments.mode !== 'demo' || !o || o.pay_token !== req.query.t) return res.redirect('/');
  res.send(page(req, { title: 'Testbetaling', body: S.demoPay(req, { order: o }) }));
});
r.post('/betalen/demo/:id', (req, res) => {
  const o = orders.get(req.params.id);
  if (payments.mode !== 'demo' || !o || o.pay_token !== req.body.t) return res.redirect('/');
  if (req.body.result !== 'ok') return res.redirect(o.type === 'abonnement' ? '/account' : '/afrekenen?geannuleerd=1');
  require('../lib/subscriptions').afterPayment(o, { paymentIntent: 'demo_' + o.id, method: 'demo', reusable: 'demo_pm', label: 'Testbetaling' });
  res.redirect(`/bedankt?order=${o.id}&t=${o.pay_token}`);
});

r.get('/bedankt', async (req, res, next) => {
  try {
    let o = orders.get(req.query.order);
    if (!o || o.pay_token !== req.query.t) return res.redirect('/');
    if (o.status === 'open' && req.query.session_id && payments.stripe) {
      const d = await payments.sessionDetails(req.query.session_id);
      if (d.paid) require('../lib/subscriptions').afterPayment(o, { paymentIntent: d.paymentIntent, method: d.method, reusable: d.reusable, label: d.label, stripeCustomer: d.customer });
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

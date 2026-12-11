// Mijn account, inloggen, abonnement afsluiten en zelf beheren.
const crypto = require('crypto');
const express = require('express');
const iplog = require('../lib/iplog');
const db = require('../lib/db');
const T = require('../lib/time');
const session = require('../lib/session');
const delivery = require('../lib/delivery');
const pricing = require('../lib/pricing');
const orders = require('../lib/orders');
const payments = require('../lib/payments');
const SUB = require('../lib/subscriptions');
const mail = require('../lib/mail');
const { html } = require('../lib/html');
const { page } = require('../views/layout');
const A = require('../views/account');
const { invoice } = require('../views/invoice');
const shopHelpers = () => require('./shop').helpers;

const r = express.Router();
const validEmail = (e) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e);
const safeNext = (n) => (typeof n === 'string' && /^\/[a-z0-9/-]*$/i.test(n) ? n : '/account');
function login(req, customerId) { const keep = { cart: req.session.cart, pendingSub: req.session.pendingSub, touches: req.session.touches, adminId: req.session.adminId }; req.regenerate(); req.session = { ...keep, csrf: crypto.randomBytes(16).toString('hex'), customerId }; }
const needLogin = (req, res, next) => (req.customer ? next() : res.redirect('/account'));
const needOrdering = (req, res, next) => (delivery.orderingOpen() ? next() : res.redirect(303, '/#wachtlijst'));
// Abonnement afsluiten kan alleen als de betaalprovider later automatisch mag afschrijven (ICEPAY: nog niet).
const needRecurring = (req, res, next) => (payments.recurring ? next() : res.redirect(303, '/abonnement'));

// Eén gratis account-shot per adres.
function grantAccountShot(c) {
  if (!c.postcode || !c.house_number) return 1; // adres nog onbekend: bij eerste bestelling gecheckt
  const used = db.prepare('SELECT 1 FROM customers WHERE id != ? AND postcode = ? AND house_number = ? AND account_created_at IS NOT NULL').get(c.id, c.postcode, c.house_number);
  return used ? 0 : 1;
}

r.get('/account', (req, res) => {
  if (!req.customer) return res.send(page(req, { title: 'Inloggen', body: A.authPage(req, { next: req.query.next || '' }) }));
  const c = req.customer;
  res.send(page(req, { title: 'Mijn account', body: A.dashboard(req, {
    customer: c, subs: SUB.forCustomer(c.id), msg: req.query.ok ? decodeURIComponent(req.query.ok) : null,
    orders: db.prepare("SELECT * FROM orders WHERE customer_id = ? AND status != 'open' ORDER BY id DESC").all(c.id),
    invoices: db.prepare('SELECT i.* FROM invoices i JOIN orders o ON o.id = i.order_id WHERE o.customer_id = ?').all(c.id),
    rewardsAvailable: require('../lib/referral').available(c.id),
    kortingen: require('../lib/kortingen').forEmail(c.email),
  }) }));
});

r.post('/account/inloggen', (req, res) => {
  const ip = req.ip;
  const email = String(req.body.email || '').trim().toLowerCase();
  const c = db.prepare('SELECT * FROM customers WHERE email = ?').get(email);
  if (session.tooMany(ip) || !c || !session.checkPassword(req.body.password, c.password_hash)) {
    session.failed(ip);
    return res.send(page(req, { title: 'Inloggen', body: A.authPage(req, { error: 'E-mailadres of wachtwoord klopt niet.', next: req.body.next, email }) }));
  }
  login(req, c.id);
  iplog.add(c.id, req.ip, 'inlog');
  res.redirect(safeNext(req.body.next));
});

r.post('/account/registreren', (req, res) => {
  const email = String(req.body.email || '').trim().toLowerCase();
  const pw = String(req.body.password || '');
  const fail = (error) => res.send(page(req, { title: 'Account aanmaken', body: A.authPage(req, { error, mode: 'register', next: req.body.next }) }));
  if (!validEmail(email)) return fail('Vul een geldig e-mailadres in.');
  if (pw.length < 8) return fail('Kies een wachtwoord van minimaal 8 tekens.');
  let c = db.prepare('SELECT * FROM customers WHERE email = ?').get(email);
  if (c && c.password_hash) return fail('Er bestaat al een account met dit e-mailadres. Log in, of kies "Wachtwoord vergeten".');
  if (!c) c = db.prepare('SELECT * FROM customers WHERE id = ?').get(db.prepare('INSERT INTO customers (email, first_name, last_name) VALUES (?,?,?)').run(email, String(req.body.first_name || '').slice(0, 80), String(req.body.last_name || '').slice(0, 80)).lastInsertRowid);
  db.prepare('UPDATE customers SET password_hash = ?, account_created_at = CURRENT_TIMESTAMP, free_shot_available = ?, newsletter = MAX(newsletter, ?) WHERE id = ?')
    .run(session.hashPassword(pw), grantAccountShot(c), req.body.newsletter ? 1 : 0, c.id);
  login(req, c.id);
  iplog.add(c.id, req.ip, 'account');
  res.redirect(safeNext(req.body.next));
});

// Vanaf de bedankpagina: alleen een wachtwoord kiezen.
r.post('/account/vanuit-bestelling', (req, res) => {
  const o = orders.get(Number(req.body.order));
  if (!o || req.session.thanksOrder !== o.id || String(req.body.password || '').length < 8) return res.redirect('/');
  const c = db.prepare('SELECT * FROM customers WHERE id = ?').get(o.customer_id);
  if (c.password_hash) return res.redirect('/account');
  db.prepare('UPDATE customers SET password_hash = ?, account_created_at = CURRENT_TIMESTAMP, free_shot_available = ? WHERE id = ?').run(session.hashPassword(req.body.password), grantAccountShot(c), c.id);
  login(req, c.id);
  iplog.add(c.id, req.ip, 'account');
  res.redirect('/account?ok=' + encodeURIComponent('Je account is aangemaakt. Je gratis shot gaat mee met je volgende bestelling.'));
});

r.post('/account/uitloggen', (req, res) => { req.regenerate(); req.session = { csrf: crypto.randomBytes(16).toString('hex') }; res.redirect('/'); });

r.get('/account/wachtwoord-vergeten', (req, res) => res.send(page(req, { title: 'Wachtwoord vergeten', body: A.simpleForm(req, {
  title: 'Wachtwoord vergeten', text: 'Vul je e-mailadres in. Je krijgt een link om een nieuw wachtwoord te kiezen.', action: '/account/wachtwoord-vergeten', button: 'Stuur link',
  fields: html`<label class="f">E-mailadres<input type="email" name="email" required></label>` }) })));
r.post('/account/wachtwoord-vergeten', (req, res) => {
  const c = db.prepare('SELECT * FROM customers WHERE email = ?').get(String(req.body.email || '').trim().toLowerCase());
  if (c && c.password_hash) {
    const token = crypto.randomBytes(24).toString('hex');
    db.prepare('INSERT INTO password_resets (token, kind, user_id, expires) VALUES (?,?,?,?)').run(token, 'klant', c.id, Date.now() + 3600000);
    const base = process.env.BASE_URL || `${req.protocol}://${req.get('host')}`;
    mail.send({ to: c.email, kind: 'wachtwoord', customer_id: c.id, subject: 'Nieuw wachtwoord voor Ginger Gold', title: 'Nieuw wachtwoord kiezen',
      body: html`<p>Klik op de link om een nieuw wachtwoord te kiezen. De link werkt een uur.</p><p><a style="color:#f0d488" href="${base}/account/nieuw-wachtwoord/${token}">Nieuw wachtwoord kiezen</a></p>` });
  }
  res.send(page(req, { title: 'Wachtwoord vergeten', body: A.simpleForm(req, { title: 'Check je mail', action: '/account/wachtwoord-vergeten', button: 'Opnieuw sturen',
    msg: 'Als er een account bij dit e-mailadres hoort, krijg je binnen een paar minuten een mail.', fields: html`<label class="f">E-mailadres<input type="email" name="email" required></label>` }) }));
});
const resetRow = (t) => db.prepare("SELECT * FROM password_resets WHERE token = ? AND kind = 'klant' AND expires > ?").get(t, Date.now());
r.get('/account/nieuw-wachtwoord/:token', (req, res) => {
  if (!resetRow(req.params.token)) return res.redirect('/account/wachtwoord-vergeten');
  res.send(page(req, { title: 'Nieuw wachtwoord', body: A.simpleForm(req, { title: 'Kies een nieuw wachtwoord', action: req.originalUrl, button: 'Opslaan',
    fields: html`<label class="f">Nieuw wachtwoord <span class="opt">(minimaal 8 tekens)</span><input type="password" name="password" minlength="8" required autocomplete="new-password"></label>` }) }));
});
r.post('/account/nieuw-wachtwoord/:token', (req, res) => {
  const row = resetRow(req.params.token);
  if (!row || String(req.body.password || '').length < 8) return res.redirect('/account/wachtwoord-vergeten');
  db.prepare('UPDATE customers SET password_hash = ? WHERE id = ?').run(session.hashPassword(req.body.password), row.user_id);
  db.prepare('DELETE FROM password_resets WHERE token = ?').run(row.token);
  login(req, row.user_id);
  iplog.add(row.user_id, req.ip, 'inlog');
  res.redirect('/account?ok=' + encodeURIComponent('Je nieuwe wachtwoord is opgeslagen.'));
});

r.post('/account/gegevens', needLogin, (req, res) => {
  const { cleanAddress, validAddress } = shopHelpers();
  const d = cleanAddress({ ...req.body, email: req.customer.email });
  const err = validAddress(d);
  if (err) return res.redirect('/account?ok=' + encodeURIComponent('Niet opgeslagen: ' + err));
  db.prepare('UPDATE customers SET first_name=?, last_name=?, street=?, house_number=?, postcode=?, city=?, phone=?, company=?, vat_number=?, newsletter=? WHERE id = ?')
    .run(d.first_name, d.last_name, d.street, d.house_number, d.postcode, d.city, d.phone, d.company, d.vat_number, d.newsletter, req.customer.id);
  res.redirect('/account?ok=' + encodeURIComponent('Je gegevens zijn opgeslagen.'));
});

// ---- Breng een vriend ----
const referral = require('../lib/referral');
const RV = require('../views/referral');
function referralPage(req, res, extra = {}) {
  const c = db.prepare('SELECT * FROM customers WHERE id = ?').get(req.customer.id);
  const code = referral.ensureCode(c);
  const base = process.env.BASE_URL || `${req.protocol}://${req.get('host')}`;
  const hasActiveSub = !!db.prepare("SELECT 1 FROM subscriptions WHERE customer_id = ? AND status = 'actief'").get(c.id);
  res.send(page(req, { title: 'Breng een vriend', body: RV.accountReferral(req, { customer: c, code, link: `${base}/?ref=${code}`, sum: referral.summaryFor(c.id), hasActiveSub, msg: req.query.ok ? String(req.query.ok) : null, ...extra }) }));
}
r.get('/account/breng-een-vriend', (req, res) => (req.customer ? referralPage(req, res) : res.redirect('/account?next=/account/breng-een-vriend')));
r.post('/account/breng-een-vriend/abonnement', needLogin, (req, res) => {
  db.prepare('UPDATE customers SET auto_add_free_bottles = ? WHERE id = ?').run(req.body.on ? 1 : 0, req.customer.id);
  res.redirect('/account/breng-een-vriend?ok=' + encodeURIComponent(req.body.on ? 'Je gratis flessen gaan mee met je volgende levering.' : 'Je gratis flessen blijven staan.'));
});
r.get('/account/breng-een-vriend/uitbetalen', needLogin, (req, res) => {
  const n = referral.available(req.customer.id);
  if (n < require('../lib/settings').get('payout_min_rewards')) return res.redirect('/account/breng-een-vriend');
  res.send(page(req, { title: 'Uitbetalen', body: RV.payoutForm(req, { customer: req.customer, available: n }) }));
});
r.post('/account/breng-een-vriend/uitbetalen', needLogin, (req, res) => {
  try {
    referral.requestPayout(req.customer.id, req.body);
    res.redirect('/account/breng-een-vriend?ok=' + encodeURIComponent('Je aanvraag is binnen. We maken het bedrag binnen 30 dagen over.'));
  } catch (e) {
    const { iban, ...rest } = req.body;
    res.send(page(req, { title: 'Uitbetalen', body: RV.payoutForm(req, { customer: req.customer, available: referral.available(req.customer.id), values: rest, error: e.message }) }));
  }
});

r.get('/account/factuur/:number', needLogin, (req, res) => {
  const inv = db.prepare('SELECT i.* FROM invoices i JOIN orders o ON o.id = i.order_id WHERE i.number = ? AND o.customer_id = ?').get(req.params.number, req.customer.id);
  if (!inv) return res.redirect('/account');
  res.send(invoice({ inv, order: orders.get(inv.order_id), items: orders.items(inv.order_id) }));
});

// ---- Abonnement afsluiten ----
function readItems(body) {
  return pricing.products().map((p) => ({ product_id: p.id, qty: Math.max(0, Math.min(500, Math.floor(Number(body[`qty_${p.id}`]) || 0))) })).filter((i) => i.qty > 0);
}
r.get('/abonnement', (req, res) => res.send(page(req, { title: 'Abonnement', active: '/abonnement', body: A.subscribePage(req, { values: req.session.pendingSub ? { items: Object.fromEntries(req.session.pendingSub.items.map((i) => [i.product_id, i.qty])), frequency: req.session.pendingSub.frequency } : {} }) })));
r.post('/abonnement', needOrdering, needRecurring, (req, res) => {
  const items = readItems(req.body);
  const frequency = SUB.FREQUENCIES.includes(Number(req.body.frequency)) ? Number(req.body.frequency) : 2;
  const q = pricing.quote(items, { subscription: true });
  if (!q.lines.length || q.errors.length) return res.send(page(req, { title: 'Abonnement', body: A.subscribePage(req, { values: { items: Object.fromEntries(items.map((i) => [i.product_id, i.qty])), frequency }, error: q.errors[0] || 'Kies eerst wat je wilt ontvangen.' }) }));
  req.session.pendingSub = { items, frequency };
  res.redirect(req.customer ? '/abonnement/bevestigen' : '/account?next=/abonnement/bevestigen');
});
r.get('/abonnement/bevestigen', needOrdering, needRecurring, (req, res) => {
  if (!req.session.pendingSub) return res.redirect('/abonnement');
  if (!req.customer) return res.redirect('/account?next=/abonnement/bevestigen');
  const { items, frequency } = req.session.pendingSub;
  const q = pricing.quote(items, { subscription: true });
  res.send(page(req, { title: 'Abonnement bevestigen', body: A.subscribeConfirm(req, { q, next: delivery.firstOpenDay({ need: q.equiv }), frequency, customer: req.customer }) }));
});
r.post('/abonnement/bevestigen', needOrdering, needRecurring, async (req, res, next) => {
  try {
    if (!req.session.pendingSub || !req.customer) return res.redirect('/abonnement');
    const { cleanAddress, validAddress, upsertCustomer, lastTouch } = shopHelpers();
    const d = cleanAddress({ ...req.body, email: req.customer.email });
    const { items, frequency } = req.session.pendingSub;
    const q = pricing.quote(items, { subscription: true });
    const nextDay = delivery.firstOpenDay({ need: q.equiv });
    const err = validAddress(d) || (!nextDay.date && 'Er is op dit moment geen leverdag met ruimte.');
    if (err) return res.send(page(req, { title: 'Abonnement bevestigen', body: A.subscribeConfirm(req, { q, next: nextDay, frequency, customer: { ...req.customer, ...d }, error: err }) }));
    const c = upsertCustomer(d);
    const s = SUB.create(c, items, frequency);
    const order = orders.create({ customer: c, data: d, quote: q, deliveryDate: nextDay.date, type: 'abonnement', subscriptionId: s.id, touch: lastTouch(req) });
    const pay = await payments.checkout(req, order, q.lines, { saveForLater: true, customer: c });
    db.prepare('UPDATE orders SET pay_token = ?, stripe_session_id = ? WHERE id = ?').run(pay.token, pay.sessionId || null, order.id);
    req.session.pendingSub = null;
    res.redirect(303, pay.url);
  } catch (e) { next(e); }
});

// ---- Abonnement zelf beheren ----
function ownSub(req, res) {
  const s = SUB.get(Number(req.params.id));
  if (!s || !req.customer || s.customer_id !== req.customer.id) { res.redirect('/account'); return null; }
  return s;
}
const done = (res, s, msg) => res.redirect(`/account?ok=${encodeURIComponent(msg)}#abonnement-${s.id}`);
const locked = (res, s) => done(res, s, 'Deze levering wordt al voorbereid en kan niet meer gewijzigd worden.');

r.post('/account/abonnement/:id/overslaan', (req, res) => { const s = ownSub(req, res); if (!s) return; if (!SUB.canChange(s)) return locked(res, s); SUB.skip(s); done(res, s, `Overgeslagen. Je volgende levering is ${T.nice(SUB.get(s.id).next_delivery)}.`); });
r.post('/account/abonnement/:id/verschuiven', (req, res) => {
  const s = ownSub(req, res); if (!s) return; if (!SUB.canChange(s)) return locked(res, s);
  try { SUB.shift(s, String(req.body.date)); done(res, s, `Verschoven naar ${T.nice(req.body.date)}.`); } catch (e) { done(res, s, e.message); }
});
r.post('/account/abonnement/:id/extra', (req, res) => { const s = ownSub(req, res); if (!s) return; if (!SUB.canChange(s)) return locked(res, s); SUB.setExtra(s, readItems(req.body)); done(res, s, 'Je extra producten gaan mee met de volgende levering.'); });
r.post('/account/abonnement/:id/wijzigen', (req, res) => {
  const s = ownSub(req, res); if (!s) return;
  const items = readItems(req.body);
  const q = pricing.quote(items, { subscription: true });
  if (!q.lines.length || q.errors.length) return done(res, s, 'Niet opgeslagen: ' + (q.errors[0] || 'kies minimaal één product.'));
  const f = SUB.FREQUENCIES.includes(Number(req.body.frequency)) ? Number(req.body.frequency) : s.frequency_weeks;
  SUB.update(s, items, f);
  done(res, s, SUB.canChange(s) ? 'Je abonnement is aangepast.' : 'Je abonnement is aangepast. De levering die al wordt voorbereid blijft zoals hij was.');
});
r.post('/account/abonnement/:id/pauzeren', (req, res) => {
  const s = ownSub(req, res); if (!s) return;
  const until = /^\d{4}-\d{2}-\d{2}$/.test(req.body.until || '') && req.body.until > T.today() ? req.body.until : null;
  SUB.pause(s, until); done(res, s, until ? `Gepauzeerd. Vanaf ${T.nice(until)} gaat je abonnement vanzelf weer door.` : 'Gepauzeerd. Start weer wanneer je wilt.');
});
r.post('/account/abonnement/:id/hervatten', (req, res) => { const s = ownSub(req, res); if (!s) return; SUB.resume({ ...s, pause_until: null }); done(res, s, `Welkom terug! Je volgende levering is ${T.nice(SUB.get(s.id).next_delivery)}.`); });
r.post('/account/abonnement/:id/opzeggen', (req, res) => {
  const s = ownSub(req, res); if (!s) return;
  SUB.cancel(s, SUB.CANCEL_REASONS.includes(req.body.reason) ? req.body.reason : null, String(req.body.note || '').slice(0, 1000));
  done(res, s, 'Je abonnement is opgezegd. Bedankt dat je klant was!');
});

module.exports = r;

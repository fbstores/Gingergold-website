// ICEPAY-koppeling: betaling aanmaken, webhook met handtekening, terugbetalen. Tegen een nagebootste ICEPAY-server (geen internet nodig).
const test = require('node:test');
const assert = require('node:assert');
const http = require('http');
const crypto = require('crypto');
const os = require('os'); const path = require('path'); const fs = require('fs');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'gg-icepay-'));
process.env.DATABASE_FILE = path.join(tmp, 'test.sqlite');
process.env.NODE_ENV = 'production';
process.env.STRIPE_SECRET_KEY = '';
process.env.DEMO_PAYMENTS = '';
process.env.ICEPAY_MERCHANT_ID = '12345';
process.env.ICEPAY_MERCHANT_SECRET = 'geheim-test';

const payments_ = {}; const calls = [];
const fake = http.createServer((req, res) => {
  let body = ''; req.on('data', (c) => { body += c; });
  req.on('end', () => {
    calls.push({ method: req.method, url: req.url, auth: req.headers.authorization, body: body ? JSON.parse(body) : null });
    const send = (code, obj) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(obj)); };
    if (req.method === 'POST' && req.url === '/api/payments') {
      const b = JSON.parse(body); const key = 'pi-test' + (Object.keys(payments_).length + 1);
      payments_[key] = { key, status: 'started', financialStatus: 'uncleared', amount: b.amount, reference: b.reference, paymentMethod: null, isTest: true };
      return send(201, { ...payments_[key], links: { checkout: 'https://checkout.icepay.com/pay/' + key } });
    }
    const m = req.url.match(/^\/api\/payments\/(pi-[a-z0-9]+)(\/refund)?$/);
    if (m && payments_[m[1]]) {
      if (m[2]) return send(201, { key: 'pr-1', status: 'pending' });
      return send(200, payments_[m[1]]);
    }
    if (req.url === '/api/payments/methods') return send(200, [{ id: 'ideal', description: 'iDEAL | Wero' }]);
    send(404, { message: 'niet gevonden' });
  });
});

let api, app, server, base;
test.before(async () => {
  await new Promise((r) => fake.listen(0, '127.0.0.1', r));
  process.env.ICEPAY_API_URL = `http://127.0.0.1:${fake.address().port}/api`;
  app = require('../server/app');
  server = app.listen(0); base = `http://127.0.0.1:${server.address().port}`;
  api = require('../server/lib/payments');
});
test.after(() => { server.close(); fake.close(); });

const sign = (raw) => crypto.createHmac('sha256', 'geheim-test').update(raw).digest('base64');
function makeOrder() {
  const db = require('../server/lib/db'); const orders = require('../server/lib/orders'); const pricing = require('../server/lib/pricing');
  const c = db.prepare('SELECT * FROM customers WHERE id = ?').get(db.prepare("INSERT INTO customers (email, first_name) VALUES (?, 'Test')").run(`k${Date.now()}${Math.random()}@test.nl`).lastInsertRowid);
  return orders.create({ customer: c, data: { email: c.email, first_name: 'Test' }, quote: pricing.quote([{ product_id: pricing.products()[0].id, qty: 3 }]), deliveryDate: '2027-01-06' });
}
const fakeReq = { protocol: 'https', get: () => 'gingergold.nl' };

test('ICEPAY gekoppeld = testomgeving, abonnementen nog niet', () => {
  assert.strictEqual(api.provider, 'icepay');
  assert.strictEqual(api.mode, 'test');
  assert.strictEqual(api.recurring, false);
});

test('afrekenen maakt een ICEPAY-betaling met het juiste bedrag en terugkeeradres', async () => {
  const o = makeOrder();
  const pay = await api.checkout(fakeReq, o, []);
  const call = calls.find((c) => c.method === 'POST' && c.url === '/api/payments');
  assert.strictEqual(call.auth, 'Basic ' + Buffer.from('12345:geheim-test').toString('base64'));
  assert.strictEqual(call.body.amount.value, o.total_cents);
  assert.strictEqual(call.body.reference, o.number);
  assert.ok(call.body.redirectUrl.startsWith(`https://gingergold.nl/bedankt?order=${o.id}&t=${pay.token}`));
  assert.strictEqual(call.body.webhookUrl, 'https://gingergold.nl/icepay/webhook');
  assert.strictEqual(call.body.meta.redirectBackToMerchant, true);
  assert.ok(pay.url.startsWith('https://checkout.icepay.com/'));
  assert.ok(pay.sessionId.startsWith('pi-'));
  await assert.rejects(api.checkout(fakeReq, o, [], { saveForLater: true }), /Abonnementen/);
});

test('webhook: alleen met geldige handtekening, daarna betaald + factuur', async () => {
  const db = require('../server/lib/db'); const orders = require('../server/lib/orders');
  const o = makeOrder();
  const pay = await api.checkout(fakeReq, o, []);
  db.prepare('UPDATE orders SET pay_token = ?, stripe_session_id = ? WHERE id = ?').run(pay.token, pay.sessionId, o.id);
  payments_[pay.sessionId].status = 'completed';
  payments_[pay.sessionId].paymentMethod = { type: 'ideal' };
  const raw = JSON.stringify({ key: pay.sessionId, status: 'completed', reference: o.number, amount: { value: o.total_cents, currency: 'eur' } }).replace(/\//g, '\\/');
  const post = (sig) => fetch(`${base}/icepay/webhook`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'ICEPAY-Signature': sig }, body: raw });
  assert.strictEqual((await post('fout')).status, 401);
  assert.strictEqual(orders.get(o.id).status, 'open');
  assert.strictEqual((await post(sign(raw))).status, 200);
  const paid = orders.get(o.id);
  assert.strictEqual(paid.status, 'betaald');
  assert.strictEqual(paid.payment_method, 'iDEAL');
  assert.strictEqual(paid.stripe_payment_intent, pay.sessionId);
  assert.ok(db.prepare('SELECT 1 FROM invoices WHERE order_id = ?').get(o.id));
  assert.strictEqual((await post(sign(raw))).status, 200); // dubbele melding: geen probleem
});

test('webhook met een vervalst (niet betaald) bericht verandert niets', async () => {
  const db = require('../server/lib/db'); const orders = require('../server/lib/orders');
  const o = makeOrder();
  const pay = await api.checkout(fakeReq, o, []);
  db.prepare('UPDATE orders SET stripe_session_id = ? WHERE id = ?').run(pay.sessionId, o.id);
  const raw = JSON.stringify({ key: pay.sessionId, status: 'completed', reference: o.number });
  const r = await fetch(`${base}/icepay/webhook`, { method: 'POST', headers: { 'ICEPAY-Signature': sign(raw) }, body: raw });
  assert.strictEqual(r.status, 200);
  assert.strictEqual(orders.get(o.id).status, 'open'); // ICEPAY zelf zegt nog 'started'
});

test('bedankpagina: betaalde ICEPAY-betaling wordt meteen bevestigd', async () => {
  const db = require('../server/lib/db');
  const o = makeOrder();
  const pay = await api.checkout(fakeReq, o, []);
  db.prepare('UPDATE orders SET pay_token = ?, stripe_session_id = ? WHERE id = ?').run(pay.token, pay.sessionId, o.id);
  payments_[pay.sessionId].status = 'completed';
  const r = await fetch(`${base}/bedankt?order=${o.id}&t=${pay.token}`);
  assert.strictEqual(r.status, 200);
  assert.match(await r.text(), /Je betaling is gelukt/);
});

test('terugbetalen gaat via ICEPAY', async () => {
  const r = await api.refund('pi-test1', 500, 'GG-1-terugbetaling');
  assert.strictEqual(r.id, 'pr-1');
  const call = calls.find((c) => c.url === '/api/payments/pi-test1/refund');
  assert.deepStrictEqual(call.body, { reference: 'GG-1-terugbetaling', amount: { value: 500 } });
});

test('sleutels testen geeft de betaalmethodes', async () => {
  assert.deepStrictEqual(await api.icepayTest(), ['iDEAL | Wero']);
});

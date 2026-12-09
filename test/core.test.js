// Automatische tests van de belangrijkste rekenregels. Draaien met: npm test
const test = require('node:test');
const assert = require('node:assert');
const os = require('os'); const path = require('path'); const fs = require('fs');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'gg-test-'));
process.env.DATABASE_FILE = path.join(tmp, 'test.sqlite');

const db = require('../server/lib/db');
const settings = require('../server/lib/settings');
const pricing = require('../server/lib/pricing');
const delivery = require('../server/lib/delivery');
const orders = require('../server/lib/orders');
const SUB = require('../server/lib/subscriptions');
const T = require('../server/lib/time');
const [fles, shot] = pricing.products();

test('staffelprijzen fles (los en abonnement) volgens het websiteplan', () => {
  const p = (q, sub) => pricing.unitPrice(fles, q, sub);
  assert.deepStrictEqual([p(1), p(2), p(3), p(5), p(6), p(11), p(12), p(40)], [2495, 2495, 2245, 2245, 2120, 2120, 1995, 1995]);
  assert.deepStrictEqual([p(1, true), p(3, true), p(6, true), p(12, true)], [2245, 1995, 1870, 1745]);
});

test('shots: minimaal 3, staffels 12 en 30', () => {
  assert.ok(pricing.quote([{ product_id: shot.id, qty: 2 }]).errors.length);
  const s = (q) => pricing.unitPrice(shot, q);
  assert.deepStrictEqual([s(3), s(12), s(30)], [295, 265, 250]);
});

test('totaal, btw en verzendkosten', () => {
  const q = pricing.quote([{ product_id: fles.id, qty: 3 }]);
  assert.strictEqual(q.subtotal_cents, 3 * 2245);
  assert.strictEqual(q.shipping_cents, settings.get('shipping_cents'));
  assert.strictEqual(q.total_cents, 3 * 2245 + settings.get('shipping_cents'));
  assert.strictEqual(q.vat_cents, Math.round(q.total_cents - q.total_cents / 1.09));
  const qs = pricing.quote([{ product_id: shot.id, qty: 3 }]);
  assert.strictEqual(qs.carrier, 'PostNL');
});

test('besteltermijn: woensdag-levering sluit dinsdag 23:59 (Nederlandse tijd)', () => {
  settings.set('delivery_status', 'open');
  const wed = '2027-01-13';
  assert.strictEqual(delivery.cutoffPassed(wed, new Date('2027-01-12T22:59:00Z')), false); // di 23:59 NL
  assert.strictEqual(delivery.cutoffPassed(wed, new Date('2027-01-12T23:00:00Z')), true); // wo 00:00 NL
  assert.strictEqual(delivery.cutoffText(wed).endsWith('23:59'), true);
  assert.strictEqual(delivery.cutoffRule(), 'dinsdag 23:59');
  const next = delivery.firstOpenDay({ now: new Date('2027-01-12T23:30:00Z') });
  assert.strictEqual(next.date, '2027-01-20');
});

test('pre-launch: eerste leverdag niet eerder dan ingesteld', () => {
  settings.set('delivery_status', 'prelaunch'); settings.set('first_delivery_date', '2027-01-06');
  assert.strictEqual(delivery.firstOpenDay({ now: new Date('2026-12-09T12:00:00Z') }).date, '2027-01-06');
  settings.set('delivery_status', 'open');
});

test('gesloten dag wordt overgeslagen, capaciteit vol = volgende week', () => {
  const now = new Date('2027-02-01T08:00:00Z'); // maandag 9:00
  db.prepare('INSERT OR REPLACE INTO delivery_days (date, closed) VALUES (?, 1)').run('2027-02-03');
  assert.strictEqual(delivery.firstOpenDay({ now }).date, '2027-02-10');
  db.prepare('DELETE FROM delivery_days').run();
  settings.set('capacity_per_day', 2);
  const c = db.prepare("INSERT INTO customers (email) VALUES ('cap@test.nl')").run().lastInsertRowid;
  const o = orders.create({ customer: { id: c }, data: { email: 'cap@test.nl' }, quote: pricing.quote([{ product_id: fles.id, qty: 2 }]), deliveryDate: '2027-02-03' });
  orders.markPaid(o.id);
  const r = delivery.firstOpenDay({ now, need: 1 });
  assert.strictEqual(r.soldOut, '2027-02-03');
  assert.strictEqual(r.date, '2027-02-10');
  settings.set('capacity_per_day', 25);
});

test('abonnement: overslaan, pauzeren en hervatten levert nooit twee keer op dezelfde dag', () => {
  const c = db.prepare("SELECT * FROM customers WHERE id = ?").get(db.prepare("INSERT INTO customers (email, first_name) VALUES ('sub@test.nl', 'Sub')").run().lastInsertRowid);
  let s = SUB.create(c, [{ product_id: fles.id, qty: 2 }], 2);
  const first = delivery.firstOpenDay().date;
  const o = orders.create({ customer: c, data: { email: c.email }, quote: SUB.quoteFor(s), deliveryDate: first, type: 'abonnement', subscriptionId: s.id });
  SUB.afterPayment(o, { reusable: 'pm_x', label: 'test' });
  s = SUB.get(s.id);
  assert.strictEqual(s.status, 'actief');
  assert.strictEqual(s.next_delivery, T.addDays(first, 14));
  assert.strictEqual(SUB.quoteFor(s).lines[0].unit_cents, 2245);
  SUB.skip(s); s = SUB.get(s.id);
  assert.strictEqual(s.next_delivery, T.addDays(first, 28));
  SUB.pause(s, null); SUB.resume({ ...SUB.get(s.id), pause_until: null }); s = SUB.get(s.id);
  assert.ok(s.next_delivery > first, 'na hervatten niet opnieuw op de eerste leverdag');
});

test('bestelling betaald: factuurnummer doorlopend en orderbevestiging in de wachtrij', () => {
  const n = db.prepare('SELECT COUNT(*) n FROM invoices').get().n;
  assert.ok(n >= 2);
  const nums = db.prepare('SELECT number FROM invoices ORDER BY id').all().map((x) => Number(x.number.split('-').pop()));
  nums.forEach((v, i) => assert.strictEqual(v, i + 1));
  assert.ok(db.prepare("SELECT COUNT(*) n FROM emails WHERE kind = 'orderbevestiging'").get().n >= 1);
});

test('nergens "biologisch" of "bio" op de pagina\'s (zolang de instelling uit staat)', async () => {
  settings.set('organic_enabled', false);
  const app = require('../server/app');
  const server = app.listen(0);
  const port = server.address().port;
  try {
    for (const p of ['/', '/bestellen', '/abonnement', '/ons-verhaal', '/wat-zit-erin', '/veelgestelde-vragen', '/contact', '/breng-een-vriend', '/actievoorwaarden', '/proef']) {
      const body = await (await fetch(`http://127.0.0.1:${port}${p}`)).text();
      const text = body.replace(/<[^>]+>/g, ' ').replace(/in je bio\b/g, ''); // "in je bio" = Instagram-profiel
      assert.ok(!/\bbio(logisch\w*)?\b/i.test(text), `${p} bevat het woord bio/biologisch`);
      assert.ok(!/in één keer (op|drinken)/i.test(text), `${p} zegt "in één keer drinken"`);
    }
  } finally { server.close(); }
});

test('bestellen is server-side dicht in pre-launch (tenzij aangezet)', async () => {
  settings.set('delivery_status', 'prelaunch');
  settings.set('prelaunch_orders_allowed', false);
  assert.strictEqual(delivery.orderingOpen(), false);
  const app = require('../server/app');
  const server = app.listen(0);
  const port = server.address().port;
  try {
    for (const p of ['/afrekenen', '/abonnement/bevestigen']) {
      const r = await fetch(`http://127.0.0.1:${port}${p}`, { redirect: 'manual' });
      assert.strictEqual(r.status, 303, p);
      assert.strictEqual(r.headers.get('location'), '/#wachtlijst', p);
    }
    settings.set('prelaunch_orders_allowed', true);
    assert.strictEqual(delivery.orderingOpen(), true);
  } finally { server.close(); settings.set('prelaunch_orders_allowed', false); }
});

test('in productie zonder betaalsleutel staat nagebootst betalen uit', () => {
  const { execFileSync } = require('child_process');
  const run = (env) => execFileSync(process.execPath, ['-e', "process.stdout.write(require('./server/lib/payments').mode)"],
    { cwd: path.join(__dirname, '..'), env: { ...process.env, STRIPE_SECRET_KEY: '', DATABASE_FILE: path.join(tmp, 'p.sqlite'), ...env } }).toString();
  assert.strictEqual(run({ NODE_ENV: 'production', DEMO_PAYMENTS: '' }), 'uit');
  assert.strictEqual(run({ NODE_ENV: 'production', DEMO_PAYMENTS: '1' }), 'demo');
  assert.strictEqual(run({ NODE_ENV: 'development', DEMO_PAYMENTS: '' }), 'demo');
});

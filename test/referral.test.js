// Tests Breng een vriend (docs/referral-programma.md, sectie Tests).
const test = require('node:test');
const assert = require('node:assert');
const os = require('os'); const path = require('path'); const fs = require('fs');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'gg-ref-'));
process.env.DATABASE_FILE = path.join(tmp, 'test.sqlite');

const db = require('../server/lib/db');
const pricing = require('../server/lib/pricing');
const orders = require('../server/lib/orders');
const R = require('../server/lib/referral');
const [fles, shot] = pricing.products();

let n = 0;
function customer(first, postcode, house) {
  n++;
  const id = db.prepare('INSERT INTO customers (email, first_name, last_name, street, house_number, postcode, city) VALUES (?,?,?,?,?,?,?)')
    .run(`k${n}@test.nl`, first, 'Test', 'Straat', house, postcode, 'Baarn').lastInsertRowid;
  return db.prepare('SELECT * FROM customers WHERE id = ?').get(id);
}
function paidOrder(c, items, { code = null, house = null, postcode = null, ip = null, freeBottles = 0 } = {}) {
  const q = pricing.quote(items, { freeBottles });
  const data = { ...c, house_number: house || c.house_number, postcode: postcode || c.postcode };
  const o = orders.create({ customer: c, data, quote: q, deliveryDate: '2027-01-06' });
  if (code) db.prepare('UPDATE orders SET referral_code = ? WHERE id = ?').run(code, o.id);
  if (freeBottles) R.reserveForOrder(c.id, freeBottles, o.id);
  if (ip) R.logIp(o.id, c.id, ip);
  orders.markPaid(o.id, { method: 'test' });
  return orders.get(o.id);
}
const refOf = (c) => db.prepare('SELECT * FROM referrals WHERE referred_customer_id = ?').get(c.id);
const rewards = (c) => db.prepare("SELECT status, COUNT(*) n FROM rewards WHERE customer_id = ? GROUP BY status").all(c.id).reduce((a, r) => ({ ...a, [r.status]: r.n }), {});

test('adres-sleutel: andere schrijfwijze is hetzelfde adres', () => {
  assert.strictEqual(R.addressKey('1234ab', '12-A'), R.addressKey('1234 AB', '12 a'));
  assert.strictEqual(R.addressKey('1234 AB', '12'), '1234AB|12|');
});

test('1 fles (€24,95) via code: direct goedgekeurd, 1 beloning', () => {
  const a = customer('Anna', '1000 AA', '1'); const code = R.ensureCode(a);
  const b = customer('Bert', '1000 AB', '2');
  paidOrder(b, [{ product_id: fles.id, qty: 1 }], { code });
  assert.strictEqual(refOf(b).status, 'approved');
  assert.deepStrictEqual(rewards(a), { available: 1 });
});

test('3 shots blijft onderweg, later 7 shots erbij: goedgekeurd; verzendkosten tellen niet', () => {
  const a = customer('Carla', '1000 AC', '3'); const code = R.ensureCode(a);
  const b = customer('Dirk', '1000 AD', '4');
  paidOrder(b, [{ product_id: shot.id, qty: 3 }], { code });
  assert.strictEqual(refOf(b).status, 'qualifying');
  assert.strictEqual(refOf(b).referred_spend_cents, 3 * 295);
  paidOrder(b, [{ product_id: shot.id, qty: 7 }]);
  assert.strictEqual(refOf(b).status, 'approved');
  assert.strictEqual(rewards(a).available, 1);
});

test('zelfde adres als aanbrenger of al bekend adres: afgewezen', () => {
  const a = customer('Eva', '1000 AE', '5'); const code = R.ensureCode(a);
  paidOrder(a, [{ product_id: fles.id, qty: 1 }]); // adres van Eva is nu bekend
  const b = customer('Frits', '1000 AF', '6');
  paidOrder(b, [{ product_id: fles.id, qty: 1 }], { code, postcode: '1000ae', house: '5' });
  assert.strictEqual(refOf(b).status, 'rejected');
  assert.ok(!rewards(a).available);
});

test('eigen code of geblokkeerde code wordt niet geaccepteerd bij afrekenen', () => {
  const a = customer('Gijs', '1000 AG', '7'); const code = R.ensureCode(a);
  assert.strictEqual(R.checkCodeForCheckout(code, { customer: a }).ok, false);
  db.prepare('UPDATE customers SET referral_blocked = 1 WHERE id = ?').run(a.id);
  assert.strictEqual(R.checkCodeForCheckout(code, { email: 'nieuw@test.nl' }).ok, false);
});

test('zelfde IP als aanbrenger: ter controle (flagged), na goedkeuring beloning', () => {
  const a = customer('Hans', '1000 AH', '8'); const code = R.ensureCode(a);
  paidOrder(a, [{ product_id: shot.id, qty: 3 }], { ip: '1.2.3.4' });
  const b = customer('Ilse', '1000 AI', '9');
  paidOrder(b, [{ product_id: fles.id, qty: 1 }], { code, ip: '1.2.3.4' });
  assert.strictEqual(refOf(b).status, 'flagged');
  R.decideFlagged(refOf(b).id, true);
  assert.strictEqual(refOf(b).status, 'approved');
});

test('gratis flessen inwisselen: alleen naast betaald product, na betaling redeemed', () => {
  const a = customer('Jan', '1000 AJ', '10');
  for (let i = 0; i < 3; i++) db.prepare("INSERT INTO rewards (customer_id, expires_at) VALUES (?, '2099-01-01')").run(a.id);
  assert.strictEqual(pricing.quote([], { freeBottles: 3 }).lines.length, 0);
  const o = paidOrder(a, [{ product_id: fles.id, qty: 1 }], { freeBottles: 3 });
  const free = orders.items(o.id).find((i) => i.free_reason === 'beloning');
  assert.strictEqual(free.qty, 3);
  assert.deepStrictEqual(rewards(a), { redeemed_bottle: 3 });
});

test('betaling mislukt: gereserveerde flessen weer beschikbaar', () => {
  const a = customer('Kim', '1000 AK', '11');
  db.prepare("INSERT INTO rewards (customer_id, expires_at) VALUES (?, '2099-01-01')").run(a.id);
  const q = pricing.quote([{ product_id: fles.id, qty: 1 }], { freeBottles: 1 });
  const o = orders.create({ customer: a, data: a, quote: q, deliveryDate: '2027-01-06' });
  R.reserveForOrder(a.id, 1, o.id);
  assert.deepStrictEqual(rewards(a), { reserved_order: 1 });
  R.releaseOrder(o.id);
  assert.deepStrictEqual(rewards(a), { available: 1 });
});

test('uitbetalen: minimum, 18+, IBAN-controle; afwijzen geeft beloningen terug', () => {
  const a = customer('Lies', '1000 AL', '12');
  for (let i = 0; i < 4; i++) db.prepare("INSERT INTO rewards (customer_id, expires_at) VALUES (?, '2099-01-01')").run(a.id);
  const base = { count: 5, full_name: 'Lies Test', address: 'Straat 12', date_of_birth: '1990-01-01', iban: 'NL91ABNA0417164300', own_account: '1' };
  assert.throws(() => R.requestPayout(a.id, base), /vanaf 5/);
  for (let i = 0; i < 3; i++) db.prepare("INSERT INTO rewards (customer_id, expires_at) VALUES (?, '2099-01-01')").run(a.id);
  assert.throws(() => R.requestPayout(a.id, { ...base, date_of_birth: '2015-01-01' }), /18/);
  assert.throws(() => R.requestPayout(a.id, { ...base, iban: 'NL00ABNA0417164300' }), /IBAN/);
  const pid = R.requestPayout(a.id, base);
  assert.deepStrictEqual(rewards(a), { available: 2, reserved_payout: 5 });
  R.payoutStatus(pid, 'rejected', 'test');
  assert.deepStrictEqual(rewards(a), { available: 7 });
  const pid2 = R.requestPayout(a.id, base);
  R.payoutStatus(pid2, 'paid');
  assert.deepStrictEqual(rewards(a), { available: 2, paid_out: 5 });
});

test('terugbetaling onder de drempel: beloning ingetrokken, of schuld als hij al gebruikt is', () => {
  const a = customer('Mark', '1000 AM', '13'); const code = R.ensureCode(a);
  const b = customer('Noor', '1000 AN', '14');
  const o = paidOrder(b, [{ product_id: fles.id, qty: 1 }], { code });
  assert.strictEqual(rewards(a).available, 1);
  db.prepare("UPDATE orders SET refunded_cents = 1000 WHERE id = ?").run(o.id); R.onRefund(o.id);
  assert.strictEqual(refOf(b).status, 'revoked');
  assert.deepStrictEqual(rewards(a), { revoked: 1 });
  // Tweede geval: beloning al gebruikt -> schuld, verrekend met de volgende.
  const c2 = customer('Olaf', '1000 AO', '15');
  const o2 = paidOrder(c2, [{ product_id: fles.id, qty: 1 }], { code });
  db.prepare("UPDATE rewards SET status = 'redeemed_bottle' WHERE customer_id = ? AND status = 'available'").run(a.id);
  db.prepare("UPDATE orders SET refunded_cents = 2000 WHERE id = ?").run(o2.id); R.onRefund(o2.id);
  assert.strictEqual(db.prepare('SELECT reward_debt FROM customers WHERE id = ?').get(a.id).reward_debt, 1);
  const c3 = customer('Piet', '1000 AP', '16');
  paidOrder(c3, [{ product_id: fles.id, qty: 1 }], { code });
  assert.strictEqual(refOf(c3).status, 'approved');
  assert.strictEqual(db.prepare('SELECT reward_debt FROM customers WHERE id = ?').get(a.id).reward_debt, 0);
  assert.ok(!rewards(a).available);
});

test('verlopen: onderweg na 12 maanden en beloning na geldigheid', () => {
  const a = customer('Quinten', '1000 AQ', '17'); const code = R.ensureCode(a);
  const b = customer('Rosa', '1000 AR', '18');
  paidOrder(b, [{ product_id: shot.id, qty: 3 }], { code });
  db.prepare("UPDATE referrals SET qualify_deadline = '2000-01-01' WHERE id = ?").run(refOf(b).id);
  db.prepare("INSERT INTO rewards (customer_id, expires_at) VALUES (?, '2000-01-01')").run(a.id);
  R.daily();
  assert.strictEqual(refOf(b).status, 'expired');
  assert.deepStrictEqual(rewards(a), { expired: 1 });
});

// Frank 12 dec: bestellingen op een gesloten leverdag schuiven naar de eerstvolgende open verzenddag.
const test = require('node:test');
const assert = require('node:assert');
const os = require('os'); const path = require('path'); const fs = require('fs');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'gg-dag-'));
process.env.DATABASE_FILE = path.join(tmp, 'test.sqlite');

const db = require('../server/lib/db');
const settings = require('../server/lib/settings');
const orders = require('../server/lib/orders');

test('betaalde bestelling op gesloten dag schuift op, verzonden niet', () => {
  settings.set('delivery_status', 'open');
  settings.set('delivery_weekdays', [3]);
  const now = new Date('2026-12-12T10:00:00Z');
  db.prepare("INSERT INTO customers (email, first_name) VALUES ('a@b.nl','An')").run();
  db.prepare("INSERT INTO orders (number, customer_id, status, delivery_date, email, first_name) VALUES ('260001',1,'betaald','2026-12-16','a@b.nl','An')").run();
  db.prepare("INSERT INTO orders (number, customer_id, status, delivery_date, email, first_name, shipped_at) VALUES ('260002',1,'betaald','2026-12-16','a@b.nl','An','2026-12-12')").run();
  db.prepare("INSERT INTO delivery_days (date, closed) VALUES ('2026-12-16',1),('2026-12-23',1)").run();
  const moved = orders.moveFromClosedDays(now);
  assert.deepStrictEqual(moved.map((m) => m.to), ['2026-12-30']);
  assert.strictEqual(db.prepare("SELECT delivery_date d FROM orders WHERE number = '260001'").get().d, '2026-12-30');
  assert.strictEqual(db.prepare("SELECT delivery_date d FROM orders WHERE number = '260002'").get().d, '2026-12-16');
  assert.strictEqual(db.prepare("SELECT COUNT(*) n FROM emails WHERE kind = 'levering_verschoven'").get().n, 1);
});

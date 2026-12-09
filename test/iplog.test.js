// Tests IP-adressen per klant: opslaan, tonen en na de bewaartermijn verwijderen.
const test = require('node:test');
const assert = require('node:assert');
const os = require('os'); const path = require('path'); const fs = require('fs');
process.env.DATABASE_FILE = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'gg-ip-')), 'test.sqlite');
const db = require('../server/lib/db');
const iplog = require('../server/lib/iplog');

test('opslaan, delen tussen klanten en opruimen na 6 maanden', () => {
  const a = db.prepare("INSERT INTO customers (email) VALUES ('a@t.nl')").run().lastInsertRowid;
  const b = db.prepare("INSERT INTO customers (email) VALUES ('b@t.nl')").run().lastInsertRowid;
  iplog.add(a, '::ffff:1.2.3.4', 'inlog');
  iplog.add(b, '1.2.3.4', 'account');
  db.prepare("INSERT INTO customer_ip_log (customer_id, ip_address, event, created_at) VALUES (?, '9.9.9.9', 'inlog', datetime('now','-7 months'))").run(a);
  assert.deepStrictEqual(iplog.recent(a).map((r) => r.ip), ['1.2.3.4', '9.9.9.9']);
  assert.strictEqual(iplog.othersOn('1.2.3.4', a)[0].id, Number(b));
  iplog.cleanup();
  assert.deepStrictEqual(iplog.recent(a).map((r) => r.ip), ['1.2.3.4']);
});

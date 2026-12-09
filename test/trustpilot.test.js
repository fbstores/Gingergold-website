// Trustpilot-uitnodiging via BCC bij de verzendmail.
const test = require('node:test');
const assert = require('node:assert');
const os = require('os'); const path = require('path'); const fs = require('fs');
process.env.DATABASE_FILE = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'gg-tp-')), 'test.sqlite');
delete process.env.MAILCHIMP_TRANSACTIONAL_KEY;
const db = require('../server/lib/db');
const mail = require('../server/lib/mail');
const settings = require('../server/lib/settings');

test('BCC en Trustpilot-blokje alleen bij de verzendmail', () => {
  const c = db.prepare("INSERT INTO customers (email, first_name) VALUES ('anna@t.nl', 'Anna')").run().lastInsertRowid;
  const o = db.prepare("INSERT INTO orders (number, customer_id, email, first_name, last_name, status, total_cents) VALUES ('260100', ?, 'anna@t.nl', 'Anna', 'de Boer', 'betaald', 1000)").run(c).lastInsertRowid;
  const a = db.prepare('SELECT * FROM emails WHERE id = ?').get(mail.send({ to: 'anna@t.nl', subject: 'x', body: 'y', kind: 'verzonden', customer_id: c, order_id: o }));
  assert.strictEqual(a.bcc, settings.get('trustpilot_bcc'));
  assert.match(a.html, /application\/json\+trustpilot/);
  assert.match(a.html, /"referenceId":"260100"/);
  const b = db.prepare('SELECT * FROM emails WHERE id = ?').get(mail.send({ to: 'anna@t.nl', subject: 'x', body: 'y', kind: 'orderbevestiging', customer_id: c, order_id: o }));
  assert.strictEqual(b.bcc, null);
  settings.set('trustpilot_on', false);
  const d = db.prepare('SELECT * FROM emails WHERE id = ?').get(mail.send({ to: 'anna@t.nl', subject: 'x', body: 'y', kind: 'verzonden', customer_id: c, order_id: o }));
  assert.strictEqual(d.bcc, null);
});

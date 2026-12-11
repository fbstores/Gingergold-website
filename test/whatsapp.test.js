// Tests voor WhatsApp in de inbox: webhook (handtekening, opslaan), antwoorden via de Graph API, 24-uursregel.
const test = require('node:test');
const assert = require('node:assert');
const os = require('os'); const path = require('path'); const fs = require('fs'); const crypto = require('crypto');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'gg-wa-'));
process.env.DATABASE_FILE = path.join(tmp, 'test.sqlite');
process.env.INBOX_ATTACH_DIR = path.join(tmp, 'bijlagen');

const db = require('../server/lib/db');
const settings = require('../server/lib/settings');
const inbox = require('../server/lib/inbox');
const wa = require('../server/lib/whatsapp');

settings.set('wa_phone_number_id', '1234567890');
settings.set('wa_token', 'testtoken');
settings.set('wa_app_secret', 'geheim');
const calls = [];
let fail = null;
wa.setFetch(async (url, opt) => {
  calls.push({ url, opt });
  if (fail) return { ok: false, status: 400, json: async () => ({ error: { message: fail } }) };
  return { ok: true, status: 200, json: async () => ({ messages: [{ id: 'wamid.UIT' + calls.length }] }) };
});

const hook = (msgs, contacts = [{ wa_id: '31612345678', profile: { name: 'Sanne' } }]) => ({ object: 'whatsapp_business_account', entry: [{ changes: [{ field: 'messages', value: { contacts, messages: msgs } }] }] });
const now = () => String(Math.floor(Date.now() / 1000));

test('handtekening van Meta wordt gecontroleerd', () => {
  const raw = Buffer.from('{"a":1}');
  const sig = 'sha256=' + crypto.createHmac('sha256', 'geheim').update(raw).digest('hex');
  assert.ok(wa.validSignature(raw, sig));
  assert.ok(!wa.validSignature(raw, 'sha256=' + '0'.repeat(64)));
  assert.ok(!wa.validSignature(raw, undefined));
});

test('berichten van hetzelfde nummer komen in één gesprek, gekoppeld aan de klant', () => {
  db.prepare("INSERT INTO customers (email, first_name, phone) VALUES ('sanne@x.nl', 'Sanne', '06-12345678')").run();
  const a = wa.handleWebhook(hook([{ from: '31612345678', id: 'wamid.1', timestamp: now(), type: 'text', text: { body: 'Hoi, hoe lang is het houdbaar?' } }]));
  const b = wa.handleWebhook(hook([{ from: '31612345678', id: 'wamid.2', timestamp: now(), type: 'image', image: { caption: 'zo?' } }]));
  assert.strictEqual(a.length, 1); assert.strictEqual(b[0].threadId, a[0].threadId);
  assert.strictEqual(wa.handleWebhook(hook([{ from: '31612345678', id: 'wamid.2', timestamp: now(), type: 'text', text: { body: 'x' } }])).length, 0, 'dubbel');
  const t = db.prepare('SELECT * FROM inbox_threads WHERE id = ?').get(a[0].threadId);
  assert.strictEqual(t.source, 'whatsapp'); assert.strictEqual(t.email, 'wa:31612345678'); assert.strictEqual(t.name, 'Sanne');
  assert.ok(t.customer_id);
  const last = db.prepare("SELECT body_text FROM inbox_messages WHERE thread_id = ? ORDER BY id DESC LIMIT 1").get(t.id);
  assert.match(last.body_text, /foto gestuurd: zo\?/);
});

test('antwoord gaat via WhatsApp; mislukte aflevering is zichtbaar', async () => {
  const t = db.prepare("SELECT * FROM inbox_threads WHERE source = 'whatsapp'").get();
  const id = await inbox.reply(t.id, 'Twee weken in de koelkast!');
  const c = calls.at(-1);
  assert.match(c.url, /graph\.facebook\.com\/v[\d.]+\/1234567890\/messages/);
  assert.strictEqual(c.opt.headers.Authorization, 'Bearer testtoken');
  const body = JSON.parse(c.opt.body);
  assert.strictEqual(body.to, '31612345678'); assert.strictEqual(body.text.body, 'Twee weken in de koelkast!');
  const m = db.prepare('SELECT * FROM inbox_messages WHERE id = ?').get(id);
  assert.strictEqual(m.status, 'verstuurd'); assert.ok(m.message_id.startsWith('wamid.UIT'));
  wa.handleWebhook({ entry: [{ changes: [{ value: { statuses: [{ id: m.message_id, status: 'failed', errors: [{ title: 'Re-engagement message' }] }] } }] }] });
  assert.strictEqual(db.prepare('SELECT status FROM inbox_messages WHERE id = ?').get(id).status, 'mislukt');
  fail = 'Invalid parameter';
  await assert.rejects(inbox.reply(t.id, 'nog een'), /Invalid parameter/);
  fail = null;
});

test('na 24 uur geen gewoon antwoord meer', async () => {
  const old = String(Math.floor(Date.now() / 1000) - 26 * 3600);
  const r = wa.handleWebhook(hook([{ from: '31687654321', id: 'wamid.oud', timestamp: old, type: 'text', text: { body: 'Hallo?' } }], []));
  const t = db.prepare('SELECT * FROM inbox_threads WHERE id = ?').get(r[0].threadId);
  assert.strictEqual(wa.windowOpen(t), false);
  const n = calls.length;
  await assert.rejects(inbox.reply(t.id, 'Hoi!'), /24 uur/);
  assert.strictEqual(calls.length, n, 'niets verstuurd');
  assert.strictEqual(wa.nicePhone(t.email), '+31 6 87654321');
});

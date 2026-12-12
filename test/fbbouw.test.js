// Tests voor FB Bouw en Onderhoud in dezelfde inbox (Frank 12 dec 2026): eigen merk per gesprek,
// eigen afzender, eigen standaardantwoorden en feiten, eigen toon bij Claude, en het contactformulier.
const test = require('node:test');
const assert = require('node:assert');
const os = require('os'); const path = require('path'); const fs = require('fs');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'gg-fbbouw-'));
process.env.DATABASE_FILE = path.join(tmp, 'test.sqlite');
process.env.INBOX_ATTACH_DIR = path.join(tmp, 'bijlagen');

const db = require('../server/lib/db');
const inbox = require('../server/lib/inbox');
const ai = require('../server/lib/inbox-ai');
const push = require('../server/lib/push');
const worker = require('../server/lib/inbox-worker');

const sent = [];
inbox.setTransport({ sendMail: async (m) => { sent.push(m); return { messageId: m.messageId }; } });
const pushed = [];
push.setSender(async (target, payload) => { pushed.push({ ...JSON.parse(payload), endpoint: target.endpoint }); });
let next = null;
const calls = [];
ai.setClient({ beta: { messages: { create: async (req) => { calls.push(req); return { model: 'test', stop_reason: 'end_turn', usage: {}, content: [{ type: 'text', text: JSON.stringify(next) }] }; } } } });
const admin = db.prepare("INSERT INTO admin_users (name, email, password_hash, is_owner) VALUES ('Frank', 'f@test.nl', 'x', 1)").run().lastInsertRowid;
push.subscribe(admin, { endpoint: 'https://push.example/1', keys: { p256dh: 'a', auth: 'b' } });
push.subscribe(admin, { endpoint: 'https://push.example/fb', keys: { p256dh: 'a', auth: 'b' } }, 'telefoon', 'fbbouw');

test('mail aan info@fbbouwenonderhoud.nl wordt een FB Bouw-gesprek, los van Ginger Gold', () => {
  const fb = inbox.storeIncoming({ from: 'piet@x.nl', name: 'Piet', to: 'info@fbbouwenonderhoud.nl', subject: 'Offerte badkamer', text: 'Kunnen jullie mijn badkamer doen?' });
  const gg = inbox.storeIncoming({ from: 'piet@x.nl', name: 'Piet', to: 'info@gingergold.nl', subject: 'Offerte badkamer', text: 'Andere vraag' });
  assert.strictEqual(fb.merk, 'fbbouw');
  assert.strictEqual(gg.merk, 'gingergold');
  assert.notStrictEqual(fb.threadId, gg.threadId, 'zelfde afzender en onderwerp, maar ander bedrijf: apart gesprek');
  assert.strictEqual(inbox.counts('fbbouw').open, 1);
  assert.strictEqual(inbox.counts('gingergold').open, 1);
  assert.strictEqual(inbox.counts().open, 2);
});

test('antwoord gaat uit vanaf FB Bouw, met eigen naam', async () => {
  const t = db.prepare("SELECT id FROM inbox_threads WHERE merk = 'fbbouw'").get();
  await inbox.reply(t.id, 'Beste Piet,\n\nIk kom graag kijken.\n\nMet vriendelijke groet,\nFrank');
  const m = sent.at(-1);
  assert.deepStrictEqual(m.from, { name: 'FB Bouw en Onderhoud', address: 'info@fbbouwenonderhoud.nl' });
  assert.match(m.messageId, /@fbbouwenonderhoud\.nl>$/);
  // Antwoord van de klant komt terug in hetzelfde FB Bouw-gesprek.
  const ourId = db.prepare("SELECT message_id FROM inbox_messages WHERE thread_id = ? AND direction = 'uit'").get(t.id).message_id;
  const r = inbox.storeIncoming({ from: 'piet@x.nl', to: 'info@fbbouwenonderhoud.nl', subject: 'Re: Offerte badkamer', text: 'Prima!', inReplyTo: ourId });
  assert.strictEqual(r.threadId, t.id);
});

test('standaardantwoorden en feiten zijn per bedrijf', () => {
  const fbT = db.prepare("SELECT id FROM inbox_threads WHERE merk = 'fbbouw'").get().id;
  inbox.remember({ question: 'Doen jullie ook dakkapellen?', answer: 'Ja.', threadId: fbT });
  inbox.addFeit('Geen werk boven de 10 meter hoogte', { threadId: fbT });
  inbox.remember({ question: 'Houdbaar?', answer: 'Twee weken.' });
  assert.deepStrictEqual(inbox.knowledge('fbbouw').map((k) => k.question), ['Doen jullie ook dakkapellen?']);
  assert.deepStrictEqual(inbox.knowledge().map((k) => k.question), ['Houdbaar?']);
  assert.strictEqual(inbox.feiten('fbbouw').length, 1);
  assert.strictEqual(inbox.feiten().length, 0);
  // Een Ginger Gold-standaardantwoord mag nooit automatisch naar een FB Bouw-klant.
  const k = inbox.knowledge()[0];
  db.prepare('UPDATE inbox_knowledge SET auto_ok = 1 WHERE id = ?').run(k.id);
  require('../server/lib/settings').set('inbox_auto_enabled', true);
  const d = inbox.autoDecision({ kind: 'klant', auto_replies: 0, merk: 'fbbouw' }, { reply: 'Twee weken.', match: 'zelfde', knowledge_id: k.id, needs_frank: false }, 'Houdbaar?');
  assert.strictEqual(d.ok, false);
});

test('Claude krijgt bij FB Bouw de aannemer-instructies en FB Bouw-voorbeelden, geen Ginger Gold', async () => {
  next = { reply: 'Beste Jan,\n\nFrank komt graag kijken.\n\nMet vriendelijke groet,\nFrank', topic: 'offerte', question_summary: 'Offerte keuken', match: 'nieuw', knowledge_id: null, needs_frank: true, reason: 'Prijs', korting_percent: 10, korting_min_eur: 0, korting_keer: null };
  const r = inbox.storeIncoming({ from: 'jan@x.nl', name: 'Jan', to: 'info@fbbouwenonderhoud.nl', subject: 'Keuken', text: 'Wat kost een nieuwe keuken?' });
  await worker.handle(r);
  const req = calls.at(-1);
  assert.match(req.system[0].text, /FB Bouw en Onderhoud/);
  assert.doesNotMatch(req.system[0].text, /gembersap/);
  assert.match(req.messages[0].content, /dakkapellen/);
  assert.doesNotMatch(req.messages[0].content, /Houdbaar\?/);
  // Melding alleen in de aparte FB Bouw-app, niet in de Ginger Gold-admin.
  const p = pushed.filter((x) => x.tag === 'inbox-' + r.threadId);
  assert.deepStrictEqual(p.map((x) => x.endpoint), ['https://push.example/fb']);
  assert.match(p[0].title, /^Nieuwe mail van Jan/);
  const meta = JSON.parse(db.prepare('SELECT draft_meta FROM inbox_threads WHERE id = ?').get(r.threadId).draft_meta);
  assert.strictEqual(meta.korting_id, null, 'nooit een kortingscode bij FB Bouw');
});

test('eigen mailserver neemt ook mail voor fbbouwenonderhoud.nl aan', async () => {
  const smtpIn = require('../server/lib/smtp-in');
  const srv = smtpIn.start(0);
  await new Promise((r) => (srv.server.listening ? r() : srv.server.once('listening', r)));
  const t = require('nodemailer').createTransport({ host: '127.0.0.1', port: srv.server.address().port, secure: false, ignoreTLS: true });
  await t.sendMail({ from: 'Klaas <klaas@x.nl>', to: 'info@fbbouwenonderhoud.nl', subject: 'Schilderwerk', text: 'Kozijnen schilderen?' });
  await new Promise((r) => setTimeout(r, 100));
  assert.strictEqual(db.prepare("SELECT merk FROM inbox_threads WHERE subject = 'Schilderwerk'").get().merk, 'fbbouw');
  await smtpIn.stop();
});

test('contactformulier van fbbouwenonderhoud.nl komt in de inbox als FB Bouw', async () => {
  const app = require('../server/app');
  const server = app.listen(0);
  const port = server.address().port;
  try {
    const post = (body, origin = 'https://fbbouwenonderhoud.nl') => fetch(`http://127.0.0.1:${port}/fbbouw/contact`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded', origin }, body: new URLSearchParams(body) });
    const r = await post({ naam: 'Sanne', email: 'sanne@x.nl', telefoon: '0612345678', bericht: 'Graag een offerte voor stucwerk.' });
    assert.strictEqual(r.status, 303);
    assert.strictEqual(r.headers.get('location'), 'https://fbbouwenonderhoud.nl/bedankt.html');
    const t = db.prepare("SELECT * FROM inbox_threads WHERE email = 'sanne@x.nl'").get();
    assert.strictEqual(t.merk, 'fbbouw'); assert.strictEqual(t.source, 'contactformulier');
    assert.match(db.prepare('SELECT body_text FROM inbox_messages WHERE thread_id = ?').get(t.id).body_text, /Telefoon: 0612345678/);
    // Spam (honingpot) en ander domein: niet opgeslagen.
    await post({ naam: 'Bot', email: 'bot@x.nl', bericht: 'x', website: 'http://spam' });
    await post({ naam: 'Bot', email: 'bot2@x.nl', bericht: 'x' }, 'https://evil.example');
    assert.strictEqual(db.prepare("SELECT COUNT(*) n FROM inbox_threads WHERE email LIKE 'bot%'").get().n, 0);
    // Geen geldig e-mailadres: terug naar het formulier.
    const bad = await post({ naam: 'X', email: 'geen-mail', bericht: 'hoi' });
    assert.match(bad.headers.get('location'), /\?fout=1#contact$/);
  } finally { server.close(); }
});

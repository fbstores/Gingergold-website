// Tests voor de inbox: mails opslaan, gesprekken koppelen, versturen, leren en automatisch antwoorden.
const test = require('node:test');
const assert = require('node:assert');
const os = require('os'); const path = require('path'); const fs = require('fs');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'gg-inbox-'));
process.env.DATABASE_FILE = path.join(tmp, 'test.sqlite');
process.env.INBOX_ATTACH_DIR = path.join(tmp, 'bijlagen');

const db = require('../server/lib/db');
const settings = require('../server/lib/settings');
const inbox = require('../server/lib/inbox');
const ai = require('../server/lib/inbox-ai');
const push = require('../server/lib/push');
const worker = require('../server/lib/inbox-worker');

const sent = [];
inbox.setTransport({ sendMail: async (m) => { sent.push(m); return { messageId: m.messageId }; } });
const pushed = [];
push.setSender(async (target, payload) => { pushed.push(JSON.parse(payload)); });

// Nep-Claude: geeft terug wat de test klaarzet.
let next = null;
const calls = [];
ai.setClient({ beta: { messages: { create: async (req) => { calls.push(req); return { model: 'test', stop_reason: 'end_turn', usage: {}, content: [{ type: 'text', text: JSON.stringify(next) }] }; } } } });

const admin = db.prepare("INSERT INTO admin_users (name, email, password_hash, is_owner) VALUES ('Frank', 'f@test.nl', 'x', 1)").run().lastInsertRowid;
push.subscribe(admin, { endpoint: 'https://push.example/1', keys: { p256dh: 'a', auth: 'b' } });

test('binnenkomende mail maakt een gesprek; antwoord van klant komt in hetzelfde gesprek', async () => {
  const a = inbox.storeIncoming({ from: 'Klant@Voorbeeld.nl', name: 'Anna de Vries', subject: 'Vraag over houdbaarheid', text: 'Hoe lang is een fles houdbaar?', messageId: '<m1@x>' });
  assert.ok(a.isNew); assert.strictEqual(a.kind, 'klant');
  assert.strictEqual(inbox.storeIncoming({ from: 'klant@voorbeeld.nl', subject: 'x', messageId: '<m1@x>' }), null, 'dubbele mail wordt overgeslagen');
  await inbox.reply(a.threadId, 'Hoi Anna,\n\nTwee weken.\n\nMet vriendelijke groet,\nFrank');
  const out = sent.at(-1);
  assert.strictEqual(out.to, 'klant@voorbeeld.nl');
  assert.strictEqual(out.inReplyTo, '<m1@x>');
  assert.match(out.subject, /^Re: Vraag over houdbaarheid/);
  assert.match(out.text, /> Hoe lang is een fles houdbaar\?/);
  const ourId = db.prepare("SELECT message_id FROM inbox_messages WHERE direction = 'uit'").get().message_id;
  const b = inbox.storeIncoming({ from: 'klant@voorbeeld.nl', subject: 'Andere titel', text: 'Dank je!', messageId: '<m2@x>', inReplyTo: ourId });
  assert.strictEqual(b.threadId, a.threadId);
  assert.strictEqual(db.prepare('SELECT status FROM inbox_threads WHERE id = ?').get(a.threadId).status, 'open');
});

test('automatische mails en spam komen niet in Te doen', () => {
  assert.strictEqual(inbox.storeIncoming({ from: 'mailer-daemon@x.nl', subject: 'Undelivered', text: '...' }).kind, 'automatisch');
  assert.strictEqual(inbox.storeIncoming({ from: 'a@b.nl', subject: 'Nieuwsbrief', headers: { 'list-unsubscribe': '<x>' } }).kind, 'automatisch');
  assert.strictEqual(inbox.storeIncoming({ from: 'c@d.nl', subject: 'WIN', headers: { 'x-spam-flag': 'YES' } }).kind, 'spam');
  assert.strictEqual(db.prepare("SELECT COUNT(*) n FROM inbox_threads WHERE kind != 'klant' AND status = 'open'").get().n, 0);
});

test('nieuwe vraag: Claude maakt voorstel, niets automatisch, Frank krijgt een melding', async () => {
  settings.set('inbox_auto_enabled', true);
  next = { reply: 'Hoi Bas,\n\nWe leveren op woensdag.\n\nMet vriendelijke groet,\nFrank', topic: 'levering', question_summary: 'Wanneer wordt er geleverd?', match: 'nieuw', knowledge_id: null, needs_frank: false, reason: 'Uit de FAQ.' };
  const r = inbox.storeIncoming({ from: 'bas@x.nl', name: 'Bas', subject: 'Levering', text: 'Wanneer leveren jullie?' });
  const before = sent.length;
  await worker.handle(r);
  assert.strictEqual(sent.length, before, 'niet automatisch verstuurd');
  const t = db.prepare('SELECT * FROM inbox_threads WHERE id = ?').get(r.threadId);
  assert.strictEqual(t.draft_status, 'klaar'); assert.match(t.draft, /woensdag/);
  assert.strictEqual(pushed.at(-1).url, `/admin/inbox/${r.threadId}`);
  // Het systeemprompt bevat de harde regels.
  const sys = calls.at(-1).system[0].text;
  assert.match(sys, /gembersap/); assert.match(sys, /nooit de woorden "biologisch"/);
});

test('zelfde vraag als goedgekeurd antwoord met vinkje automatisch: gaat vanzelf de deur uit (één keer)', async () => {
  const kid = inbox.remember({ question: 'Hoe lang is een fles houdbaar?', answer: 'Hoi Anna,\n\nEen fles is twee weken houdbaar in de koelkast. De datum staat op de fles.\n\nMet vriendelijke groet,\nFrank van den Bor\nGinger Gold', topic: 'houdbaarheid', autoOk: true });
  next = { reply: 'Hoi Carla,\n\nEen fles is twee weken houdbaar in de koelkast. De datum staat op de fles.\n\nMet vriendelijke groet,\nFrank van den Bor\nGinger Gold', topic: 'houdbaarheid', question_summary: 'Houdbaarheid', match: 'zelfde', knowledge_id: kid, needs_frank: false, reason: 'Standaardantwoord.' };
  const r = inbox.storeIncoming({ from: 'carla@x.nl', name: 'Carla', subject: 'Houdbaar?', text: 'Hoe lang kan ik een fles bewaren?' });
  const before = sent.length;
  await worker.handle(r);
  assert.strictEqual(sent.length, before + 1);
  assert.strictEqual(sent.at(-1).headers['Auto-Submitted'], 'auto-replied');
  assert.strictEqual(db.prepare('SELECT status FROM inbox_threads WHERE id = ?').get(r.threadId).status, 'beantwoord');
  assert.strictEqual(db.prepare('SELECT times_used FROM inbox_knowledge WHERE id = ?').get(kid).times_used, 1);
  // Klant mailt terug in hetzelfde gesprek: geen tweede automatisch antwoord.
  const ourId = db.prepare("SELECT message_id FROM inbox_messages WHERE thread_id = ? AND direction = 'uit'").get(r.threadId).message_id;
  const r2 = inbox.storeIncoming({ from: 'carla@x.nl', subject: 'Re: Houdbaar?', text: 'En hoe lang na openen?', inReplyTo: ourId });
  await worker.handle(r2);
  assert.strictEqual(sent.length, before + 1);
});

test('nooit automatisch bij klacht, als het voorstel afwijkt, of als de schakelaar uit staat', () => {
  const k = inbox.knowledge().find((x) => x.auto_ok);
  const t = { kind: 'klant', auto_replies: 0 };
  const meta = { reply: k.answer.replace('Anna', 'Dirk'), match: 'zelfde', knowledge_id: k.id, needs_frank: false };
  assert.ok(inbox.autoDecision(t, meta, 'Hoe lang houdbaar?').ok);
  assert.ok(!inbox.autoDecision(t, meta, 'Mijn fles was kapot, ik wil mijn geld terug').ok);
  assert.ok(!inbox.autoDecision(t, { ...meta, reply: 'Hoi Dirk,\n\nJe krijgt 50% korting op alles als je nu bestelt bij ons!\n\nGroet' }, 'Hoe lang houdbaar?').ok);
  assert.ok(!inbox.autoDecision(t, { ...meta, needs_frank: true }, 'x').ok);
  settings.set('inbox_auto_enabled', false);
  assert.ok(!inbox.autoDecision(t, meta, 'Hoe lang houdbaar?').ok);
});

test('contactformulier komt in de inbox', () => {
  const r = inbox.fromContactForm({ name: 'Eva', email: 'eva@x.nl', message: 'Verkopen jullie ook aan cafés?' });
  const t = db.prepare('SELECT * FROM inbox_threads WHERE id = ?').get(r.threadId);
  assert.strictEqual(t.source, 'contactformulier'); assert.strictEqual(t.status, 'open');
});

test('bijlagen worden bewaard', () => {
  const r = inbox.storeIncoming({ from: 'f@x.nl', subject: 'Foto', text: 'zie foto', attachments: [{ filename: 'fles.jpg', content: Buffer.from('jpg'), contentType: 'image/jpeg' }] });
  const a = JSON.parse(db.prepare('SELECT attachments FROM inbox_messages WHERE id = ?').get(r.messageId).attachments)[0];
  assert.ok(fs.existsSync(inbox.attachmentPath(r.messageId, a.file)));
});

test('eigen mailserver: neemt mail voor gingergold.nl aan, weigert doorsturen naar anderen', async () => {
  const smtpIn = require('../server/lib/smtp-in');
  const srv = smtpIn.start(0);
  await new Promise((r) => (srv.server.listening ? r() : srv.server.once('listening', r)));
  const port = srv.server.address().port;
  const nodemailer = require('nodemailer');
  const t = nodemailer.createTransport({ host: '127.0.0.1', port, secure: false, ignoreTLS: true });
  await t.sendMail({ from: 'Trustpilot <noreply@trustpilot.com>', to: 'info@gingergold.nl', subject: 'Bevestig je domein', text: 'Code 123456' });
  await new Promise((r) => setTimeout(r, 100));
  const th = db.prepare("SELECT * FROM inbox_threads WHERE subject = 'Bevestig je domein'").get();
  assert.ok(th, 'mail staat in de inbox');
  assert.strictEqual(th.kind, 'automatisch'); // noreply-afzender: onder Overig, maar wel zichtbaar
  await assert.rejects(t.sendMail({ from: 'x@spam.com', to: 'iemand@gmail.com', subject: 'relay', text: 'x' }), /Relay|550/);
  await t.sendMail({ from: 'nep@gingergold.nl', to: 'info@gingergold.nl', subject: 'nep', text: 'x' });
  await new Promise((r) => setTimeout(r, 100));
  assert.strictEqual(db.prepare("SELECT kind FROM inbox_threads WHERE subject = 'nep'").get().kind, 'spam');
  await smtpIn.stop();
});

test('voorbeeldmails: 20 stuks, 5 beantwoord, antwoorden gaan nooit echt de deur uit, en weer weg te halen', async () => {
  const vb = require('../server/lib/inbox-voorbeeld');
  assert.strictEqual(vb.run(), 20);
  assert.strictEqual(vb.aantal(), 20);
  assert.strictEqual(vb.run(), 0, 'eerste ronde maar één keer');
  assert.strictEqual(vb.aantal(), 30, 'tweede ronde: 10 nieuwe erbij');
  vb.run(); assert.strictEqual(vb.aantal(), 30);
  assert.strictEqual(db.prepare("SELECT COUNT(*) n FROM inbox_threads WHERE source = 'voorbeeld' AND status = 'beantwoord'").get().n, 5);
  assert.strictEqual(db.prepare("SELECT COUNT(*) n FROM inbox_threads WHERE source = 'voorbeeld' AND email NOT LIKE '%@example.com'").get().n, 0);
  const t = db.prepare("SELECT id FROM inbox_threads WHERE source = 'voorbeeld' AND status = 'open' LIMIT 1").get();
  const before = sent.length;
  await inbox.reply(t.id, 'Hoi,\n\nTest.');
  assert.strictEqual(sent.length, before, 'niets echt verstuurd');
  assert.strictEqual(db.prepare('SELECT status FROM inbox_threads WHERE id = ?').get(t.id).status, 'beantwoord');
  assert.strictEqual(vb.verwijder(), 30);
  assert.strictEqual(db.prepare("SELECT COUNT(*) n FROM inbox_messages m WHERE NOT EXISTS (SELECT 1 FROM inbox_threads t WHERE t.id = m.thread_id)").get().n, 0);
});

test('voorstellen worden alvast klaargezet voor open mails zonder voorstel; voorbeeldmail ziet eruit als echte klant', async () => {
  next = { reply: 'Hoi Anna,\n\nTwee weken in de koelkast.', topic: 'houdbaarheid', question_summary: 'houdbaar?', match: 'nieuw', knowledge_id: null, needs_frank: false, reason: '' };
  const a = inbox.storeIncoming({ from: 'vb@example.com', name: 'Anna', subject: 'Houdbaar?', text: 'Hoe lang?', messageId: '<pf1@x>' });
  db.prepare("UPDATE inbox_threads SET source = 'voorbeeld' WHERE id = ?").run(a.threadId);
  const n0 = calls.length;
  const n = await worker.prefill(50);
  assert.ok(n >= 1);
  assert.strictEqual(db.prepare('SELECT draft_status FROM inbox_threads WHERE id = ?').get(a.threadId).draft_status, 'klaar');
  const prompt = calls.slice(n0).map((c) => c.messages[0].content).find((c) => c.includes('Hoe lang?'));
  assert.ok(prompt && !/example\.com|voorbeeld/.test(prompt), 'geen hint dat het een voorbeeld is');
  assert.strictEqual(await worker.prefill(50), 0, 'niet nog een keer');
});

test('Zeg het tegen Claude: wordt onthouden en altijd meegegeven', async () => {
  const id = inbox.addFeit('Cadeauverpakking doen we niet.', { by: 'Frank' });
  assert.ok(id);
  assert.ok(inbox.feiten().some((f) => f.text.includes('Cadeauverpakking')));
  next = { reply: 'Hoi,\n\nCadeauverpakking doen we helaas niet.', topic: 'cadeau', question_summary: 'cadeau?', match: 'nieuw', knowledge_id: null, needs_frank: false, reason: '' };
  const a = inbox.storeIncoming({ from: 'cadeau@voorbeeld.nl', subject: 'Cadeau', text: 'Kunnen jullie inpakken?', messageId: '<cad1@x>' });
  const n0 = calls.length;
  await ai.draft(a.threadId, { instruction: 'nee, doen we niet' });
  const prompt = calls[n0].messages[0].content;
  assert.match(prompt, /Cadeauverpakking doen we niet/);
  assert.match(prompt, /nee, doen we niet/);
});

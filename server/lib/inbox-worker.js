// Haalt elke minuut nieuwe mail op uit de mailbox info@gingergold.nl (IMAP bij TransIP),
// zet die in de admin-inbox en verplaatst hem in de mailbox naar de map "Verwerkt".
// Daarna: Claude maakt een voorstel, stuurt eventueel automatisch, en Frank krijgt een melding.
const inbox = require('./inbox');
const ai = require('./inbox-ai');
const push = require('./push');
const db = require('./db');

const DONE_FOLDER = 'Verwerkt in admin';
let busy = false;
let lastError = null, lastRun = null;

async function fetchMail() {
  const c = inbox.config();
  if (!c.password) return 0;
  const { ImapFlow } = require('imapflow');
  const { simpleParser } = require('mailparser');
  const client = new ImapFlow({ host: c.imapHost, port: 993, secure: true, auth: { user: c.address, pass: c.password }, logger: false });
  const stored = [];
  await client.connect();
  try {
    try { await client.mailboxCreate(DONE_FOLDER); } catch (e) { /* bestaat al */ }
    const lock = await client.getMailboxLock('INBOX');
    try {
      const done = [];
      if (client.mailbox && client.mailbox.exists) for await (const msg of client.fetch('1:*', { uid: true, source: true }, { uid: false })) {
        try {
          const p = await simpleParser(msg.source);
          const from = p.from && p.from.value && p.from.value[0];
          const replyTo = p.replyTo && p.replyTo.value && p.replyTo.value[0];
          const who = replyTo && replyTo.address ? replyTo : from; // bijv. formulieren met Reply-To
          const headers = {};
          for (const [k, v] of p.headers) headers[k] = typeof v === 'string' ? v : (v && v.text) || JSON.stringify(v);
          const r = inbox.storeIncoming({
            from: who && who.address, name: (who && who.name) || (from && from.name) || null,
            subject: p.subject, text: p.text || '', messageId: p.messageId || null, inReplyTo: p.inReplyTo || null,
            references: Array.isArray(p.references) ? p.references : p.references ? [p.references] : [],
            date: p.date ? p.date.toISOString().replace('T', ' ').slice(0, 19) : null, headers,
            attachments: (p.attachments || []).filter((a) => a.contentDisposition !== 'inline' || !a.cid).map((a) => ({ filename: a.filename, content: a.content, contentType: a.contentType, size: a.size })),
          });
          if (r) stored.push(r);
          done.push(msg.uid);
        } catch (e) { console.error('Inbox: mail kon niet worden gelezen', e.message); }
      }
      if (done.length) await client.messageMove(done, DONE_FOLDER, { uid: true });
    } finally { lock.release(); }
  } finally { await client.logout().catch(() => {}); }
  for (const r of stored) await handle(r).catch((e) => console.error('Inbox: verwerken mislukt', e));
  return stored.length;
}

// Na binnenkomst: voorstel maken, eventueel automatisch antwoorden, anders Frank een melding sturen.
async function handle({ threadId, kind }) {
  if (kind !== 'klant') return;
  let meta = null;
  if (ai.ready()) meta = await ai.draft(threadId);
  const t = db.prepare('SELECT * FROM inbox_threads WHERE id = ?').get(threadId);
  const last = db.prepare("SELECT body_text FROM inbox_messages WHERE thread_id = ? AND direction = 'in' ORDER BY id DESC LIMIT 1").get(threadId);
  const d = inbox.autoDecision(t, meta, last && last.body_text);
  if (d.ok) {
    try {
      await inbox.reply(threadId, meta.reply, { auto: true, knowledgeId: d.knowledge.id });
      return;
    } catch (e) { console.error('Inbox: automatisch antwoord mislukt', e.message); }
  }
  const wa = require('./whatsapp');
  const who = t.name || (wa.isWa(t) ? wa.nicePhone(t.email) : t.email);
  await push.notify({
    title: `${t.merk === 'fbbouw' ? 'FB Bouw: ' : ''}${t.source === 'whatsapp' ? 'WhatsApp' : 'Nieuwe mail'} van ${who}`,
    body: `${t.source === 'whatsapp' ? ((last && last.body_text) || '').slice(0, 80) : t.subject}${meta ? (meta.needs_frank ? ' · Kijk even mee: ' + meta.reason : ' · Antwoord staat klaar') : ''}`.slice(0, 180),
    url: `/admin/inbox/${threadId}`, tag: 'inbox-' + threadId,
  });
}

// Zet voor open klantmails zonder voorstel alvast een voorstel klaar, zodat Frank niet hoeft te wachten
// als hij een mail opent (Frank 9 dec). Maximaal 10 per minuut, nieuwste eerst.
async function prefill(max = 10) {
  if (!ai.ready()) return 0;
  const rows = db.prepare("SELECT id FROM inbox_threads WHERE kind = 'klant' AND status = 'open' AND draft_status = 'geen' ORDER BY last_at DESC LIMIT ?").all(max);
  await Promise.all(rows.map((r) => ai.draft(r.id)));
  return rows.length;
}

async function run() {
  if (busy) return; busy = true;
  try { await fetchMail(); lastError = null; } catch (e) { lastError = String(e.message || e); console.error('Inbox ophalen mislukt:', lastError); }
  try { await prefill(); } catch (e) { console.error('Inbox: voorstellen klaarzetten mislukt', e.message); }
  lastRun = new Date().toISOString();
  busy = false;
}
function start() {
  // Na een herstart kan een voorstel op 'bezig' blijven hangen: opnieuw laten maken.
  try { db.prepare("UPDATE inbox_threads SET draft_status = 'geen' WHERE draft_status = 'bezig'").run(); } catch (e) { console.error(e); } setTimeout(run, 3000); setInterval(run, 60000).unref(); }
const status = () => ({ lastRun, lastError });

module.exports = { start, run, handle, status, fetchMail, prefill };

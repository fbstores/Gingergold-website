// Inbox: klantmails naar info@gingergold.nl komen hier binnen (niet in een gewone mailbox).
// Frank leest en beantwoordt ze in de admin. Claude stelt antwoorden voor (inbox-ai.js) en
// leert van goedgekeurde antwoorden (tabel inbox_knowledge).
const fs = require('fs');
const path = require('path');
const db = require('./db');
const settings = require('./settings');
const merken = require('./merken');

db.exec(`
CREATE TABLE IF NOT EXISTS inbox_threads (
  id INTEGER PRIMARY KEY, email TEXT NOT NULL COLLATE NOCASE, name TEXT, subject TEXT,
  source TEXT NOT NULL DEFAULT 'mail',      -- mail, contactformulier of whatsapp
  kind TEXT NOT NULL DEFAULT 'klant',       -- klant, automatisch (bounce/nieuwsbrief), spam
  status TEXT NOT NULL DEFAULT 'open',      -- open (wacht op Frank), beantwoord, gearchiveerd
  unread INTEGER NOT NULL DEFAULT 1, customer_id INTEGER,
  draft TEXT, draft_meta TEXT, draft_status TEXT DEFAULT 'geen', -- geen, bezig, klaar, mislukt
  auto_replies INTEGER NOT NULL DEFAULT 0,
  last_in_at TEXT, last_at TEXT DEFAULT CURRENT_TIMESTAMP, created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS inbox_threads_status ON inbox_threads(status, last_at);
CREATE INDEX IF NOT EXISTS inbox_threads_email ON inbox_threads(email);
CREATE TABLE IF NOT EXISTS inbox_messages (
  id INTEGER PRIMARY KEY, thread_id INTEGER NOT NULL REFERENCES inbox_threads(id) ON DELETE CASCADE,
  direction TEXT NOT NULL,                  -- in of uit
  from_email TEXT, from_name TEXT, to_email TEXT, subject TEXT, body_text TEXT,
  message_id TEXT, in_reply_to TEXT, refs TEXT, attachments TEXT,
  status TEXT DEFAULT 'ontvangen',          -- ontvangen, verstuurd, mislukt
  error TEXT, auto INTEGER DEFAULT 0, admin_user_id INTEGER, knowledge_id INTEGER,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP, sent_at TEXT
);
CREATE INDEX IF NOT EXISTS inbox_messages_thread ON inbox_messages(thread_id);
CREATE UNIQUE INDEX IF NOT EXISTS inbox_messages_mid ON inbox_messages(message_id) WHERE message_id IS NOT NULL AND direction = 'in';
CREATE TABLE IF NOT EXISTS inbox_knowledge (       -- goedgekeurde antwoorden waar Claude van leert
  id INTEGER PRIMARY KEY, question TEXT NOT NULL, answer TEXT NOT NULL, topic TEXT,
  auto_ok INTEGER NOT NULL DEFAULT 0,       -- Frank: dit antwoord mag automatisch verstuurd worden
  active INTEGER NOT NULL DEFAULT 1, times_used INTEGER NOT NULL DEFAULT 0, last_used_at TEXT,
  source_thread_id INTEGER, created_by TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP, updated_at TEXT
);
CREATE TABLE IF NOT EXISTS inbox_feiten (          -- wat Frank Claude vertelt (bijv. "geen cadeauverpakking"); Claude gebruikt het altijd
  id INTEGER PRIMARY KEY, text TEXT NOT NULL, source_thread_id INTEGER, created_by TEXT,
  active INTEGER NOT NULL DEFAULT 1, created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS push_subscriptions (
  id INTEGER PRIMARY KEY, admin_user_id INTEGER NOT NULL, endpoint TEXT UNIQUE NOT NULL, keys TEXT NOT NULL,
  device TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP, last_ok_at TEXT
);
`);

// Merk per gesprek, standaardantwoord en feit (Ginger Gold of FB Bouw; zie merken.js). Bestaande rijen zijn Ginger Gold.
for (const tabel of ['inbox_threads', 'inbox_knowledge', 'inbox_feiten', 'push_subscriptions']) {
  if (!db.prepare(`PRAGMA table_info(${tabel})`).all().some((c) => c.name === 'merk')) db.exec(`ALTER TABLE ${tabel} ADD COLUMN merk TEXT NOT NULL DEFAULT 'gingergold'`);
}

const ATTACH_DIR = process.env.INBOX_ATTACH_DIR || path.join(path.dirname(db.name), 'inbox-bijlagen');
const now = () => new Date().toISOString().replace('T', ' ').slice(0, 19);

// Instellingen: een waarde uit .env gaat voor; anders wat Frank in de admin invulde.
function secret(envName, settingKey) { return process.env[envName] || settings.get(settingKey) || ''; }
function config() {
  const address = secret('INBOX_EMAIL', 'inbox_email') || 'info@gingergold.nl';
  return {
    address,
    password: secret('INBOX_PASSWORD', 'inbox_password'), // alleen bij een TransIP-mailbox (IMAP); standaard niet nodig
    imapHost: process.env.INBOX_IMAP_HOST || 'imap.transip.email',
    // Versturen via de gratis Mailservice van de TransIP-VPS (Frank 9 dec), anders via de mailbox.
    relayUser: secret('MAILSERVICE_USER', 'mailservice_user'),
    relayPassword: secret('MAILSERVICE_PASSWORD', 'mailservice_password'),
    relayHost: process.env.MAILSERVICE_HOST || 'vps.transip.email',
    smtpHost: process.env.INBOX_SMTP_HOST || 'smtp.transip.email',
    anthropicKey: secret('ANTHROPIC_API_KEY', 'anthropic_api_key'),
  };
}
const sendReady = () => { const c = config(); return Boolean((c.relayUser && c.relayPassword) || c.password); };

const normSubject = (s) => String(s || '').replace(/^\s*((re|aw|antw|fw|fwd|wg|doorst)\s*(\[\d+\])?\s*:\s*)+/i, '').trim().toLowerCase();

// Automatische mails (bounces, nieuwsbrieven, afwezigheidsmeldingen) en spam herkennen.
function classify({ from, headers = {} }) {
  const h = (k) => String(headers[k] || '').toLowerCase();
  if (h('x-spam-flag') === 'yes' || /^yes/.test(h('x-spam-status'))) return 'spam';
  if (/^(mailer-daemon|postmaster|no-?reply|do-?not-?reply|bounce)/i.test(from || '')) return 'automatisch';
  if (h('auto-submitted') && h('auto-submitted') !== 'no') return 'automatisch';
  if (/bulk|list|junk/.test(h('precedence')) || h('list-unsubscribe') || h('list-id')) return 'automatisch';
  return 'klant';
}

// Sla een binnengekomen mail op. Geeft { threadId, messageId, isNew } terug (of null als hij er al was).
function storeIncoming(mail) {
  const from = String(mail.from || '').trim().toLowerCase();
  if (!from) return null;
  if (mail.messageId && db.prepare("SELECT 1 FROM inbox_messages WHERE message_id = ? AND direction = 'in'").get(mail.messageId)) return null;
  const merk = merken.geldig(mail.merk) ? mail.merk : merken.vanAdres(mail.to);
  const refs = [mail.inReplyTo, ...(mail.references || [])].filter(Boolean);
  let thread = null;
  if (refs.length) {
    const m = db.prepare(`SELECT thread_id FROM inbox_messages WHERE message_id IN (${refs.map(() => '?').join(',')}) ORDER BY id DESC LIMIT 1`).get(...refs);
    if (m) thread = db.prepare('SELECT * FROM inbox_threads WHERE id = ?').get(m.thread_id);
  }
  if (!thread) {
    // Zelfde afzender + zelfde onderwerp in de afgelopen 30 dagen: hoort bij hetzelfde gesprek.
    const ns = normSubject(mail.subject);
    thread = db.prepare("SELECT * FROM inbox_threads WHERE email = ? AND merk = ? AND last_at > datetime('now','-30 days') ORDER BY last_at DESC").all(from, merk)
      .find((t) => normSubject(t.subject) === ns && ns) || null;
  }
  const kind = mail.kind || classify({ from, headers: mail.headers });
  const customer = merk === 'gingergold' ? db.prepare('SELECT id FROM customers WHERE email = ?').get(from) : null;
  const at = mail.date || now();
  const isNew = !thread;
  if (!thread) {
    const r = db.prepare(`INSERT INTO inbox_threads (email, name, subject, source, kind, status, customer_id, last_in_at, last_at, merk) VALUES (?,?,?,?,?,?,?,?,?,?)`)
      .run(from, mail.name || null, String(mail.subject || '(geen onderwerp)').slice(0, 300), mail.source || 'mail', kind, kind === 'klant' ? 'open' : 'gearchiveerd', customer ? customer.id : null, at, at, merk);
    thread = { id: Number(r.lastInsertRowid) };
  } else {
    db.prepare(`UPDATE inbox_threads SET status = CASE WHEN kind = 'klant' THEN 'open' ELSE status END, unread = 1, last_in_at = ?, last_at = ?,
      draft = NULL, draft_meta = NULL, draft_status = 'geen', name = COALESCE(name, ?) WHERE id = ?`).run(at, at, mail.name || null, thread.id);
  }
  const r = db.prepare(`INSERT INTO inbox_messages (thread_id, direction, from_email, from_name, to_email, subject, body_text, message_id, in_reply_to, refs, attachments, created_at)
    VALUES (?, 'in', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(thread.id, from, mail.name || null, mail.to || merken.get(merk).adres(), mail.subject || '',
    String(mail.text || '').slice(0, 100000), mail.messageId || null, mail.inReplyTo || null, (mail.references || []).join(' ') || null, null, at);
  const messageId = Number(r.lastInsertRowid);
  if (mail.attachments && mail.attachments.length) {
    const saved = saveAttachments(messageId, mail.attachments);
    db.prepare('UPDATE inbox_messages SET attachments = ? WHERE id = ?').run(JSON.stringify(saved), messageId);
  }
  return { threadId: thread.id, messageId, isNew, merk, kind: isNew ? kind : db.prepare('SELECT kind FROM inbox_threads WHERE id = ?').get(thread.id).kind };
}

function saveAttachments(messageId, list) {
  const out = [];
  const dir = path.join(ATTACH_DIR, String(messageId));
  list.slice(0, 10).forEach((a, i) => {
    if (!a.content || a.content.length > 15 * 1024 * 1024) { out.push({ name: a.filename || 'bijlage', size: a.size || 0, skipped: true }); return; }
    fs.mkdirSync(dir, { recursive: true });
    const safe = `${i}-${String(a.filename || 'bijlage').replace(/[^\w.\- ]+/g, '_').slice(0, 80)}`;
    fs.writeFileSync(path.join(dir, safe), a.content);
    out.push({ name: a.filename || 'bijlage', file: safe, size: a.content.length, type: a.contentType || 'application/octet-stream' });
  });
  return out;
}
const attachmentPath = (messageId, file) => path.join(ATTACH_DIR, String(Number(messageId)), path.basename(file));

// Contactformulier op de website komt ook in de inbox terecht.
function fromContactForm({ name, email, message, merk = 'gingergold' }) {
  return storeIncoming({ from: email, name, subject: 'Bericht via het contactformulier', text: message, source: 'contactformulier', kind: 'klant', merk });
}

// ---- Versturen (via de TransIP-mailbox, SMTP) ----
let transportOverride = null;
function transport() {
  if (transportOverride) return transportOverride;
  const c = config();
  const nodemailer = require('nodemailer');
  if (c.relayUser && c.relayPassword) return nodemailer.createTransport({ host: c.relayHost, port: 587, secure: false, requireTLS: true, auth: { user: c.relayUser, pass: c.relayPassword } });
  if (c.password) return nodemailer.createTransport({ host: c.smtpHost, port: 465, secure: true, auth: { user: c.address, pass: c.password } });
  return null;
}
function setTransport(t) { transportOverride = t; }

function quote(msg) {
  if (!msg) return '';
  const when = new Date(msg.created_at.replace(' ', 'T') + (msg.created_at.includes('Z') ? '' : 'Z')).toLocaleString('nl-NL', { timeZone: 'Europe/Amsterdam', day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  return `\n\nOp ${when} schreef ${msg.from_name || msg.from_email}:\n` + String(msg.body_text || '').split('\n').map((l) => '> ' + l).join('\n');
}

// Verstuur een antwoord in een gesprek. Geeft het id van het opgeslagen bericht terug.
async function reply(threadId, text, { adminUserId = null, auto = false, knowledgeId = null } = {}) {
  const t = db.prepare('SELECT * FROM inbox_threads WHERE id = ?').get(threadId);
  if (!t) throw new Error('Gesprek niet gevonden');
  const body = String(text || '').trim();
  if (!body) throw new Error('Leeg antwoord');
  const last = db.prepare("SELECT * FROM inbox_messages WHERE thread_id = ? AND direction = 'in' ORDER BY id DESC LIMIT 1").get(threadId);
  const allRefs = db.prepare('SELECT message_id FROM inbox_messages WHERE thread_id = ? AND message_id IS NOT NULL ORDER BY id').all(threadId).map((m) => m.message_id);
  const mk = merken.get(t.merk);
  const afzender = mk.adres();
  const subject = /^re:/i.test(t.subject) ? t.subject : 'Re: ' + t.subject.replace(/^Bericht via het contactformulier$/, mk.contactOnderwerp);
  const domain = afzender.split('@')[1] || mk.domein;
  const messageId = `<${Date.now().toString(36)}.${Math.random().toString(36).slice(2, 10)}@${domain}>`;
  const ins = db.prepare(`INSERT INTO inbox_messages (thread_id, direction, from_email, from_name, to_email, subject, body_text, message_id, in_reply_to, refs, status, auto, admin_user_id, knowledge_id)
    VALUES (?, 'uit', ?, ?, ?, ?, ?, ?, ?, ?, 'bezig', ?, ?, ?)`).run(threadId, afzender, mk.naam, t.email, subject, body, messageId, last ? last.message_id : null, allRefs.join(' ') || null, auto ? 1 : 0, adminUserId, knowledgeId);
  const id = Number(ins.lastInsertRowid);
  // Voorbeeldmails (om de inbox te bekijken) gaan nooit echt de deur uit.
  const voorbeeld = t.source === 'voorbeeld' || /@example\.(com|org|net)$/i.test(t.email);
  const wa = require('./whatsapp');
  const viaWa = !voorbeeld && t.merk !== 'fbbouw' && wa.isWa(t);
  const tr = voorbeeld ? { sendMail: async () => ({}) } : viaWa ? null : transport();
  try {
    if (viaWa) {
      // WhatsApp: alleen binnen 24 uur na het laatste bericht van de klant (regel van Meta).
      if (!wa.windowOpen(t)) throw new Error('Het laatste bericht van deze klant is meer dan 24 uur oud. WhatsApp staat dan geen gewoon antwoord meer toe. Bel of mail de klant, of wacht tot die opnieuw appt.');
      const waId = await wa.send(wa.phoneOf(t), body);
      db.prepare('UPDATE inbox_messages SET message_id = ?, subject = NULL WHERE id = ?').run(waId || messageId, id);
    } else {
    if (!tr) throw new Error('Versturen is nog niet gekoppeld (Mailservice-gegevens ontbreken).');
    await tr.sendMail({
      from: { name: mk.naam, address: afzender }, to: t.email, subject, text: body + (t.source === 'mail' ? quote(last) : ''),
      messageId, inReplyTo: last && last.message_id ? last.message_id : undefined, references: allRefs.length ? allRefs : undefined,
      headers: auto ? { 'Auto-Submitted': 'auto-replied' } : undefined,
    });
    }
    db.prepare("UPDATE inbox_messages SET status = 'verstuurd', sent_at = CURRENT_TIMESTAMP WHERE id = ?").run(id);
    db.prepare(`UPDATE inbox_threads SET status = 'beantwoord', unread = 0, draft = NULL, draft_meta = NULL, draft_status = 'geen', last_at = CURRENT_TIMESTAMP,
      auto_replies = CASE WHEN ? THEN auto_replies + 1 ELSE 0 END WHERE id = ?`).run(auto ? 1 : 0, threadId);
    if (knowledgeId) db.prepare('UPDATE inbox_knowledge SET times_used = times_used + 1, last_used_at = CURRENT_TIMESTAMP WHERE id = ?').run(knowledgeId);
  } catch (e) {
    db.prepare("UPDATE inbox_messages SET status = 'mislukt', error = ? WHERE id = ?").run(String(e.message).slice(0, 500), id);
    throw e;
  }
  return id;
}

// ---- Leren: goedgekeurde antwoorden ----
// merk: van het gesprek als dat er is, anders wat is meegegeven (standaard Ginger Gold).
const merkVan = (threadId, merk) => {
  const t = threadId ? db.prepare('SELECT merk FROM inbox_threads WHERE id = ?').get(threadId) : null;
  return t ? t.merk : merken.geldig(merk) ? merk : 'gingergold';
};
function remember({ question, answer, topic, threadId = null, by = null, autoOk = false, merk = null }) {
  const r = db.prepare('INSERT INTO inbox_knowledge (question, answer, topic, auto_ok, source_thread_id, created_by, merk) VALUES (?,?,?,?,?,?,?)')
    .run(String(question).slice(0, 2000), String(answer).slice(0, 8000), topic ? String(topic).slice(0, 80) : null, autoOk ? 1 : 0, threadId, by, merkVan(threadId, merk));
  return Number(r.lastInsertRowid);
}
function addFeit(text, { threadId = null, by = null, merk = null } = {}) {
  const t = String(text || '').trim().slice(0, 1000);
  if (!t) return null;
  return Number(db.prepare('INSERT INTO inbox_feiten (text, source_thread_id, created_by, merk) VALUES (?,?,?,?)').run(t, threadId, by, merkVan(threadId, merk)).lastInsertRowid);
}
const feiten = (merk = 'gingergold') => db.prepare('SELECT * FROM inbox_feiten WHERE active = 1 AND merk = ? ORDER BY id').all(merk);
const knowledge = (merk = 'gingergold') => db.prepare('SELECT * FROM inbox_knowledge WHERE active = 1 AND merk = ? ORDER BY id').all(merk);

// Kern van een antwoord (zonder aanhef en groet), om te controleren dat een automatisch antwoord
// echt het goedgekeurde antwoord is en niet iets nieuws.
function core(text) {
  const lines = String(text || '').split('\n').map((l) => l.trim()).filter(Boolean);
  if (lines.length > 2 && /^(hoi|hallo|hi|beste|dag|goedemorgen|goedemiddag|goedenavond)\b/i.test(lines[0])) lines.shift();
  const g = lines.findIndex((l) => /^(met vriendelijke groet|groet|groetjes|hartelijke groet|vriendelijke groet)/i.test(l));
  if (g > 0) lines.splice(g);
  return lines.join(' ');
}
function similarity(a, b) {
  const words = (s) => new Set(core(s).toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter((w) => w.length > 2));
  const A = words(a), B = words(b);
  if (!A.size || !B.size) return 0;
  let both = 0; for (const w of A) if (B.has(w)) both++;
  return both / (A.size + B.size - both);
}

// Mag dit voorstel automatisch de deur uit? Alleen als alle seinen op groen staan.
const SENSITIVE = /klacht|terugbetal|geld terug|refund|kapot|gebroken|lek|beschadigd|ziek|allergi|zwanger|medicij|advocaat|aansprakelijk|chargeback|politie|opzeg|annuleer/i;
function autoDecision(thread, meta, lastIncoming) {
  const no = (why) => ({ ok: false, why });
  if (!settings.get(require('./merken').get(thread.merk || 'gingergold').autoSetting)) return no('Automatisch beantwoorden staat uit');
  if (!meta || !meta.reply) return no('Geen voorstel');
  if (thread.kind !== 'klant') return no('Geen klantmail');
  if (thread.auto_replies >= 1) return no('Er ging in dit gesprek al een automatisch antwoord uit');
  if (meta.match !== 'zelfde' || !meta.knowledge_id) return no('Nieuwe of andere vraag');
  if (meta.needs_frank) return no('Claude wil dat jij meekijkt');
  if (SENSITIVE.test(lastIncoming || '')) return no('Gevoelig onderwerp');
  const k = db.prepare('SELECT * FROM inbox_knowledge WHERE id = ? AND active = 1').get(meta.knowledge_id);
  if (k && k.merk !== (thread.merk || 'gingergold')) return no('Standaardantwoord hoort bij een ander bedrijf');
  if (!k || !k.auto_ok) return no('Dit standaardantwoord mag (nog) niet automatisch');
  const sim = similarity(meta.reply, k.answer);
  if (sim < 0.6) return no('Voorstel wijkt te veel af van het standaardantwoord');
  return { ok: true, knowledge: k, sim };
}

function counts(merk = null) {
  return db.prepare(`SELECT
    SUM(CASE WHEN status = 'open' AND kind = 'klant' THEN 1 ELSE 0 END) open,
    SUM(CASE WHEN status = 'open' AND kind = 'klant' AND unread = 1 THEN 1 ELSE 0 END) unread,
    SUM(CASE WHEN status = 'beantwoord' AND kind = 'klant' THEN 1 ELSE 0 END) beantwoord
    FROM inbox_threads${merk ? ' WHERE merk = ?' : ''}`).get(...(merk ? [merk] : []));
}

// Privacyverklaring: gesprekken 2 jaar na het laatste bericht verwijderen, met bijlagen.
function cleanupOld() {
  const ids = db.prepare("SELECT id FROM inbox_threads WHERE COALESCE(last_at, created_at) < datetime('now', '-2 years')").all().map((r) => r.id);
  for (const id of ids) {
    for (const m of db.prepare('SELECT id FROM inbox_messages WHERE thread_id = ?').all(id)) fs.rmSync(path.join(ATTACH_DIR, String(m.id)), { recursive: true, force: true });
    db.prepare('DELETE FROM inbox_messages WHERE thread_id = ?').run(id);
    db.prepare('DELETE FROM inbox_threads WHERE id = ?').run(id);
  }
  return ids.length;
}

module.exports = { cleanupOld, addFeit, feiten, config, sendReady, storeIncoming, fromContactForm, reply, remember, knowledge, autoDecision, similarity, core, classify, counts, setTransport, transport, attachmentPath, normSubject, ATTACH_DIR };

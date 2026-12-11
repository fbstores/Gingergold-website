// #GingerGoldChallenge: inzendingen opslaan (filmpje of link), winnaars per maand, opruimen.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const Busboy = require('busboy');
const db = require('./db');
const T = require('./time');
const settings = require('./settings');
const mail = require('./mail');
const { html } = require('./html');

// Filmpjes staan naast de database (niet in de publieke map), tenzij CHALLENGE_DIR is ingesteld.
const dbFile = process.env.DATABASE_FILE || path.join(__dirname, '..', '..', 'data', 'gingergold.sqlite');
const DIR = process.env.CHALLENGE_DIR || path.join(path.dirname(dbFile), 'challenge');

const TYPES = { '.mp4': 'video/mp4', '.m4v': 'video/mp4', '.mov': 'video/quicktime', '.webm': 'video/webm', '.3gp': 'video/3gpp' };
const STATUS_NL = { nieuw: 'nieuw', winnaar: 'winnaar', afgewezen: 'afgewezen' };

const month = () => T.today().slice(0, 7);
const monthName = (m) => `${T.MONTHS[Number(m.slice(5, 7)) - 1]} ${m.slice(0, 4)}`;
const filePath = (e) => (e && e.file ? path.join(DIR, path.basename(e.file)) : null);
const get = (id) => db.prepare('SELECT * FROM challenge_entries WHERE id = ?').get(id);
const winnersIn = (m) => db.prepare("SELECT COUNT(*) n FROM challenge_entries WHERE month = ? AND status = 'winnaar'").get(m).n;
const storedBytes = () => db.prepare('SELECT COALESCE(SUM(file_size),0) n FROM challenge_entries WHERE file IS NOT NULL').get().n;

function cleanLink(v) {
  const s = String(v || '').trim();
  if (!s) return '';
  try {
    const u = new URL(/^https?:\/\//i.test(s) ? s : 'https://' + s);
    if (!/^https?:$/.test(u.protocol) || !u.hostname.includes('.')) return null;
    return u.href.slice(0, 400);
  } catch (e) { return null; }
}
const cleanHandle = (v) => String(v || '').trim().replace(/\s+/g, '').slice(0, 60);

// Leest het uploadformulier. Het bestand gaat direct naar schijf (niet in het geheugen).
// Geeft { fields, file: { tmp, size, mime, ext } | null, error }.
function readUpload(req) {
  return new Promise((resolve) => {
    const maxBytes = Number(settings.get('challenge_max_mb')) * 1024 * 1024;
    const fields = {}; let file = null; let error = null; let pending = 0; let ended = false;
    const done = () => { if (ended && pending === 0) resolve({ fields, file, error }); };
    let bb;
    try { bb = Busboy({ headers: req.headers, limits: { fileSize: maxBytes, files: 1, fields: 20, fieldSize: 4000 } }); }
    catch (e) { return resolve({ fields, file: null, error: 'Het formulier kwam niet goed aan. Probeer het opnieuw.' }); }
    bb.on('field', (name, val) => { fields[name] = val; });
    bb.on('file', (name, stream, info) => {
      const ext = path.extname(info.filename || '').toLowerCase();
      if (name !== 'video' || !info.filename) { stream.resume(); return; }
      if (!TYPES[ext] || !/^video\//.test(info.mimeType || '')) { error = 'Dit bestand is geen filmpje. Gebruik een mp4- of mov-bestand, of plak een link.'; stream.resume(); return; }
      fs.mkdirSync(DIR, { recursive: true });
      const tmp = path.join(DIR, `.upload-${crypto.randomBytes(8).toString('hex')}${ext}`);
      const out = fs.createWriteStream(tmp);
      let size = 0; pending++;
      stream.on('data', (d) => { size += d.length; });
      stream.on('limit', () => { error = `Je filmpje is te groot (maximaal ${settings.get('challenge_max_mb')} MB). Maak het korter of plak een link naar Instagram of TikTok.`; });
      stream.pipe(out);
      out.on('close', () => {
        if (error || size === 0) fs.rm(tmp, { force: true }, () => {});
        else file = { tmp, size, mime: TYPES[ext], ext };
        pending--; done();
      });
    });
    bb.on('close', () => { ended = true; done(); });
    bb.on('error', () => { error = error || 'Het uploaden is mislukt. Probeer het opnieuw.'; ended = true; done(); });
    req.on('aborted', () => { error = 'Het uploaden is afgebroken.'; });
    req.pipe(bb);
  });
}

// Controleert de velden en slaat de inzending op. Geeft { entry } of { error }.
function submit({ fields, file }, ip) {
  const fail = (msg) => { if (file) fs.rm(file.tmp, { force: true }, () => {}); return { error: msg }; };
  const name = String(fields.name || '').trim().slice(0, 80);
  const email = String(fields.email || '').trim().toLowerCase().slice(0, 120);
  const handle = cleanHandle(fields.handle);
  const message = String(fields.message || '').trim().slice(0, 500);
  const link = cleanLink(fields.link);
  if (fields.website) return fail('Er ging iets mis.');
  if (!settings.get('challenge_open')) return fail('De challenge is op dit moment gesloten.');
  if (!name) return fail('Vul je naam in.');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return fail('Vul een geldig e-mailadres in.');
  if (link === null) return fail('Deze link klopt niet. Plak de hele link, bijvoorbeeld https://www.instagram.com/reel/...');
  if (!file && !link) return fail('Kies een filmpje om te uploaden, of plak een link.');
  if (!fields.age16) return fail('Je moet 16 jaar of ouder zijn om mee te doen.');
  if (!fields.consent_use) return fail('Geef toestemming om je filmpje te gebruiken, anders kunnen we het niet laten zien.');
  if (!fields.consent_people) return fail('Iedereen die in beeld is, moet toestemming geven en 16 jaar of ouder zijn.');
  if (!fields.terms) return fail('Ga akkoord met de actievoorwaarden.');
  const m = month();
  const already = db.prepare('SELECT COUNT(*) n FROM challenge_entries WHERE email = ? AND month = ?').get(email, m).n;
  if (already >= 3) return fail('Je hebt deze maand al 3 filmpjes ingestuurd. Volgende maand kun je weer meedoen.');
  if (file && storedBytes() + file.size > Number(settings.get('challenge_max_total_gb')) * 1024 ** 3) return fail('Uploaden kan nu even niet. Plak een link naar je filmpje op Instagram of TikTok.');
  const info = db.prepare(`INSERT INTO challenge_entries (month, name, email, handle, message, link, file_size, mime, ip_address)
    VALUES (?,?,?,?,?,?,?,?,?)`).run(m, name, email, handle || null, message || null, link || null, file ? file.size : null, file ? file.mime : null, ip || null);
  const id = Number(info.lastInsertRowid);
  if (file) {
    const fname = `${m}-${id}-${crypto.randomBytes(6).toString('hex')}${file.ext}`;
    fs.renameSync(file.tmp, path.join(DIR, fname));
    db.prepare('UPDATE challenge_entries SET file = ? WHERE id = ?').run(fname, id);
  }
  const entry = get(id);
  mail.send({ to: email, kind: 'challenge_ontvangen', subject: 'We hebben je filmpje ontvangen!', title: 'Bedankt voor je filmpje!',
    body: html`<p>Hoi ${name.split(' ')[0]},</p><p>Bedankt dat je meedoet aan de #GingerGoldChallenge! We hebben je filmpje goed ontvangen.</p>
<p>Na afloop van ${monthName(m)} kiezen we de ${settings.get('challenge_winners_per_month')} leukste filmpjes. Win je? Dan krijg je binnen 14 dagen een mail van ons.</p>
<p>Met vriendelijke groet,<br>Frank van den Bor<br>Ginger Gold</p>` });
  return { entry };
}

// Admin-acties
function setStatus(id, status) {
  const e = get(id);
  if (!e || !STATUS_NL[status]) return { error: 'Niet gevonden.' };
  if (status === 'winnaar' && e.status !== 'winnaar') {
    const max = Number(settings.get('challenge_winners_per_month'));
    if (winnersIn(e.month) >= max) return { error: `Voor ${monthName(e.month)} zijn al ${max} winnaars gekozen. Haal er eerst één weg, of verhoog het aantal.` };
  }
  db.prepare('UPDATE challenge_entries SET status = ?, decided_at = CASE WHEN ? = \'nieuw\' THEN NULL ELSE CURRENT_TIMESTAMP END, featured = CASE WHEN ? = \'afgewezen\' THEN 0 ELSE featured END WHERE id = ?')
    .run(status, status, status, id);
  return { ok: true };
}
function setFeatured(id, on) {
  const e = get(id);
  if (!e) return { error: 'Niet gevonden.' };
  if (on && e.status === 'afgewezen') return { error: 'Een afgewezen filmpje kan niet op de homepage.' };
  if (on && !e.file && !e.link) return { error: 'Dit filmpje is al verwijderd.' };
  db.transaction(() => {
    if (on) db.prepare('UPDATE challenge_entries SET featured = 0 WHERE featured = 1').run();
    db.prepare('UPDATE challenge_entries SET featured = ? WHERE id = ?').run(on ? 1 : 0, id);
  })();
  return { ok: true };
}
function winnerMail(id) {
  const e = get(id);
  if (!e || e.status !== 'winnaar') return { error: 'Alleen winnaars krijgen deze mail.' };
  mail.send({ to: e.email, kind: 'challenge_winnaar', subject: 'Je hebt gewonnen! 🏆', title: 'Gefeliciteerd, je hebt gewonnen!',
    body: html`<p>Hoi ${e.name.split(' ')[0]},</p><p>Jouw filmpje hoort bij de leukste van ${monthName(e.month)} in de #GingerGoldChallenge. Je wint een fles Ginger Gold (300 ml)!</p>
<p>Stuur ons binnen 14 dagen een antwoord op deze mail met je naam en afleveradres, dan sturen we je fles op.</p>
<p>Met vriendelijke groet,<br>Frank van den Bor<br>Ginger Gold</p>` });
  db.prepare('UPDATE challenge_entries SET winner_mail_at = CURRENT_TIMESTAMP WHERE id = ?').run(id);
  return { ok: true };
}
function prizeSent(id, on) { db.prepare('UPDATE challenge_entries SET prize_sent_at = ? WHERE id = ?').run(on ? new Date().toISOString() : null, id); }
function setNote(id, note) { db.prepare('UPDATE challenge_entries SET note = ? WHERE id = ?').run(String(note || '').slice(0, 500) || null, id); }
function deleteFile(e) {
  const p = filePath(e);
  if (p) { try { fs.rmSync(p, { force: true }); } catch (err) { console.error('Filmpje verwijderen mislukt:', err.message); } }
  db.prepare('UPDATE challenge_entries SET file = NULL, file_size = NULL, file_deleted_at = CURRENT_TIMESTAMP, featured = CASE WHEN link IS NULL THEN 0 ELSE featured END WHERE id = ?').run(e.id);
}
function remove(id) {
  const e = get(id);
  if (!e) return;
  deleteFile(e);
  db.prepare('DELETE FROM challenge_entries WHERE id = ?').run(id);
}

// Dagelijks: filmpjes van niet-winnaars weg na challenge_keep_months maanden; halve uploads opruimen.
function daily() {
  const keep = Number(settings.get('challenge_keep_months'));
  const d = new Date(); d.setMonth(d.getMonth() - keep);
  const cutoff = d.toISOString().slice(0, 7);
  for (const e of db.prepare("SELECT * FROM challenge_entries WHERE file IS NOT NULL AND status != 'winnaar' AND featured = 0 AND month < ?").all(cutoff)) deleteFile(e);
  db.prepare("UPDATE challenge_entries SET email = '', ip_address = NULL, name = substr(name, 1, instr(name || ' ', ' ') - 1) WHERE status != 'winnaar' AND featured = 0 AND month < ? AND email != ''").run(cutoff);
  try {
    for (const f of fs.readdirSync(DIR)) {
      if (f.startsWith('.upload-') && Date.now() - fs.statSync(path.join(DIR, f)).mtimeMs > 6 * 3600000) fs.rmSync(path.join(DIR, f), { force: true });
    }
  } catch (e) { /* map bestaat nog niet */ }
}

const featured = () => db.prepare("SELECT * FROM challenge_entries WHERE featured = 1 AND status != 'afgewezen' AND (file IS NOT NULL OR link IS NOT NULL) LIMIT 1").get();

module.exports = { DIR, TYPES, STATUS_NL, month, monthName, filePath, get, winnersIn, storedBytes, cleanLink, readUpload, submit, setStatus, setFeatured, winnerMail, prizeSent, setNote, remove, deleteFile, daily, featured };

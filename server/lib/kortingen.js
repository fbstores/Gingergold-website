// Kortingen per klant of met een code (Frank 10 dec 2026).
// Frank belooft in een mail bijv. "30% vanaf €250"; Claude zet die korting klaar (status 'concept'),
// en zodra het antwoord verstuurd is staat hij aan ('actief'). De klant ziet hem in de winkelmand en
// bij afrekenen, en krijgt hem automatisch op zijn e-mailadres of met de code.
const crypto = require('crypto');
const db = require('./db');

db.exec(`
CREATE TABLE IF NOT EXISTS kortingen (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT NOT NULL UNIQUE COLLATE NOCASE,
  email TEXT COLLATE NOCASE,                 -- klant voor wie hij is (automatisch toegepast); leeg = alleen met code
  percent INTEGER NOT NULL,                  -- 1..90
  min_cents INTEGER NOT NULL DEFAULT 0,      -- minimaal bestelbedrag (producten, incl. btw, excl. verzending)
  max_uses INTEGER,                          -- leeg = onbeperkt
  uses INTEGER NOT NULL DEFAULT 0,
  expires_at TEXT,                           -- jjjj-mm-dd, leeg = geen einddatum
  status TEXT NOT NULL DEFAULT 'actief',     -- concept (nog niet gemaild), actief, uit
  note TEXT, source_thread_id INTEGER, created_by TEXT,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS kortingen_email ON kortingen(email, status);
`);

function newCode(prefix = 'GG') {
  for (;;) {
    const c = (prefix.replace(/[^A-Z0-9]/gi, '').toUpperCase().slice(0, 10) || 'GG') + crypto.randomInt(100, 999);
    if (!db.prepare('SELECT 1 FROM kortingen WHERE code = ?').get(c)) return c;
  }
}

function create({ code, email = null, percent, minCents = 0, maxUses = null, expiresAt = null, status = 'actief', note = null, threadId = null, by = null }) {
  const p = Math.round(Number(percent));
  if (!(p >= 1 && p <= 90)) throw new Error('Korting moet tussen 1% en 90% zijn.');
  const c = String(code || '').trim().toUpperCase().replace(/[^A-Z0-9-]/g, '') || newCode();
  if (db.prepare('SELECT 1 FROM kortingen WHERE code = ?').get(c)) throw new Error(`Code ${c} bestaat al.`);
  const r = db.prepare(`INSERT INTO kortingen (code, email, percent, min_cents, max_uses, expires_at, status, note, source_thread_id, created_by)
    VALUES (?,?,?,?,?,?,?,?,?,?)`).run(c, email ? String(email).toLowerCase() : null, p, Math.max(0, Math.round(minCents) || 0),
    maxUses ? Math.max(1, Math.round(maxUses)) : null, expiresAt || null, status, note, threadId, by);
  return get(r.lastInsertRowid);
}
const get = (id) => db.prepare('SELECT * FROM kortingen WHERE id = ?').get(id);
const all = () => db.prepare('SELECT * FROM kortingen ORDER BY id DESC').all();
const setStatus = (id, status) => db.prepare('UPDATE kortingen SET status = ? WHERE id = ?').run(status, id);
const remove = (id) => db.prepare("DELETE FROM kortingen WHERE id = ? AND status = 'concept'").run(id);

function usable(k) {
  if (!k || k.status !== 'actief') return false;
  if (k.max_uses && k.uses >= k.max_uses) return false;
  if (k.expires_at && k.expires_at < new Date().toISOString().slice(0, 10)) return false;
  return true;
}
const byCode = (code) => { const k = code ? db.prepare('SELECT * FROM kortingen WHERE code = ?').get(String(code).trim()) : null; return usable(k) ? k : null; };
const forEmail = (email) => email ? db.prepare("SELECT * FROM kortingen WHERE email = ? AND status = 'actief' ORDER BY percent DESC").all(String(email).toLowerCase()).filter(usable) : [];

// Welke korting geldt voor deze klant/code? Code gaat voor; anders de beste op het e-mailadres.
// Een code die bij een klant hoort, werkt alleen met dat e-mailadres (zodra we het adres kennen).
const fitsEmail = (k, email) => !k.email || !email || k.email === String(email).toLowerCase();
function pick({ code, email }) {
  const k = byCode(code);
  return (k && fitsEmail(k, email) ? k : null) || forEmail(email)[0] || null;
}

function used(id, orderId) {
  db.prepare('UPDATE kortingen SET uses = uses + 1 WHERE id = ?').run(id);
}
const orders = (id) => db.prepare("SELECT id, number, total_cents, korting_cents, status, created_at FROM orders WHERE korting_id = ? AND status NOT IN ('open','mislukt') ORDER BY id DESC").all(id);

const euro = (c) => '€' + (c / 100).toFixed(c % 100 ? 2 : 0).replace('.', ',');
const describe = (k) => `${k.percent}% korting${k.min_cents ? ` vanaf ${euro(k.min_cents)}` : ''}`;

module.exports = { fitsEmail, create, get, all, setStatus, remove, byCode, forEmail, pick, used, orders, newCode, usable, describe };

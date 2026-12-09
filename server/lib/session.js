// Eenvoudige sessies in de database (cookie 'gg_sid'), plus wachtwoorden en CSRF-bescherming.
const crypto = require('crypto');
const db = require('./db');

const COOKIE = 'gg_sid';
const DAYS = 30;
const secure = process.env.NODE_ENV === 'production';

function parseCookies(header = '') {
  const out = {};
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}
function setCookie(res, name, value, maxAgeSec) {
  res.append('Set-Cookie', `${name}=${encodeURIComponent(value)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSec}${secure ? '; Secure' : ''}`);
}

function middleware(req, res, next) {
  req.cookies = parseCookies(req.headers.cookie);
  let id = req.cookies[COOKIE];
  let row = id && db.prepare('SELECT * FROM sessions WHERE id = ? AND expires > ?').get(id, Date.now());
  let data = row ? JSON.parse(row.data) : {};
  const original = JSON.stringify(data);
  if (!row) id = crypto.randomBytes(24).toString('hex');
  if (!data.csrf) data.csrf = crypto.randomBytes(16).toString('hex');
  req.session = data;
  req.sessionId = id;
  req.regenerate = () => { // na inloggen: nieuw sessie-id
    db.prepare('DELETE FROM sessions WHERE id = ?').run(id);
    id = crypto.randomBytes(24).toString('hex');
    req.sessionId = id;
    row = null;
  };
  const save = () => {
    const s = JSON.stringify(req.session);
    if (row && s === original && row.expires - Date.now() > 86400000 * (DAYS - 1)) return;
    db.prepare('INSERT INTO sessions (id, data, expires) VALUES (?, ?, ?) ON CONFLICT(id) DO UPDATE SET data = excluded.data, expires = excluded.expires')
      .run(id, s, Date.now() + DAYS * 86400000);
  };
  const origEnd = res.end.bind(res);
  // Cookie altijd zetten vóór de headers verstuurd worden.
  const origWriteHead = res.writeHead.bind(res);
  res.writeHead = (...a) => { if (!res.headersSent) setCookie(res, COOKIE, req.sessionId, DAYS * 86400); return origWriteHead(...a); };
  res.end = (...a) => { try { save(); } catch (e) { console.error(e); } return origEnd(...a); };
  next();
}

function csrfCheck(req, res, next) {
  if (req.method !== 'POST') return next();
  // Bij een upload (multipart) wordt de body pas later gelezen: dan staat de sleutel in het adres.
  const multipart = /^multipart\/form-data/i.test(req.headers['content-type'] || '');
  const token = (req.body && req.body._csrf) || req.headers['x-csrf-token'] || (multipart ? req.query._csrf : null);
  if (token && token === req.session.csrf) return next();
  res.status(403).send('Deze pagina was verlopen. Ga terug, ververs de pagina en probeer het opnieuw.');
}

function hashPassword(pw) {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(String(pw), salt, 64);
  return 'scrypt$' + salt.toString('hex') + '$' + hash.toString('hex');
}
function checkPassword(pw, stored) {
  if (!stored || !stored.startsWith('scrypt$')) return false;
  const [, salt, hash] = stored.split('$');
  const test = crypto.scryptSync(String(pw), Buffer.from(salt, 'hex'), 64);
  return crypto.timingSafeEqual(test, Buffer.from(hash, 'hex'));
}

// Simpele rem op inlogpogingen (per IP, in het geheugen).
const attempts = new Map();
function tooMany(key) {
  const now = Date.now();
  const a = (attempts.get(key) || []).filter((t) => now - t < 15 * 60000);
  attempts.set(key, a);
  return a.length >= 10;
}
function clearAttempts(key) { attempts.delete(key); }
function failed(key) { (attempts.get(key) || attempts.set(key, []).get(key)).push(Date.now()); }

setInterval(() => db.prepare('DELETE FROM sessions WHERE expires < ?').run(Date.now()), 3600000).unref();

module.exports = { middleware, csrfCheck, hashPassword, checkPassword, tooMany, failed, clearAttempts, parseCookies, setCookie };

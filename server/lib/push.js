// Meldingen op de telefoon (web push) voor de admin-app op het beginscherm.
// De sleutels (VAPID) maakt de server zelf één keer aan en bewaart ze in de database.
const db = require('./db');
const settings = require('./settings');
require('./inbox'); // maakt de tabel push_subscriptions

let wp = null;
function webpush() {
  if (wp) return wp;
  wp = require('web-push');
  let keys = settings.get('push_vapid');
  if (!keys || !keys.publicKey) { keys = wp.generateVAPIDKeys(); settings.set('push_vapid', keys); }
  wp.setVapidDetails('mailto:' + (settings.get('contact_email') || 'info@gingergold.nl'), keys.publicKey, keys.privateKey);
  return wp;
}
const publicKey = () => { webpush(); return settings.get('push_vapid').publicKey; };

// merk: uit welke admin-app de aanmelding komt (Ginger Gold of de aparte FB Bouw-admin).
function subscribe(adminUserId, sub, device, merk = 'gingergold') {
  if (!sub || !sub.endpoint || !/^https:\/\//.test(sub.endpoint) || !sub.keys || !sub.keys.p256dh || !sub.keys.auth) throw new Error('Ongeldige aanmelding');
  db.prepare(`INSERT INTO push_subscriptions (admin_user_id, endpoint, keys, device, merk) VALUES (?,?,?,?,?)
    ON CONFLICT(endpoint) DO UPDATE SET admin_user_id = excluded.admin_user_id, keys = excluded.keys, device = excluded.device, merk = excluded.merk`)
    .run(adminUserId, sub.endpoint, JSON.stringify(sub.keys), String(device || '').slice(0, 120), merk === 'fbbouw' ? 'fbbouw' : 'gingergold');
}
function unsubscribe(endpoint) { db.prepare('DELETE FROM push_subscriptions WHERE endpoint = ?').run(String(endpoint || '')); }

let sender = null; // voor tests
function setSender(fn) { sender = fn; }

// Stuur een melding naar alle beheerders met toegang tot de inbox van dat merk (alleen in die admin-app).
async function notify({ title, body, url, tag, merk = 'gingergold' }) {
  const { can } = require('./admin-auth');
  const subs = db.prepare('SELECT s.*, u.is_owner, u.permissions, u.active FROM push_subscriptions s JOIN admin_users u ON u.id = s.admin_user_id WHERE s.merk = ?').all(merk)
    .filter((s) => s.active && can(s, merk === 'fbbouw' ? 'fbbouw' : 'inbox'));
  const payload = JSON.stringify({ title, body, url, tag });
  let sent = 0;
  for (const s of subs) {
    try {
      const target = { endpoint: s.endpoint, keys: JSON.parse(s.keys) };
      if (sender) await sender(target, payload); else await webpush().sendNotification(target, payload, { TTL: 24 * 3600 });
      db.prepare('UPDATE push_subscriptions SET last_ok_at = CURRENT_TIMESTAMP WHERE id = ?').run(s.id);
      sent++;
    } catch (e) {
      if (e.statusCode === 404 || e.statusCode === 410) unsubscribe(s.endpoint); // telefoon heeft meldingen uitgezet
      else console.error('Push mislukt:', e.statusCode || '', e.message);
    }
  }
  return sent;
}

module.exports = { publicKey, subscribe, unsubscribe, notify, setSender };

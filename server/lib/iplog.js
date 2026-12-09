// IP-adressen per klant (account aanmaken, inloggen, bestellen). Alleen voor beveiliging en om misbruik van
// Breng een vriend te zien. Bewaartermijn: ip_retention_months (standaard 6 maanden), daarna automatisch weg.
const db = require('./db');
const settings = require('./settings');

const EVENT_NL = { account: 'Account', inlog: 'Inlog', bestelling: 'Bestelling' };

function add(customerId, ip, event) {
  if (!customerId || !ip) return;
  db.prepare('INSERT INTO customer_ip_log (customer_id, ip_address, event) VALUES (?,?,?)').run(customerId, String(ip).replace(/^::ffff:/, '').slice(0, 64), event);
}

// Laatste regels van een klant: inlogs/account + bestellingen (uit order_ip_log).
function recent(customerId, limit = 15) {
  return db.prepare(`SELECT * FROM (
      SELECT created_at, replace(ip_address, '::ffff:', '') ip, event, NULL order_id FROM customer_ip_log WHERE customer_id = ?
      UNION ALL SELECT l.created_at, replace(l.ip_address, '::ffff:', ''), 'bestelling', l.order_id FROM order_ip_log l WHERE l.customer_id = ?
    ) ORDER BY created_at DESC LIMIT ?`).all(customerId, customerId, limit);
}
function ipsOf(customerId) { return [...new Set(recent(customerId, 200).map((r) => r.ip))]; }

// Andere klanten die hetzelfde IP-adres gebruikten.
function othersOn(ip, exceptId) {
  return db.prepare(`SELECT DISTINCT c.id, c.first_name, c.last_name FROM customers c WHERE c.id != ? AND c.id IN (
      SELECT customer_id FROM customer_ip_log WHERE replace(ip_address, '::ffff:', '') = ? UNION SELECT customer_id FROM order_ip_log WHERE replace(ip_address, '::ffff:', '') = ?) LIMIT 5`).all(exceptId, ip, ip);
}

function cleanup() {
  const m = Number(settings.get('ip_retention_months')) || 6;
  db.prepare(`DELETE FROM customer_ip_log WHERE created_at < datetime('now', '-${m} months')`).run();
}

module.exports = { EVENT_NL, add, recent, ipsOf, othersOn, cleanup };

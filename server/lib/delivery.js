// Leverdagen, besteltermijn en capaciteit.
const db = require('./db');
const settings = require('./settings');
const T = require('./time');

function exception(date) { return db.prepare('SELECT * FROM delivery_days WHERE date = ?').get(date); }

// Is dit in principe een leverdag (los van termijn en capaciteit)?
function isDeliveryDay(date) {
  const ex = exception(date);
  if (ex && ex.closed) return false;
  if (ex && ex.extra) return true;
  return settings.get('delivery_weekdays').includes(T.weekday(date));
}

// Tot wanneer kun je bestellen/wijzigen voor deze leverdag: {date, hour}
function cutoff(date) {
  return { date: T.addDays(date, -settings.get('cutoff_days_before')), hour: settings.get('cutoff_hour') };
}
// Uur 24 = einde van de dag (23:59). Frank 9 dec: woensdaglevering bestellen tot dinsdag 23:59.
function cutoffPassed(date, now = new Date()) {
  const n = T.nowParts(now);
  const c = cutoff(date);
  if (n.date !== c.date) return n.date > c.date;
  return n.hour >= c.hour;
}
const hourText = (h) => (Number(h) >= 24 ? '23:59' : `${String(h).padStart(2, '0')}:00`);
function cutoffText(date) {
  const c = cutoff(date);
  return `${T.nice(c.date)} ${hourText(c.hour)}`;
}
// Algemene regel voor teksten, bijv. "dinsdag 23:59" (voor de eerste leverdag van de week).
function cutoffRule() {
  const wd = (settings.get('delivery_weekdays') || [3])[0];
  const day = ((wd - Number(settings.get('cutoff_days_before'))) % 7 + 7) % 7;
  return `${T.DAYS[day].toLowerCase()} ${hourText(settings.get('cutoff_hour'))}`;
}

function capacity(date) {
  const ex = exception(date);
  return ex && ex.capacity != null ? ex.capacity : settings.get('capacity_per_day');
}

// Hoeveel flessen-equivalent is al vergeven op deze dag (bestellingen + geplande abonnementen).
function used(date, { excludeOrderId = null } = {}) {
  const orders = db.prepare(`SELECT COALESCE(SUM(oi.qty * CASE oi.kind WHEN 'shot' THEN 0.1 ELSE 1 END), 0) AS u
    FROM order_items oi JOIN orders o ON o.id = oi.order_id
    WHERE o.delivery_date = ? AND o.id IS NOT ? AND o.test_mode = 0 AND (o.status IN ('betaald','verzonden')
      OR (o.status = 'open' AND o.created_at > datetime('now', '-1 hour')))`).get(date, excludeOrderId).u;
  // Abonnementen die voor deze dag gepland staan maar nog geen bestelling hebben.
  let subs = 0;
  const rows = db.prepare(`SELECT items, extra_next FROM subscriptions WHERE status = 'actief' AND next_delivery = ?`).all(date);
  for (const r of rows) {
    for (const it of [...JSON.parse(r.items), ...JSON.parse(r.extra_next || '[]')]) {
      const p = db.prepare('SELECT bottle_equiv FROM products WHERE id = ?').get(it.product_id);
      if (p) subs += p.bottle_equiv * it.qty;
    }
  }
  return Math.round((orders + subs) * 10) / 10;
}
function remaining(date) { return Math.max(0, Math.round((capacity(date) - used(date)) * 10) / 10); }

// Eerste leverdag vanaf een datum waarvoor je nog kunt bestellen (termijn niet verstreken).
function firstOpenDay({ from = null, now = new Date(), need = 0, maxWeeks = 26 } = {}) {
  let start = T.today(now);
  const status = settings.get('delivery_status');
  if (status === 'prelaunch' && settings.get('first_delivery_date') > start) start = settings.get('first_delivery_date');
  if (status === 'pauze' && settings.get('pause_until') > start) start = settings.get('pause_until');
  if (from && from > start) start = from;
  let soldOut = null;
  for (let i = 0; i < maxWeeks * 7; i++) {
    const d = T.addDays(start, i);
    if (!isDeliveryDay(d) || cutoffPassed(d, now)) continue;
    if (remaining(d) < Math.max(need, 0.1)) { if (!soldOut) soldOut = d; continue; }
    return { date: d, soldOut, cutoff: cutoffText(d) };
  }
  return { date: null, soldOut };
}

// Lijst van komende leverdagen met ruimte (voor kalenders: verschuiven, admin).
function upcoming(n = 8, { need = 0, now = new Date() } = {}) {
  const out = [];
  let d = T.today(now);
  for (let i = 0; i < 400 && out.length < n; i++, d = T.addDays(d, 1)) {
    if (!isDeliveryDay(d) || cutoffPassed(d, now)) continue;
    const status = settings.get('delivery_status');
    if (status === 'prelaunch' && d < settings.get('first_delivery_date')) continue;
    if (status === 'pauze' && d < settings.get('pause_until')) continue;
    out.push({ date: d, remaining: remaining(d), capacity: capacity(d), full: remaining(d) < Math.max(need, 0.1) });
  }
  return out;
}

// Volgende leverdag na N weken vanaf een datum (abonnementen rekenen in weken).
function nextAfterWeeks(date, weeks) {
  let d = T.addDays(date, weeks * 7);
  for (let i = 0; i < 60; i++, d = T.addDays(d, 1)) if (isDeliveryDay(d)) return d;
  return d;
}

// Tekst voor de balk bovenaan de site.
function bannerInfo() {
  const status = settings.get('delivery_status');
  const next = firstOpenDay();
  return { status, next, pauseUntil: settings.get('pause_until'), firstDate: settings.get('first_delivery_date'),
    remaining: next.date ? remaining(next.date) : 0, showRemaining: settings.get('show_remaining'),
    orderingOpen: orderingOpen() };
}

// Mag er nu besteld worden? Pre-launch alleen als dat in de admin aan staat, en nooit zonder betaalmogelijkheid.
function orderingOpen() {
  if (require('./testmode').on()) return true; // beheerder in testmodus mag altijd (test)bestellen
  const status = settings.get('delivery_status');
  return require('./payments').available && (status !== 'prelaunch' || !!settings.get('prelaunch_orders_allowed'));
}

module.exports = { isDeliveryDay, cutoff, cutoffPassed, cutoffText, cutoffRule, hourText, capacity, used, remaining, firstOpenDay, upcoming, nextAfterWeeks, bannerInfo, orderingOpen };

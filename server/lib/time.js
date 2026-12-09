// Alle datums in Nederlandse tijd (Europe/Amsterdam). Datums als 'YYYY-MM-DD'.
const TZ = 'Europe/Amsterdam';
function nowParts(date = new Date()) {
  const f = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false });
  const p = Object.fromEntries(f.formatToParts(date).map((x) => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, hour: Number(p.hour) % 24, minute: Number(p.minute) };
}
const today = (now) => nowParts(now).date;
function addDays(d, n) {
  const t = new Date(d + 'T12:00:00Z');
  t.setUTCDate(t.getUTCDate() + n);
  return t.toISOString().slice(0, 10);
}
const weekday = (d) => new Date(d + 'T12:00:00Z').getUTCDay(); // 0 = zondag, 3 = woensdag
const DAYS = ['zondag', 'maandag', 'dinsdag', 'woensdag', 'donderdag', 'vrijdag', 'zaterdag'];
const MONTHS = ['januari', 'februari', 'maart', 'april', 'mei', 'juni', 'juli', 'augustus', 'september', 'oktober', 'november', 'december'];
function nice(d, withDay = true) {
  if (!d) return '';
  const [y, m, dd] = d.split('-').map(Number);
  return (withDay ? DAYS[weekday(d)] + ' ' : '') + dd + ' ' + MONTHS[m - 1] + (y !== Number(today().slice(0, 4)) ? ' ' + y : '');
}
function niceDateTime(iso) {
  if (!iso) return '';
  const d = new Date(iso.includes('T') || iso.includes('Z') ? iso : iso.replace(' ', 'T') + 'Z');
  return d.toLocaleString('nl-NL', { timeZone: TZ, day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}
// Admin (Frank 9 dec): datums alleen in cijfers, dd-mm-jjjj.
function num(d) {
  if (!d) return '';
  const [y, m, dd] = String(d).slice(0, 10).split('-');
  return `${dd}-${m}-${y}`;
}
function numDateTime(iso) {
  if (!iso) return '';
  const d = new Date(iso.includes('T') || iso.includes('Z') ? iso : iso.replace(' ', 'T') + 'Z');
  const p = nowParts(d);
  return num(p.date) + ' ' + d.toLocaleTimeString('nl-NL', { timeZone: TZ, hour: '2-digit', minute: '2-digit' });
}
const diffDays = (a, b) => Math.round((new Date(b + 'T12:00:00Z') - new Date(a + 'T12:00:00Z')) / 86400000);
module.exports = { TZ, nowParts, today, addDays, weekday, DAYS, MONTHS, nice, niceDateTime, num, numDateTime, diffDays };

// Achtergrondtaken (elke 5 minuten): abonnementen verwerken en herinneringen sturen.
const subscriptions = require('./subscriptions');
let running = false;
async function run() {
  if (running) return; running = true;
  try { require('./orders').moveFromClosedDays(); } catch (e) { console.error('Bestellingen verschuiven:', e); }
  try { await subscriptions.tick(); } catch (e) { console.error('Achtergrondtaak mislukt:', e); }
  // Breng een vriend: verlopen, herinneringen, IP-log opruimen (één keer per dag).
  try { const T = require('./time'); const settings = require('./settings'); if (settings.get('referral_daily_ran') !== T.today()) { require('./referral').daily(); settings.set('referral_daily_ran', T.today()); } } catch (e) { console.error('Breng een vriend (dagelijks):', e); }
  try { const T = require('./time'); const settings = require('./settings'); if (settings.get('challenge_daily_ran') !== T.today()) { require('./challenge').daily(); settings.set('challenge_daily_ran', T.today()); } } catch (e) { console.error('Challenge (dagelijks):', e); }
  running = false;
}
function start() { setTimeout(run, 5000); setInterval(run, 5 * 60000).unref(); }
module.exports = { start, run };

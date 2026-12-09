// Achtergrondtaken (elke 5 minuten): abonnementen verwerken en herinneringen sturen.
const subscriptions = require('./subscriptions');
let running = false;
async function run() {
  if (running) return; running = true;
  try { await subscriptions.tick(); } catch (e) { console.error('Achtergrondtaak mislukt:', e); } finally { running = false; }
}
function start() { setTimeout(run, 5000); setInterval(run, 5 * 60000).unref(); }
module.exports = { start, run };

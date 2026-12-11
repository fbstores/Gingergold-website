// Start de webshop. Instellingen via omgevingsvariabelen (zie .env.example).
try { process.loadEnvFile(require('path').join(__dirname, '..', '.env')); } catch (e) { /* geen .env: prima */ }
const app = require('./app');
const jobs = require('./lib/jobs');
const port = Number(process.env.PORT || 3000);
const server = app.listen(port, process.env.HOST || '127.0.0.1', () => console.log(`Ginger Gold draait op http://localhost:${port}`));
// Ruim de tijd voor het uploaden van een filmpje (challenge) via een trage verbinding.
server.requestTimeout = 15 * 60000;
require('./lib/proefklant').run();
require('./lib/orders').shortenOrderNumbers();
// Frank (9 dec): geen abonnementen langer dan elke 4 weken.
require('./lib/db').prepare('UPDATE subscriptions SET frequency_weeks = 4 WHERE frequency_weeks > 4').run();
jobs.start();
try { require('./lib/inbox-voorbeeld').run(); } catch (e) { console.error(e); }
require('./lib/inbox-worker').start(); // alleen actief met een TransIP-mailbox (IMAP)
require('./lib/smtp-in').start(); // klantmails ontvangen op onze eigen server (poort 25 -> 2525)
// Frank (11 dec): merknaam overal los, "Ginger Gold" (draait terug wat op 9 dec aan elkaar is gezet). Ook opgeslagen teksten in de instellingen; #GingerGoldChallenge blijft een hashtag.
try { const db = require('./lib/db'); const up = db.prepare('UPDATE settings SET value = ? WHERE key = ?'); for (const r of db.prepare("SELECT key, value FROM settings WHERE value LIKE '%GingerGold%'").all()) { const v = r.value.replace(/(?<![#\w])GingerGold(?!Challenge)/g, 'Ginger Gold').replace(/\\nGingerGold/g, '\\nGinger Gold'); if (v !== r.value) up.run(v, r.key); } } catch (e) { console.error(e); }
// Frank (9 dec): woensdaglevering bestellen tot dinsdag 23:59 (eenmalig omzetten, daarna aanpasbaar in de leverkalender).
try { const st = require('./lib/settings'); if (!st.get('cutoff_dinsdag_2359')) { st.set('cutoff_days_before', 1); st.set('cutoff_hour', 24); st.set('cutoff_dinsdag_2359', true); } } catch (e) { console.error(e); }
// Frank (9 dec): voorlopig PostNL in plaats van Trunkrs, ook voor bestaande (voorbeeld)bestellingen.
try { const st = require('./lib/settings'); if (!st.get('carrier_postnl_9dec')) { require('./lib/db').prepare("UPDATE orders SET carrier = 'PostNL' WHERE carrier = 'Trunkrs'").run(); st.set('carrier_postnl_9dec', true); } } catch (e) { console.error(e); }

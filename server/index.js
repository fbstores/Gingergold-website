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
// Frank (9 dec): in de handtekening "GingerGold" aan elkaar. Ook een eerder opgeslagen handtekening bijwerken.
try { const st = require('./lib/settings'); const sig = st.get('inbox_signature'); if (typeof sig === 'string' && /Bor\nGinger Gold/.test(sig)) st.set('inbox_signature', sig.replace(/Bor\nGinger Gold/, 'Bor\nGingerGold')); } catch (e) { console.error(e); }

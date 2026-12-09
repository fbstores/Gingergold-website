// Vul een TEST-database met voorbeeldklanten en -bestellingen (nooit op de echte database draaien!).
//   DATABASE_FILE=data/demo.sqlite npm run demo-data
const path = require('path');
if (!process.env.DATABASE_FILE || !/demo|test/.test(process.env.DATABASE_FILE)) {
  console.log('Veiligheidsstop: zet DATABASE_FILE naar een demo- of testbestand, bijv. data/demo.sqlite');
  process.exit(1);
}
const db = require('../server/lib/db');
const T = require('../server/lib/time');
const settings = require('../server/lib/settings');
const pricing = require('../server/lib/pricing');
const orders = require('../server/lib/orders');
const SUB = require('../server/lib/subscriptions');
const delivery = require('../server/lib/delivery');
const { hashPassword } = require('../server/lib/session');

settings.set('delivery_status', 'open');
if (!db.prepare('SELECT 1 FROM admin_users').get()) {
  db.prepare("INSERT INTO admin_users (name, email, password_hash, is_owner) VALUES ('Frank (demo)', 'demo@gingergold.nl', ?, 1)").run(hashPassword('demo-wachtwoord'));
  db.prepare("INSERT INTO admin_users (name, email, password_hash, permissions) VALUES ('Inpakker (demo)', 'inpak@gingergold.nl', ?, ?)").run(hashPassword('demo-wachtwoord'), JSON.stringify({ pakdag: 'aanpassen', bestellingen: 'zien', batches: 'zien' }));
}
const names = [['Sanne', 'de Vries', 'Utrecht', '3511 AB'], ['Mark', 'Jansen', 'Amersfoort', '3811 CD'], ['Lotte', 'Bakker', 'Baarn', '3741 EF'], ['Tom', 'Visser', 'Hilversum', '1211 GH'],
  ['Eva', 'Smit', 'Amsterdam', '1012 JK'], ['Daan', 'Meijer', 'Zeist', '3701 LM'], ['Iris', 'Mulder', 'Soest', '3761 NP'], ['Bram', 'Bos', 'Bussum', '1401 RS'], ['Noor', 'Peters', 'Laren', '1251 TV'], ['Joris', 'Hendriks', 'Huizen', '1271 WX']];
const sources = ['Instagram', 'TikTok', 'Via een vriend', 'Sportschool', 'Google'];
const [fles, shot] = pricing.products();
const today = T.today();
let n = 0;
for (let w = 8; w >= 0; w--) {
  // Leverdag (woensdag) w weken geleden of de komende
  let d = T.addDays(today, -7 * w); while (T.weekday(d) !== 3) d = T.addDays(d, 1);
  const count = 2 + ((w * 7) % 4);
  for (let i = 0; i < count; i++) {
    const [fn, ln, city, pc] = names[(n++) % names.length];
    const email = `${fn.toLowerCase()}.${ln.toLowerCase().replace(/ /g, '')}@voorbeeld.nl`;
    let c = db.prepare('SELECT * FROM customers WHERE email = ?').get(email);
    if (!c) c = db.prepare('SELECT * FROM customers WHERE id = ?').get(db.prepare("INSERT INTO customers (email, first_name, last_name, street, house_number, postcode, city, how_found, created_at) VALUES (?,?,?,?,?,?,?,?,?)")
      .run(email, fn, ln, 'Dorpsstraat', String(1 + n), pc, city, sources[n % sources.length], `${T.addDays(d, -3)} 10:00:00`).lastInsertRowid);
    const items = [{ product_id: fles.id, qty: 1 + (n % 4) }]; if (n % 3 === 0) items.push({ product_id: shot.id, qty: 6 });
    const q = pricing.quote(items);
    const o = orders.create({ customer: c, data: c, quote: q, deliveryDate: d, touch: { source: n % 4 === 0 ? 'insta-dec' : null } });
    orders.markPaid(o.id, { method: n % 2 ? 'ideal' : 'card', paymentIntent: 'demo_' + o.id });
    db.prepare("UPDATE orders SET paid_at = ?, created_at = ? WHERE id = ?").run(`${T.addDays(d, -3)} 12:00:00`, `${T.addDays(d, -3)} 12:00:00`, o.id);
    if (d < today) db.prepare("UPDATE orders SET status = 'verzonden', shipped_at = ? WHERE id = ?").run(`${d} 15:00:00`, o.id);
  }
}
// Twee abonnees
for (const [fn, ln] of [['Eva', 'Smit'], ['Bram', 'Bos']]) {
  const c = db.prepare('SELECT * FROM customers WHERE first_name = ? AND last_name = ?').get(fn, ln);
  db.prepare("UPDATE customers SET password_hash = ?, account_created_at = CURRENT_TIMESTAMP WHERE id = ?").run(hashPassword('demo-wachtwoord'), c.id);
  const s = SUB.create(c, [{ product_id: fles.id, qty: 2 }], fn === 'Eva' ? 2 : 4);
  db.prepare("UPDATE subscriptions SET status = 'actief', next_delivery = ?, payment_label = 'iDEAL → SEPA-incasso (demo)' WHERE id = ?").run(delivery.upcoming(2)[fn === 'Eva' ? 0 : 1].date, s.id);
}
db.prepare("INSERT OR IGNORE INTO waitlist (email, first_name) VALUES ('wacht@voorbeeld.nl', 'Kim')").run();
db.prepare("INSERT INTO contact_messages (name, email, message) VALUES ('Kim', 'wacht@voorbeeld.nl', 'Leveren jullie ook in België?')").run();
db.prepare("INSERT INTO proef_responses (data) VALUES (?)").run(JSON.stringify({ sterren: '5', sterkte: 'precies goed', kopen: 'ja', opmerking: 'Pittig!' }));
console.log('Demo-gegevens klaar. Admin: demo@gingergold.nl / demo-wachtwoord');

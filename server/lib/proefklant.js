// Eenmalige proefklant op de live site (Frank, 9 dec 2026): 1 fles 300 ml, betaald op 8 dec.
// Duidelijk gemarkeerd als TEST, zonder factuur en zonder bestelnummer uit de echte reeks.
// Verwijderen: zet PROEFKLANT_VERWIJDEREN = true en zet de code live.
const db = require('./db');
const settings = require('./settings');
const pricing = require('./pricing');

const EMAIL = 'proefklant@gingergold.nl';
const PROEFKLANT_VERWIJDEREN = false;   // true = alle proefklanten en hun bestellingen weg (ids staan in instelling 'proefklant_ids')
const T = require('./time');
const NAMES = [['Anna', 'de Boer', 'Baarn'], ['Pieter', 'Visser', 'Hilversum'], ['Sophie', 'Jansen', 'Amersfoort'], ['Lucas', 'Bakker', 'Soest'],
  ['Emma', 'Smit', 'Utrecht'], ['Daan', 'Meijer', 'Zeist'], ['Julia', 'Mulder', 'Bussum'], ['Thomas', 'Bos', 'Laren']];

function run() {
  if (process.env.NODE_ENV !== 'production') return;
  if (PROEFKLANT_VERWIJDEREN) { verwijder(); return; }
  if (settings.get('proefklant_2026_12_08')) { moreTestOrders(); renumber(); zonderTest(); proefAbos(); proefAboLog(); proefAboLog2(); proefReferral(); proefIps(); proefBestelling1012(); proefFacturen(); return; }
  const fles = pricing.products().find((p) => p.kind === 'fles');
  if (!fles) return;
  db.transaction(() => {
    let c = db.prepare('SELECT * FROM customers WHERE email = ?').get(EMAIL);
    if (!c) {
      const id = db.prepare(`INSERT INTO customers (email, first_name, last_name, street, house_number, postcode, city, how_found, notes, created_at)
        VALUES (?,?,?,?,?,?,?,?,?,?)`).run(EMAIL, 'Proefklant', '(TEST)', 'Teststraat', '1', '3741 AA', 'Baarn', 'Test', 'Proefklant om de admin te testen. Niet echt.', '2026-12-08 13:00:00').lastInsertRowid;
      c = { id };
    }
    const unit = pricing.unitPrice(fles, 1);
    const ship = settings.get('shipping_cents');
    const total = unit + ship;
    const oid = db.prepare(`INSERT INTO orders (number, customer_id, type, status, delivery_date, email, first_name, last_name, street, house_number, postcode, city,
      subtotal_cents, list_total_cents, discount_cents, shipping_cents, total_cents, vat_cents, carrier, payment_method, paid_at, is_first_order, guest, notes, source, created_at)
      VALUES ('TEST-0001', ?, 'los', 'betaald', '2026-12-16', ?, 'Proefklant', '(TEST)', 'Teststraat', '1', '3741 AA', 'Baarn',
      ?, ?, 0, ?, ?, ?, 'PostNL', 'Test (niet betaald)', '2026-12-08 13:05:00', 1, 1, 'TESTBESTELLING, niet leveren', 'test', '2026-12-08 13:00:00')`)
      .run(c.id, EMAIL, unit, unit, ship, total, Math.round(total - total / 1.09)).lastInsertRowid;
    db.prepare('INSERT INTO order_items (order_id, product_id, name, kind, qty, unit_cents, list_unit_cents) VALUES (?,?,?,?,1,?,?)').run(oid, fles.id, fles.name, 'fles', unit, unit);
    settings.set('proefklant_2026_12_08', true);
  })();
  moreTestOrders();
  renumber();
  zonderTest();
  proefAbos();
  proefAboLog();
  proefAboLog2();
  proefReferral();
  proefIps();
  proefFacturen();
}
// Voorbeelden Breng een vriend (Frank 9 dec): een paar aanbrengers, zodat de admin-pagina iets laat zien.
function proefReferral() {
  if (settings.get('proefdata_referral')) return;
  const R = require('./referral');
  const c = (email) => db.prepare('SELECT * FROM customers WHERE email = ?').get(email);
  const first = (cust) => db.prepare("SELECT * FROM orders WHERE customer_id = ? AND status IN ('betaald','verzonden') ORDER BY paid_at, id LIMIT 1").get(cust.id);
  const plan = [
    ['anna.deboer@gingergold.nl', 'pieter.visser@gingergold.nl', 'approved'],
    ['anna.deboer@gingergold.nl', 'lucas.bakker@gingergold.nl', 'approved'],
    ['sophie.jansen@gingergold.nl', 'julia.mulder@gingergold.nl', 'approved'],
    ['emma.smit@gingergold.nl', 'marieke.vandijk@gingergold.nl', 'flagged'],
  ];
  db.transaction(() => {
    for (const [from, to, status] of plan) {
      const a = c(from), b = c(to); if (!a || !b) continue;
      R.ensureCode(a);
      const o = first(b); if (!o) continue;
      const spend = o.total_cents - (o.shipping_cents || 0);
      const id = db.prepare(`INSERT INTO referrals (referrer_customer_id, referred_customer_id, first_order_id, source, status, referred_spend_cents, qualify_deadline, created_at, decided_at, reject_reason)
        VALUES (?,?,?,?,?,?,?,?,?,?)`).run(a.id, b.id, o.id, 'code', status, spend, R.addMonths(String(o.paid_at).slice(0, 10), 12), o.paid_at, status === 'approved' ? o.paid_at : null, status === 'flagged' ? 'Zelfde IP-adres als aanbrenger' : null).lastInsertRowid;
      if (status === 'approved') db.prepare('INSERT INTO rewards (customer_id, referral_id, earned_at, expires_at) VALUES (?,?,?,?)').run(a.id, id, o.paid_at, R.addMonths(String(o.paid_at).slice(0, 10), 12));
    }
    settings.set('proefdata_referral', true);
  })();
}
// Frank (9 dec): facturen van de voorbeeldbestellingen, en twee zakelijke klanten (bedrijfsnaam + btw-nummer).
// Factuurnummers lopen door vanaf de hoogste; na verwijderen van de proefdata begint de nummering weer bij 1.
function proefFacturen() {
  if (settings.get('proefdata_facturen')) return;
  const ids = testIds();
  if (!ids.length) return;
  const q = ids.map(() => '?').join(',');
  const orders = require('./orders');
  db.transaction(() => {
    const biz = [['sophie.jansen@gingergold.nl', 'Jansen Fysiotherapie', 'NL000099998B57'], ['lucas.bakker@gingergold.nl', 'Bakker Sportschool B.V.', 'NL000099997B79']];
    for (const [email, company, vat] of biz) {
      const c = db.prepare('SELECT id FROM customers WHERE email = ?').get(email); if (!c) continue;
      db.prepare('UPDATE customers SET company = ?, vat_number = ? WHERE id = ?').run(company, vat, c.id);
      db.prepare('UPDATE orders SET company = ?, vat_number = ? WHERE customer_id = ?').run(company, vat, c.id);
    }
    db.prepare(`UPDATE orders SET payment_method = COALESCE(payment_method, 'iDEAL') WHERE customer_id IN (${q}) AND paid_at IS NOT NULL`).run(...ids);
    const rows = db.prepare(`SELECT o.* FROM orders o WHERE o.customer_id IN (${q}) AND o.status IN ('betaald','verzonden','terugbetaald') AND o.paid_at IS NOT NULL
      AND NOT EXISTS (SELECT 1 FROM invoices i WHERE i.order_id = o.id) ORDER BY o.paid_at, o.id`).all(...ids);
    for (const o of rows) {
      const nr = orders.createInvoice(o);
      db.prepare('UPDATE invoices SET issued_at = ? WHERE number = ?').run(o.paid_at, nr);
    }
    settings.set('proefdata_facturen', true);
  })();
}
// Frank (9 dec): bij elke klant de laatste IP-adressen zien. Voorbeelden voor de proefklanten (Emma en Marieke delen een IP).
function proefIps() {
  if (settings.get('proefdata_ips')) return;
  const ids = testIds();
  if (!ids.length) return;
  const ins = db.prepare('INSERT INTO customer_ip_log (customer_id, ip_address, event, created_at) VALUES (?,?,?,?)');
  const insO = db.prepare('INSERT INTO order_ip_log (order_id, customer_id, ip_address, created_at) VALUES (?,?,?,?)');
  const at = (daysAgo, h) => { const d = new Date(Date.now() - daysAgo * 86400000); d.setUTCHours(h, (daysAgo * 7) % 60, 0, 0); return d.toISOString().replace('T', ' ').slice(0, 19); };
  const shared = '84.105.62.17';
  db.transaction(() => {
    for (const id of ids) {
      const c = db.prepare('SELECT email FROM customers WHERE id = ?').get(id); if (!c) continue;
      const home = c.email.startsWith('emma.smit') || c.email.startsWith('marieke.vandijk') ? shared : `${[84, 86, 77, 145, 212][id % 5]}.${(id * 37) % 250}.${(id * 13) % 250}.${(id * 7) % 250 + 2}`;
      const mobile = `${[31, 62, 92][id % 3]}.${(id * 11) % 250}.${(id * 29) % 250}.${(id * 17) % 250 + 2}`;
      ins.run(id, home, 'account', at(25 + (id % 5), 19));
      [[18, home], [11, mobile], [6, home], [2, mobile]].forEach(([d, ip], i) => ins.run(id, ip, 'inlog', at(d + (id % 3), 8 + i * 3)));
      for (const o of db.prepare("SELECT id, paid_at FROM orders WHERE customer_id = ? AND paid_at IS NOT NULL").all(id)) {
        if (!db.prepare('SELECT 1 FROM order_ip_log WHERE order_id = ?').get(o.id)) insO.run(o.id, id, o.id % 2 ? home : mobile, o.paid_at);
      }
    }
    settings.set('proefdata_ips', true);
  })();
}
// Frank (9 dec): "bij iedereen een paar wijzigingen". Extra voorbeeldregels voor alle proefabonnementen.
function proefAboLog2() {
  if (settings.get('proefdata_abolog2')) return;
  const sub = (email) => db.prepare("SELECT s.* FROM subscriptions s JOIN customers c ON c.id = s.customer_id WHERE c.email = ? AND s.stripe_payment_method = 'proefdata'").get(email);
  const ins = db.prepare('INSERT INTO subscription_events (subscription_id, type, data, by_admin, created_at) VALUES (?,?,?,?,?)');
  const ps = pricing.products(); const F = ps.find((p) => p.kind === 'fles').id; const S = ps.find((p) => p.kind === 'shot').id;
  const D = (n) => { let d = T.addDays(T.today(), n); while (T.weekday(d) !== 3) d = T.addDays(d, 1); return d; }; // leverdagen op woensdag
  const at = (days, time) => `${T.addDays(T.today(), -days)} ${time}`;
  const plan = {
    'anna.deboer@gingergold.nl': [
      [14, '07:55:00', 'extra', { items: [{ product_id: S, qty: 3 }], for: D(-12) }],
      [11, '18:20:00', 'verschoven', { from: D(-5), to: D(-2) }],
      [2, '22:10:00', 'gewijzigd', { items: [{ product_id: F, qty: 1 }], frequency: 2, old_items: [{ product_id: F, qty: 1 }], old_frequency: 3 }],
    ],
    'emma.smit@gingergold.nl': [
      [12, '12:03:00', 'gewijzigd', { items: [{ product_id: S, qty: 6 }], frequency: 1, old_items: [{ product_id: S, qty: 3 }], old_frequency: 1 }],
      [8, '07:12:00', 'gepauzeerd', { until: T.addDays(T.today(), -6), skipped: D(-7) }],
      [6, '07:00:00', 'hervat', { next: D(-2) }, 0],
      [1, '20:44:00', 'extra', { items: [{ product_id: F, qty: 1 }], for: D(5) }],
    ],
    'thomas.bos@gingergold.nl': [
      [4, '09:30:00', 'verschoven', { from: D(2), to: D(9) }],
      [3, '10:05:00', 'gewijzigd', { items: [{ product_id: F, qty: 2 }], frequency: 3, old_items: [{ product_id: F, qty: 1 }], old_frequency: 3 }, 1],
    ],
    'sophie.jansen@gingergold.nl': [
      [16, '19:22:00', 'gestart', { first_delivery: D(-14) }],
      [10, '08:01:00', 'overgeslagen', { from: D(-7), to: D(7) }],
      [7, '21:37:00', 'gewijzigd', { items: [{ product_id: F, qty: 2 }], frequency: 2, old_items: [{ product_id: F, qty: 3 }], old_frequency: 2 }],
      [2, '13:15:00', 'verschoven', { from: D(7), to: D(14), reason: 'leverkalender' }, 0],
    ],
    'daan.meijer@gingergold.nl': [
      [10, '17:50:00', 'gewijzigd', { items: [{ product_id: F, qty: 1 }], frequency: 3, old_items: [{ product_id: F, qty: 1 }, { product_id: S, qty: 3 }], old_frequency: 2 }],
      [6, '06:45:00', 'overgeslagen', { from: D(-5), to: D(16) }],
    ],
  };
  db.transaction(() => {
    for (const [email, evs] of Object.entries(plan)) { const s = sub(email); if (!s) continue; for (const [d, t, type, data, by] of evs) ins.run(s.id, type, JSON.stringify(data), by === undefined ? null : by, at(d, t)); }
    settings.set('proefdata_abolog2', true);
  })();
}
// Voorbeeldregels in de wijzigingslog van de proefabonnementen, zodat Frank ziet hoe het eruitziet.
function proefAboLog() {
  if (settings.get('proefdata_abolog')) return;
  const sub = (email) => db.prepare("SELECT s.* FROM subscriptions s JOIN customers c ON c.id = s.customer_id WHERE c.email = ? AND s.stripe_payment_method = 'proefdata'").get(email);
  const ins = db.prepare('INSERT INTO subscription_events (subscription_id, type, data, by_admin, created_at) VALUES (?,?,?,?,?)');
  const ps = pricing.products(); const fles = ps.find((p) => p.kind === 'fles'); const shot = ps.find((p) => p.kind === 'shot');
  const at = (days, time) => `${T.addDays(T.today(), -days)} ${time}`; // UTC, als CURRENT_TIMESTAMP
  const plan = [
    ['anna.deboer@gingergold.nl', [[18, '11:02:00', 'gestart', { first_delivery: T.addDays(T.today(), -14) }], [9, '20:14:00', 'gewijzigd', { items: [{ product_id: fles.id, qty: 1 }], frequency: 2, old_items: [{ product_id: fles.id, qty: 2 }], old_frequency: 2 }]]],
    ['emma.smit@gingergold.nl', [[15, '08:40:00', 'gestart', { first_delivery: T.addDays(T.today(), -7) }], [4, '19:31:00', 'overgeslagen', { from: T.addDays(T.today(), -2), to: T.addDays(T.today(), 5) }]]],
    ['daan.meijer@gingergold.nl', [[12, '09:15:00', 'gestart', { first_delivery: T.addDays(T.today(), -7) }], [3, '21:05:00', 'gepauzeerd', { until: T.addDays(T.today(), 35), skipped: T.addDays(T.today(), 7) }]]],
    ['thomas.bos@gingergold.nl', [[6, '12:20:00', 'gestart', { first_delivery: T.addDays(T.today(), -2) }], [1, '17:48:00', 'gewijzigd', { items: [{ product_id: fles.id, qty: 2 }, { product_id: shot.id, qty: 3 }], frequency: 4, old_items: [{ product_id: fles.id, qty: 2 }], old_frequency: 3 }]]],
  ];
  db.transaction(() => {
    for (const [email, evs] of plan) { const s = sub(email); if (!s) continue; for (const [d, t, type, data] of evs) ins.run(s.id, type, JSON.stringify(data), null, at(d, t)); }
    settings.set('proefdata_abolog', true);
  })();
}
// Frank (9 dec): "laat een paar klanten een abonnement hebben". Gemarkeerd met stripe_payment_method = 'proefdata',
// zodat de planner ze overslaat (geen bestellingen, geen afschrijving, geen mails).
function proefAbos() {
  if (settings.get('proefdata_abos')) return;
  const ps = pricing.products(); const fles = ps.find((p) => p.kind === 'fles'); const shot = ps.find((p) => p.kind === 'shot');
  if (!fles || !shot) return;
  const delivery = require('./delivery');
  const next = delivery.firstOpenDay({}).date || T.addDays(T.today(), 7);
  const plan = [
    ['anna.deboer@gingergold.nl', 2, [{ product_id: fles.id, qty: 1 }], 'actief', null, 'SEPA-incasso'],
    ['emma.smit@gingergold.nl', 1, [{ product_id: shot.id, qty: 6 }], 'actief', null, 'SEPA-incasso'],
    ['thomas.bos@gingergold.nl', 4, [{ product_id: fles.id, qty: 2 }, { product_id: shot.id, qty: 3 }], 'actief', null, 'Creditcard'],
    ['sophie.jansen@gingergold.nl', 2, [{ product_id: fles.id, qty: 2 }], 'actief', null, 'SEPA-incasso'],
    ['daan.meijer@gingergold.nl', 3, [{ product_id: fles.id, qty: 1 }], 'gepauzeerd', T.addDays(T.today(), 35), 'SEPA-incasso'],
  ];
  const ins = db.prepare(`INSERT INTO subscriptions (customer_id, status, frequency_weeks, next_delivery, pause_until, items, stripe_payment_method, payment_label, created_at)
    VALUES (?,?,?,?,?,?,'proefdata',?,?)`);
  db.transaction(() => {
    plan.forEach(([email, w, its, status, until, label], i) => {
      const c = db.prepare('SELECT id FROM customers WHERE email = ?').get(email);
      if (!c) return;
      ins.run(c.id, status, w, status === 'actief' ? next : null, until, JSON.stringify(its), label, T.addDays(T.today(), -18 + i * 3) + ' 12:00:00');
    });
    settings.set('proefdata_abos', true);
  })();
}

function testIds() {
  const ids = new Set(settings.get('proefklant_ids') || []);
  db.prepare("SELECT id FROM customers WHERE email LIKE 'proef%@gingergold.nl'").all().forEach((r) => ids.add(r.id));
  return [...ids];
}
function verwijder() {
  const ids = testIds();
  if (!ids.length) return;
  const q = ids.map(() => '?').join(',');
  db.transaction(() => {
    db.prepare(`DELETE FROM invoices WHERE order_id IN (SELECT id FROM orders WHERE customer_id IN (${q}))`).run(...ids);
    db.prepare(`DELETE FROM order_items WHERE order_id IN (SELECT id FROM orders WHERE customer_id IN (${q}))`).run(...ids);
    db.prepare(`DELETE FROM orders WHERE customer_id IN (${q})`).run(...ids);
    db.prepare(`DELETE FROM subscription_events WHERE subscription_id IN (SELECT id FROM subscriptions WHERE customer_id IN (${q}))`).run(...ids);
    db.prepare(`DELETE FROM subscriptions WHERE customer_id IN (${q})`).run(...ids);
    db.prepare(`DELETE FROM rewards WHERE customer_id IN (${q})`).run(...ids);
    db.prepare(`DELETE FROM payouts WHERE customer_id IN (${q})`).run(...ids);
    db.prepare(`DELETE FROM referrals WHERE referrer_customer_id IN (${q}) OR referred_customer_id IN (${q})`).run(...ids, ...ids);
    db.prepare(`DELETE FROM order_ip_log WHERE customer_id IN (${q})`).run(...ids);
    db.prepare(`DELETE FROM customer_ip_log WHERE customer_id IN (${q})`).run(...ids);
    db.prepare(`DELETE FROM customers WHERE id IN (${q})`).run(...ids);
    settings.set('proefklant_ids', []);
  })();
}
// Frank (9 dec): "overal test weghalen". Proefklanten krijgen gewone namen, adressen en e-mails (op @gingergold.nl, dus nooit post
// naar een echt iemand). Intern onthouden we hun klant-id's in 'proefklant_ids', zodat alles in één keer weg kan.
function zonderTest() {
  if (settings.get('proefdata_zonder_test')) return;
  const rows = db.prepare("SELECT id, email, first_name, last_name FROM customers WHERE email LIKE 'proef%@gingergold.nl'").all();
  if (!rows.length) return;
  const ids = testIds();
  const upC = db.prepare(`UPDATE customers SET email = ?, first_name = ?, last_name = ?, street = 'Dorpsstraat', how_found = NULL, notes = NULL, source = NULL WHERE id = ?`);
  const upO = db.prepare(`UPDATE orders SET email = ?, first_name = ?, last_name = ?, street = 'Dorpsstraat', payment_method = 'iDEAL', notes = NULL, source = NULL WHERE customer_id = ?`);
  db.transaction(() => {
    settings.set('proefklant_ids', ids);
    for (const c of rows) {
      const [fn, ln] = c.email === EMAIL ? ['Marieke', 'van Dijk'] : [c.first_name, String(c.last_name || '').replace(/\s*\(TEST\)\s*/g, '').trim()];
      const mail = `${fn}.${ln}`.toLowerCase().replace(/[^a-z.]/g, '') + '@gingergold.nl';
      upC.run(mail, fn, ln, c.id);
      upO.run(mail, fn, ln, c.id);
    }
    settings.set('proefdata_zonder_test', true);
  })();
}
// Frank (9 dec): geen "TEST-" voor de nummers. Proefbestellingen krijgen gewone nummers (260001 …) op volgorde van betaling;
// ze blijven herkenbaar aan source = 'test' en de proefklant-e-mailadressen, zodat ze in één keer weg kunnen.
function renumber() {
  const rows = db.prepare("SELECT id FROM orders WHERE number LIKE 'TEST-%' ORDER BY paid_at, id").all();
  if (!rows.length) return;
  const yy = T.today().slice(2, 4);
  const taken = db.prepare("SELECT COUNT(*) n FROM orders WHERE number LIKE ? OR number LIKE 'GG%'").get(`${yy}%`).n;
  if (taken) return; // er zijn al echte nummers: niet door elkaar heen nummeren
  const up = db.prepare('UPDATE orders SET number = ? WHERE id = ?');
  db.transaction(() => rows.forEach((r, i) => up.run(`${yy}${String(i + 1).padStart(4, '0')}`, r.id)))();
}

// Leverdag bij een betaaldatum: eerstvolgende woensdag waarvan de besteltermijn nog niet voorbij is.
function deliveryFor(paidDate) {
  let d = T.addDays(paidDate, 2);
  while (T.weekday(d) !== 3) d = T.addDays(d, 1);
  return d;
}
// Extra proefbestellingen: elke dag van de laatste 20 dagen 0-4 willekeurige bestellingen (TEST, geen facturen).
function moreTestOrders() {
  if (settings.get('proefdata_20dagen')) return;
  const ps = pricing.products(); const fles = ps.find((p) => p.kind === 'fles'); const shot = ps.find((p) => p.kind === 'shot');
  if (!fles || !shot) return;
  let seed = 20261209; const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
  const today = T.today();
  const custIds = NAMES.map(([fn, ln, city], i) => {
    const email = `proef${i + 2}@gingergold.nl`;
    const c = db.prepare('SELECT id FROM customers WHERE email = ?').get(email);
    return c ? c.id : db.prepare('INSERT INTO customers (email, first_name, last_name, city, postcode, street, house_number, how_found, notes, created_at) VALUES (?,?,?,?,?,?,?,?,?,?)')
      .run(email, fn, ln + ' (TEST)', city, '3741 AA', 'Teststraat', String(i + 2), 'Test', 'Proefklant om de admin te testen. Niet echt.', T.addDays(today, -21) + ' 10:00:00').lastInsertRowid;
  });
  const seen = new Set([db.prepare('SELECT id FROM customers WHERE email = ?').get(EMAIL)?.id]);
  let n = Number((db.prepare("SELECT number FROM orders WHERE number LIKE 'TEST-%' ORDER BY id DESC LIMIT 1").get() || { number: 'TEST-0001' }).number.split('-')[1]);
  const ins = db.prepare(`INSERT INTO orders (number, customer_id, type, status, delivery_date, email, first_name, last_name, street, house_number, postcode, city,
    subtotal_cents, list_total_cents, discount_cents, shipping_cents, total_cents, vat_cents, carrier, payment_method, paid_at, shipped_at, is_first_order, guest, notes, source, created_at)
    VALUES (?,?,'los',?,?,?,?,?,'Teststraat','1','3741 AA',?,?,?,0,?,?,?,?,'Test (niet betaald)',?,?,?,1,'TESTBESTELLING, niet leveren','test',?)`);
  const item = db.prepare('INSERT INTO order_items (order_id, product_id, name, kind, qty, unit_cents, list_unit_cents) VALUES (?,?,?,?,?,?,?)');
  db.transaction(() => {
    for (let k = 20; k >= 1; k--) {
      const day = T.addDays(today, -k);
      const count = Math.floor(rnd() * 5);
      for (let j = 0; j < count; j++) {
        const ci = Math.floor(rnd() * custIds.length); const cid = custIds[ci]; const [fn, ln, city] = NAMES[ci];
        const items = [{ product_id: fles.id, qty: 1 + Math.floor(rnd() * 4) }];
        if (rnd() < 0.35) items.push({ product_id: shot.id, qty: rnd() < 0.5 ? 3 : 6 });
        const q = pricing.quote(items);
        const del = deliveryFor(day);
        const time = `${String(8 + Math.floor(rnd() * 13)).padStart(2, '0')}:${String(Math.floor(rnd() * 60)).padStart(2, '0')}:00`;
        const first = seen.has(cid) ? 0 : 1; seen.add(cid);
        const shipped = del < today;
        const oid = ins.run(`TEST-${String(++n).padStart(4, '0')}`, cid, shipped ? 'verzonden' : 'betaald', del, `proef${ci + 2}@gingergold.nl`, fn, ln + ' (TEST)', city,
          q.subtotal_cents, q.subtotal_cents, q.shipping_cents, q.total_cents, q.vat_cents, q.carrier, `${day} ${time}`, shipped ? `${del} 09:00:00` : null, first, `${day} ${time}`).lastInsertRowid;
        for (const l of q.lines) item.run(oid, l.product_id, l.name, l.kind, l.qty, l.unit_cents, l.list_unit_cents);
      }
    }
    settings.set('proefdata_20dagen', true);
  })();
}
// Extra voorbeeldbestelling (Frank 10 dec): nieuwe klant, 3 flessen, besteld vandaag. Hoort bij de voorbeelddata (geen mail, geen factuur).
function proefBestelling1012() {
  if (settings.get('proefdata_bestelling_1012')) return;
  const fles = pricing.products().find((p) => p.kind === 'fles');
  if (!fles) return;
  const email = 'lisa.devries@gingergold.nl';
  db.transaction(() => {
    let c = db.prepare('SELECT id FROM customers WHERE email = ?').get(email);
    if (!c) c = { id: db.prepare(`INSERT INTO customers (email, first_name, last_name, street, house_number, postcode, city) VALUES (?,?,?,?,?,?,?)`)
      .run(email, 'Lisa', 'de Vries', 'Dorpsstraat', '12', '3741 AA', 'Baarn').lastInsertRowid };
    settings.set('proefklant_ids', [...new Set([...(settings.get('proefklant_ids') || []), c.id])]);
    const q = pricing.quote([{ product_id: fles.id, qty: 3 }]);
    const del = require('./delivery').firstOpenDay({ need: 3 }).date || settings.get('first_delivery_date');
    const oid = db.prepare(`INSERT INTO orders (number, customer_id, type, status, delivery_date, email, first_name, last_name, street, house_number, postcode, city,
      subtotal_cents, list_total_cents, discount_cents, shipping_cents, total_cents, vat_cents, carrier, payment_method, paid_at, is_first_order, created_at)
      VALUES (?,?,'los','betaald',?,?,'Lisa','de Vries','Dorpsstraat','12','3741 AA','Baarn',?,?,?,?,?,?,?,'iDEAL',CURRENT_TIMESTAMP,1,CURRENT_TIMESTAMP)`)
      .run(require('./orders').nextOrderNumber(), c.id, del, email, q.subtotal_cents, q.list_total_cents, q.discount_cents, q.shipping_cents, q.total_cents, q.vat_cents, q.carrier).lastInsertRowid;
    const item = db.prepare('INSERT INTO order_items (order_id, product_id, name, kind, qty, unit_cents, list_unit_cents) VALUES (?,?,?,?,?,?,?)');
    for (const l of q.lines) item.run(oid, l.product_id, l.name, l.kind, l.qty, l.unit_cents, l.list_unit_cents);
    settings.set('proefdata_bestelling_1012', true);
  })();
}
module.exports = { run };

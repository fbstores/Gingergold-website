// Eenmalige proefklant op de live site (Frank, 9 dec 2026): 1 fles 300 ml, betaald op 8 dec.
// Duidelijk gemarkeerd als TEST, zonder factuur en zonder bestelnummer uit de echte reeks.
// Verwijderen: zet PROEFKLANT_VERWIJDEREN = true en zet de code live.
const db = require('./db');
const settings = require('./settings');
const pricing = require('./pricing');

const EMAIL = 'proefklant@gingergold.nl';
const PROEFKLANT_VERWIJDEREN = false;   // true = alle proefklanten (proef*@gingergold.nl) en TEST-bestellingen weg
const T = require('./time');
const NAMES = [['Anna', 'de Boer', 'Baarn'], ['Pieter', 'Visser', 'Hilversum'], ['Sophie', 'Jansen', 'Amersfoort'], ['Lucas', 'Bakker', 'Soest'],
  ['Emma', 'Smit', 'Utrecht'], ['Daan', 'Meijer', 'Zeist'], ['Julia', 'Mulder', 'Bussum'], ['Thomas', 'Bos', 'Laren']];

function run() {
  if (process.env.NODE_ENV !== 'production') return;
  if (PROEFKLANT_VERWIJDEREN) {
    db.prepare("DELETE FROM orders WHERE source = 'test' AND customer_id IN (SELECT id FROM customers WHERE email LIKE 'proef%@gingergold.nl')").run();
    db.prepare("DELETE FROM customers WHERE email LIKE 'proef%@gingergold.nl'").run();
    return;
  }
  if (settings.get('proefklant_2026_12_08')) { moreTestOrders(); renumber(); return; }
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
      ?, ?, 0, ?, ?, ?, 'Trunkrs', 'Test (niet betaald)', '2026-12-08 13:05:00', 1, 1, 'TESTBESTELLING, niet leveren', 'test', '2026-12-08 13:00:00')`)
      .run(c.id, EMAIL, unit, unit, ship, total, Math.round(total - total / 1.09)).lastInsertRowid;
    db.prepare('INSERT INTO order_items (order_id, product_id, name, kind, qty, unit_cents, list_unit_cents) VALUES (?,?,?,?,1,?,?)').run(oid, fles.id, fles.name, 'fles', unit, unit);
    settings.set('proefklant_2026_12_08', true);
  })();
  moreTestOrders();
  renumber();
}
// Frank (9 dec): geen "TEST-" voor de nummers. Proefbestellingen krijgen gewone nummers (GG2026-00001 …) op volgorde van betaling;
// ze blijven herkenbaar aan source = 'test' en de proefklant-e-mailadressen, zodat ze in één keer weg kunnen.
function renumber() {
  const rows = db.prepare("SELECT id FROM orders WHERE number LIKE 'TEST-%' ORDER BY paid_at, id").all();
  if (!rows.length) return;
  const year = T.today().slice(0, 4);
  const taken = db.prepare("SELECT COUNT(*) n FROM orders WHERE number LIKE ?").get(`GG${year}-%`).n;
  if (taken) return; // er zijn al echte nummers: niet door elkaar heen nummeren
  const up = db.prepare('UPDATE orders SET number = ? WHERE id = ?');
  db.transaction(() => rows.forEach((r, i) => up.run(`GG${year}-${String(i + 1).padStart(5, '0')}`, r.id)))();
}

// Leverdag bij een betaaldatum: eerstvolgende woensdag waarvan de besteltermijn (maandag) nog niet voorbij is.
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
module.exports = { run };

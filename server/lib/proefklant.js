// Eenmalige proefklant op de live site (Frank, 9 dec 2026): 1 fles 300 ml, betaald op 8 dec.
// Duidelijk gemarkeerd als TEST, zonder factuur en zonder bestelnummer uit de echte reeks.
// Verwijderen: zet PROEFKLANT_VERWIJDEREN = true en zet de code live.
const db = require('./db');
const settings = require('./settings');
const pricing = require('./pricing');

const EMAIL = 'proefklant@gingergold.nl';
const PROEFKLANT_VERWIJDEREN = false;

function run() {
  if (process.env.NODE_ENV !== 'production') return;
  if (PROEFKLANT_VERWIJDEREN) {
    const c = db.prepare('SELECT id FROM customers WHERE email = ?').get(EMAIL);
    if (c) {
      db.prepare("DELETE FROM orders WHERE customer_id = ? AND number LIKE 'TEST-%'").run(c.id);
      db.prepare('DELETE FROM customers WHERE id = ?').run(c.id);
    }
    return;
  }
  if (settings.get('proefklant_2026_12_08')) return;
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
}
module.exports = { run };

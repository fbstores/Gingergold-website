// Prijsberekening met staffelkorting (per bestelling of per abonnementslevering).
const db = require('./db');
const settings = require('./settings');

function products(activeOnly = true) {
  return db.prepare(`SELECT * FROM products ${activeOnly ? 'WHERE active = 1' : ''} ORDER BY sort`).all()
    .map((p) => ({ ...p, tiers: JSON.parse(p.tiers) }));
}
function product(id) {
  const p = db.prepare('SELECT * FROM products WHERE id = ?').get(id);
  return p ? { ...p, tiers: JSON.parse(p.tiers) } : null;
}
function tierFor(p, qty) {
  let t = p.tiers[0];
  for (const x of p.tiers) if (qty >= x.min) t = x;
  return t;
}
function unitPrice(p, qty, subscription = false) {
  const t = tierFor(p, qty);
  return subscription ? t.sub_price : t.price;
}

// items: [{product_id, qty}] -> volledige berekening
function quote(items, { subscription = false, freeShot = false, freeBottles = 0, korting = null } = {}) {
  const lines = [];
  const errors = [];
  for (const it of items) {
    const qty = Math.max(0, Math.floor(Number(it.qty) || 0));
    if (!qty) continue;
    const p = product(it.product_id);
    if (!p || !p.active) continue;
    if (qty < p.min_qty) errors.push(`${p.name}: minimaal ${p.min_qty} stuks.`);
    const unit = unitPrice(p, qty, subscription);
    const list = p.tiers[0].price;
    lines.push({ product_id: p.id, name: p.name, kind: p.kind, qty, unit_cents: unit, list_unit_cents: list,
      total_cents: unit * qty, vat_rate: p.vat_rate, bottle_equiv: p.bottle_equiv * qty, free_reason: null });
  }
  // Persoonlijke korting (kortingen.js): verlaagt de stukprijs, zodat factuur en betaling vanzelf kloppen.
  let applied = null, kortingNote = null;
  if (korting && lines.length) {
    const before = lines.reduce((s, l) => s + l.total_cents, 0);
    if (before >= korting.min_cents) {
      // Frank 10 dec: alle kortingen samen (staffel, abonnement, persoonlijk) nooit meer dan max_korting_pct van de normale prijs.
      const max = settings.get('max_korting_pct');
      for (const l of lines) {
        const floor = Math.ceil(l.list_unit_cents * (100 - max) / 100);
        l.unit_cents = Math.max(Math.min(l.unit_cents, floor), Math.round(l.unit_cents * (100 - korting.percent) / 100));
        l.total_cents = l.unit_cents * l.qty;
      }
      const cents = before - lines.reduce((s, l) => s + l.total_cents, 0);
      applied = cents > 0 ? { id: korting.id, code: korting.code, percent: korting.percent, min_cents: korting.min_cents, cents, capped: lines.some((l) => l.unit_cents === Math.ceil(l.list_unit_cents * (100 - max) / 100)) } : null;
    } else kortingNote = { code: korting.code, percent: korting.percent, min_cents: korting.min_cents, short_cents: korting.min_cents - before };
  }
  if (freeShot && lines.length) {
    const shot = products().find((p) => p.kind === 'shot');
    if (shot) lines.push({ product_id: shot.id, name: shot.name + ' (gratis, bedankt voor je account)', kind: 'shot', qty: 1,
      unit_cents: 0, list_unit_cents: shot.tiers[0].price, total_cents: 0, vat_rate: shot.vat_rate, bottle_equiv: shot.bottle_equiv, free_reason: 'account' });
  }
  // Breng een vriend: gratis flessen, alleen naast minimaal één betaald product.
  if (freeBottles > 0 && lines.some((l) => l.unit_cents > 0)) {
    const fles = products().find((p) => p.kind === 'fles');
    if (fles) lines.push({ product_id: fles.id, name: fles.name + ' (gratis, bedankt voor het aanbrengen!)', kind: 'fles', qty: freeBottles,
      unit_cents: 0, list_unit_cents: fles.tiers[0].price, total_cents: 0, vat_rate: fles.vat_rate, bottle_equiv: fles.bottle_equiv * freeBottles, free_reason: 'beloning' });
  }
  const subtotal = lines.reduce((s, l) => s + l.total_cents, 0);
  const listTotal = lines.filter((l) => !l.free_reason).reduce((s, l) => s + l.list_unit_cents * l.qty, 0); // gratis producten tellen niet als korting
  const shipping = lines.length ? shippingFor(lines) : { cents: 0, carrier: null };
  const total = subtotal + shipping.cents;
  const rate = settings.get('vat_rate');
  const vat = Math.round(total - total / (1 + rate / 100));
  const bottles = lines.filter((l) => l.kind === 'fles').reduce((s, l) => s + l.qty, 0);
  const shots = lines.filter((l) => l.kind === 'shot').reduce((s, l) => s + l.qty, 0);
  return { lines, errors, subtotal_cents: subtotal, list_total_cents: listTotal, discount_cents: listTotal - subtotal,
    shipping_cents: shipping.cents, carrier: shipping.carrier, total_cents: total, vat_cents: vat, vat_rate: rate,
    bottles, shots, equiv: lines.reduce((s, l) => s + l.bottle_equiv, 0), korting: applied, korting_open: kortingNote };
}

function shippingFor(lines) {
  const bottles = lines.filter((l) => l.kind === 'fles').reduce((s, l) => s + l.qty, 0);
  const shots = lines.filter((l) => l.kind === 'shot').reduce((s, l) => s + l.qty, 0);
  if (!bottles && shots <= settings.get('shipping_shots_max')) return { cents: settings.get('shipping_shots_cents'), carrier: 'PostNL' };
  return { cents: settings.get('shipping_cents'), carrier: settings.get('carrier_bottles') || 'PostNL' };
}

module.exports = { products, product, tierFor, unitPrice, quote };

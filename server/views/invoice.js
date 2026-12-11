// Factuur als printbare pagina (opslaan als pdf via de browser: Afdrukken > Opslaan als pdf).
const { html, raw, euro } = require('../lib/html');
const T = require('../lib/time');
const settings = require('../lib/settings');

function invoice({ inv, order, items }) {
  const s = settings.all();
  const sign = inv.type === 'creditfactuur' ? -1 : 1;
  const rate = s.vat_rate;
  const total = inv.total_cents;
  const vat = inv.vat_cents;
  return String(html`<!doctype html><html lang="nl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${inv.type === 'creditfactuur' ? 'Creditfactuur' : 'Factuur'} ${inv.number} · Ginger Gold</title>
<style>
@font-face { font-family: "Playfair Display"; src: url(/fonts/PlayfairDisplay.ttf); font-weight: 400 900; }
@font-face { font-family: "Montserrat"; src: url(/fonts/Montserrat.ttf); font-weight: 100 900; }
body { font-family: Montserrat, Arial, sans-serif; color: #1a1a1a; max-width: 760px; margin: 0 auto; padding: 40px 24px; font-size: 14px; }
h1 { font-family: "Playfair Display", Georgia, serif; color: #0f2a20; margin: 0; font-size: 32px; }
.top { display: flex; justify-content: space-between; gap: 24px; align-items: flex-start; border-bottom: 2px solid #b8903a; padding-bottom: 16px; margin-bottom: 24px; }
table { width: 100%; border-collapse: collapse; margin: 24px 0; }
th { text-align: left; font-size: 11px; text-transform: uppercase; letter-spacing: .08em; color: #666; border-bottom: 1px solid #ccc; padding: 6px 4px; }
td { padding: 8px 4px; border-bottom: 1px solid #eee; } td.r, th.r { text-align: right; }
.tot td { border: 0; padding: 4px; } .tot .big td { font-weight: 700; font-size: 16px; border-top: 2px solid #0f2a20; padding-top: 8px; }
.muted { color: #666; font-size: 12px; }
.print { margin-top: 24px; } @media print { .print { display: none; } body { padding: 0; } }
</style></head><body>
<div class="top">
  <div><h1>Ginger Gold</h1><div class="muted">${s.company_line}<br>${s.address}<br>KvK ${s.kvk} · btw ${s.btw}<br>${s.contact_email}</div></div>
  <div style="text-align:right"><b style="font-size:18px">${inv.type === 'creditfactuur' ? 'Creditfactuur' : 'Factuur'}</b><br>Nummer: ${inv.number}<br>Datum: ${T.niceDateTime(inv.issued_at).split(' ').slice(0, 3).join(' ')}<br>Bestelling: ${order.number}<br>Leverdatum: ${T.nice(order.delivery_date, false)}</div>
</div>
<div><b>${order.company || `${order.first_name} ${order.last_name}`}</b><br>${order.company ? html`t.a.v. ${order.first_name} ${order.last_name}<br>` : ''}${order.street} ${order.house_number}<br>${order.postcode} ${order.city}<br>${order.vat_number ? html`Btw-nummer: ${order.vat_number}<br>` : ''}${order.email}</div>
<table>
  <thead><tr><th>Omschrijving</th><th class="r">Aantal</th><th class="r">Prijs</th><th class="r">Totaal</th></tr></thead>
  <tbody>
  ${items.map((i) => html`<tr><td>${i.name}${i.free_reason ? ' (gratis)' : ''}</td><td class="r">${i.qty}</td><td class="r">${euro(sign * i.unit_cents)}</td><td class="r">${euro(sign * i.unit_cents * i.qty)}</td></tr>`)}
  <tr><td>Verzendkosten</td><td class="r">1</td><td class="r">${euro(sign * order.shipping_cents)}</td><td class="r">${euro(sign * order.shipping_cents)}</td></tr>
  </tbody>
</table>
<table class="tot">
  ${order.discount_cents ? html`<tr><td>Waarvan korting (staffel${order.type === 'abonnement' ? ' en abonnement' : ''}${order.korting_cents ? ' en persoonlijke korting' : ''})</td><td class="r">${euro(order.discount_cents)}</td></tr>` : ''}
  <tr><td>Totaal excl. btw</td><td class="r">${euro(sign * (total - vat))}</td></tr>
  <tr><td>Btw ${rate}%</td><td class="r">${euro(sign * vat)}</td></tr>
  <tr class="big"><td>Totaal incl. btw</td><td class="r">${euro(sign * total)}</td></tr>
</table>
<p class="muted">${order.paid_at ? `Betaald via ${order.payment_method || 'iDEAL'}${order.stripe_payment_intent ? ` (referentie ${order.stripe_payment_intent})` : ''}.` : 'Nog niet betaald.'}</p>
<button class="print" onclick="window.print()">Afdrukken of opslaan als pdf</button>
</body></html>`);
}
module.exports = { invoice };

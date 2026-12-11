// Bestellen, winkelmand, afrekenen en bedankpagina.
const { html, raw, euro } = require('../lib/html');
const T = require('../lib/time');
const settings = require('../lib/settings');
const delivery = require('../lib/delivery');
const pricing = require('../lib/pricing');
const { bottle } = require('./bottle');
const { nextDeliveryBox } = require('./pages');

function tierTable(p, qty = 0, sub = false) {
  const rows = p.tiers.map((t, i) => {
    const to = p.tiers[i + 1] ? p.tiers[i + 1].min - 1 : null;
    return { ...t, label: to ? `${t.min}–${to}` : `${t.min}+` };
  });
  const active = pricing.tierFor(p, qty);
  return html`<table class="tiers" data-tiers>
    <thead><tr><th>Aantal</th><th>Los</th><th>Abonnement</th></tr></thead>
    <tbody>${rows.map((r) => html`<tr data-min="${r.min}" class="${qty && r.min === active.min ? 'on' : ''}"><td>${r.label}</td><td>${euro(r.price)}</td><td>${euro(r.sub_price)}</td></tr>`)}</tbody>
  </table>`;
}

function qtyInput(p, value, name) {
  return html`<div class="qty" data-qty>
    <button type="button" data-step="-1" aria-label="Eén minder">−</button>
    <input type="number" inputmode="numeric" name="${name}" value="${value}" min="0" max="500" aria-label="Aantal ${p.name}">
    <button type="button" data-step="1" aria-label="Eén meer">+</button>
  </div>`;
}

function productBlock(p, qty, { sub = false, name = `qty_${p.id}` } = {}) {
  return html`<div class="product" data-product="${p.id}" data-min="${p.min_qty}" data-tiers='${JSON.stringify(p.tiers)}' data-sub="${sub ? 1 : 0}">
    <div class="pic">${bottle(p.kind)}</div>
    <div>
      <h3>${p.name}</h3>
      <p class="muted small">${p.description}${p.min_qty > 1 ? ` Minimaal ${p.min_qty} stuks, daarna elk aantal.` : ''}</p>
      ${tierTable(p, qty, sub)}
      ${qtyInput(p, qty, name)}
      <p class="line-total" data-line></p>
    </div>
  </div>`;
}

function orderPage(req, { cart = {}, error = null } = {}) {
  const ps = pricing.products();
  const b = delivery.bannerInfo();
  return html`
<section class="page-head"><div class="wrap narrow">
  <p class="eyebrow">Bestellen</p>
  <h1>Kies je <span class="gold">flessen en shots</span></h1>
  <p class="muted">Prijzen inclusief btw. Hoe meer je bestelt, hoe lager de prijs per stuk.</p>
  ${nextDeliveryBox()}
</div></section>
<section class="section tight">
  <form class="wrap" method="post" action="/winkelmand" id="orderform">
    <input type="hidden" name="_csrf" value="${req.session.csrf}">
    ${error ? html`<div class="alert error">${error}</div>` : ''}
    ${!b.orderingOpen ? html`<div class="alert">We zijn nog niet begonnen met leveren. <a href="/#wachtlijst">Zet je op de wachtlijst</a>, dan hoor je het als eerste.</div>` : ''}
    <div class="products">${ps.map((p) => productBlock(p, cart[p.id] || 0))}</div>
    <p class="small muted center" style="margin-top:24px" data-freshnote hidden>Houdbaar tot 31 dagen na productie. Drink je minder? <a href="/abonnement">Kies een abonnement</a>, dan krijg je steeds vers.</p>
    <p class="center" style="margin-top:12px"><a href="/abonnement">Liever elke paar weken vers? Met een abonnement krijg je 10% extra korting.</a></p>
    <div class="sticky-bar">
      <div class="wrap">
        <div><div class="small muted">Totaal excl. verzending</div><div class="total" data-total>€0,00</div><div class="save" data-save hidden></div></div>
        <button class="btn" type="submit" ${b.orderingOpen ? '' : raw('disabled')}>Naar winkelmand</button>
      </div>
    </div>
  </form>
</section>`;
}

function summary(q, { deliveryDate, sub = false, frequency = null, editReq = null } = {}) {
  return html`<div class="summary">
    ${q.lines.map((l) => editReq && l.unit_cents ? editLine(editReq, l) : html`<div class="row"><span>${l.qty}× ${l.name}${l.unit_cents && l.unit_cents !== l.list_unit_cents ? html` <span class="muted small">à ${euro(l.unit_cents)}</span>` : ''}</span><span>${l.unit_cents ? euro(l.total_cents) : 'gratis'}</span></div>`)}
    ${q.discount_cents - (q.korting ? q.korting.cents : 0) > 0 ? html`<div class="row discount"><span>Je bespaart ${sub ? '(staffel + abonnement)' : '(staffelkorting)'}</span><span>${euro(q.discount_cents - (q.korting ? q.korting.cents : 0))}</span></div>` : ''}
    ${q.korting ? html`<div class="row discount"><span>Jouw korting <span class="small">(${q.korting.percent}%, code ${q.korting.code}${q.korting.capped ? html`; samen met de staffelkorting maximaal ${settings.get('max_korting_pct')}%` : ''})</span></span><span style="white-space:nowrap">−${euro(q.korting.cents)}</span></div>` : ''}
    ${q.korting_open ? html`<div class="row small" style="color:var(--gold-hi)"><span>Nog ${euro(q.korting_open.short_cents)} erbij, dan krijg je ${q.korting_open.percent}% korting (code ${q.korting_open.code})</span><span></span></div>` : ''}
    <div class="row"><span>Verzendkosten <span class="muted small">(${q.carrier})</span></span><span>${euro(q.shipping_cents)}</span></div>
    <div class="row total"><span>Totaal${sub ? ' per levering' : ''}</span><span>${euro(q.total_cents)}</span></div>
    <div class="row small muted"><span>Waarvan btw (${q.vat_rate}%)</span><span>${euro(q.vat_cents)}</span></div>
    ${deliveryDate ? html`<div class="row" style="margin-top:12px;border-top:1px solid var(--ink-line);padding-top:12px"><span>Verzenddag</span><span class="gold" style="font-weight:600">${T.nice(deliveryDate)}</span></div>` : ''}
    ${frequency ? html`<div class="row"><span>Daarna</span><span>${frequency === 1 ? 'elke week' : `elke ${frequency} weken`}</span></div>` : ''}
  </div>`;
}

// Kortingscode invullen (winkelmand). Een persoonlijke korting op je e-mailadres gaat vanzelf.
function kortingForm(req, q) {
  const msg = req.query.korting === 'onbekend' ? 'Deze kortingscode kennen we niet (of hij is verlopen).' : '';
  return html`<form class="korting-form" method="post" action="/winkelmand/korting" style="display:flex;gap:8px;align-items:flex-end;margin-top:14px">
    <input type="hidden" name="_csrf" value="${req.session.csrf}">
    <label class="f" style="flex:1;margin:0">Kortingscode <span class="opt">(optioneel)</span><input type="text" name="korting_code" value="${req.session.kortingCode || ''}" autocomplete="off" style="text-transform:uppercase"></label>
    <button class="btn ghost" type="submit">Toepassen</button>
  </form>${msg ? html`<p class="small" style="color:#e9a39b;margin:6px 0 0">${msg}</p>` : ''}`;
}

// Winkelmand (Frank 11 dec): aantal −/+ en prullenbak in dezelfde regel, zoals bij de meeste webshops.
function editLine(req, l) {
  const f = (qty, label, text, cls) => html`<form method="post" action="/winkelmand/aantal" class="ce-f"><input type="hidden" name="_csrf" value="${req.session.csrf}"><input type="hidden" name="product_id" value="${l.product_id}"><input type="hidden" name="qty" value="${qty}"><button type="submit" class="${cls}" aria-label="${label}" title="${label}">${text}</button></form>`;
  const trash = raw('<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3"/></svg>');
  return html`<div class="row cline">
    <div class="cl-main"><span class="cl-name">${l.name}</span><span class="muted small">${euro(l.unit_cents)} per stuk</span></div>
    <div class="cl-qty">${f(l.qty - 1, `Eén ${l.name} minder`, '−', 'ce-b')}<b>${l.qty}</b>${f(l.qty + 1, `Eén ${l.name} meer`, '+', 'ce-b')}${f(0, `${l.name} verwijderen`, trash, 'ce-del')}</div>
    <span class="cl-tot">${euro(l.total_cents)}</span>
  </div>`;
}

function cartPage(req, { q, next, error }) {
  return html`
<section class="page-head"><div class="wrap narrow"><p class="eyebrow">Winkelmand</p><h1>Je bestelling</h1></div></section>
<section class="section tight"><div class="wrap narrow">
  ${error ? html`<div class="alert error">${error}</div>` : ''}
  ${!q.lines.length ? html`<div class="card center"><p>Je winkelmand is nog leeg.</p><a class="btn" href="/bestellen">Kies je flessen en shots</a></div>` : html`
    ${next.soldOut ? html`<div class="alert">${T.nice(next.soldOut)} is uitverkocht. Je bestelling is voor ${T.nice(next.date)}.</div>` : ''}
    ${!next.date ? html`<div class="alert error">Er is op dit moment geen leverdag met genoeg ruimte voor deze bestelling. Probeer een kleinere bestelling of stuur ons een WhatsApp.</div>` : ''}
    ${summary(q, { deliveryDate: next.date, editReq: req })}
    ${kortingForm(req, q)}
    <p class="small muted" style="margin-top:12px">We persen en versturen op woensdag, zodat alles vers bij je aankomt. Bestellen voor deze leverdag kan tot ${next.cutoff || '-'}.</p>
    <div class="row-actions" style="justify-content:space-between;margin-top:24px">
      <a href="/bestellen">Verder winkelen</a>
      ${next.date ? html`<a class="btn" href="/afrekenen">Afrekenen</a>` : ''}
    </div>`}
</div></section>`;
}

function addressFields(v = {}) {
  return html`
    <div class="two">
      <label class="f">Voornaam<input type="text" name="first_name" required autocomplete="given-name" value="${v.first_name || ''}"></label>
      <label class="f">Achternaam<input type="text" name="last_name" required autocomplete="family-name" value="${v.last_name || ''}"></label>
    </div>
    <div class="three">
      <label class="f">Straat<input type="text" name="street" required autocomplete="address-line1" value="${v.street || ''}"></label>
      <label class="f">Huisnummer<input type="text" name="house_number" required value="${v.house_number || ''}"></label>
      <label class="f">Postcode<input type="text" name="postcode" required autocomplete="postal-code" value="${v.postcode || ''}" pattern="[0-9]{4} ?[A-Za-z]{2}" title="Bijvoorbeeld 3742 AP"></label>
    </div>
    <div class="two">
      <label class="f">Plaats<input type="text" name="city" required autocomplete="address-level2" value="${v.city || ''}"></label>
      <label class="f">Telefoon <span class="opt">(optioneel, voor de bezorger)</span><input type="tel" name="phone" autocomplete="tel" value="${v.phone || ''}"></label>
    </div>`;
}

function checkoutPage(req, { q, next, values = {}, error, customer, refCode = '', showRef = true, rewards = 0, useRewards = true }) {
  const v = { ...(customer || {}), ...values };
  return html`
<section class="page-head"><div class="wrap narrow"><p class="eyebrow">Afrekenen</p><h1>Bijna klaar</h1><p class="muted">Bestellen kan als gast. Een account is niet nodig.</p></div></section>
<section class="section tight"><div class="wrap grid2" style="align-items:start">
  <form class="form" id="checkout" method="post" action="/afrekenen">
    <input type="hidden" name="_csrf" value="${req.session.csrf}">
    ${error ? html`<div class="alert error">${error}</div>` : ''}
    ${req.query.geannuleerd ? html`<div class="alert">De betaling is afgebroken. Je kunt het gewoon opnieuw proberen.</div>` : ''}
    <label class="f">E-mailadres<input type="email" name="email" required autocomplete="email" value="${v.email || ''}"></label>
    ${addressFields(v)}
    <details ${v.company ? raw('open') : ''}><summary class="small" style="cursor:pointer;color:var(--gold-hi)">Bestel je zakelijk? Vul bedrijfsnaam en btw-nummer in</summary>
      <div class="two" style="margin-top:12px">
        <label class="f">Bedrijfsnaam <span class="opt">(optioneel)</span><input type="text" name="company" value="${v.company || ''}"></label>
        <label class="f">Btw-nummer <span class="opt">(optioneel)</span><input type="text" name="vat_number" value="${v.vat_number || ''}"></label>
      </div>
    </details>
    ${rewards ? html`<div class="card" style="padding:14px 16px;margin:14px 0"><label class="check" style="margin:0"><input type="checkbox" name="use_rewards" value="1" ${useRewards ? raw('checked') : ''} onchange="this.form.querySelector('[name=rewards_changed]').value='1';this.form.action='/afrekenen/beloningen';this.form.submit()"> <span>Neem mijn <b>${rewards} gratis ${rewards === 1 ? 'fles' : 'flessen'}</b> mee (bedankt voor het aanbrengen!)</span></label><input type="hidden" name="rewards_changed" value=""></div>` : ''}
    ${showRef ? html`<details ${refCode ? raw('open') : ''}><summary class="small" style="cursor:pointer;color:var(--gold-hi)">Heb je een code van een vriend?</summary>
      <label class="f" style="margin-top:12px">Code van een vriend <span class="opt">(optioneel, alleen bij je eerste bestelling)</span><input type="text" name="referral_code" value="${values.referral_code != null ? values.referral_code : refCode}" autocomplete="off" style="text-transform:uppercase"></label>
    </details>` : ''}
    <details ${values.korting_code || q.korting ? raw('open') : ''}><summary class="small" style="cursor:pointer;color:var(--gold-hi)">Heb je een kortingscode?</summary>
      <label class="f" style="margin-top:12px">Kortingscode <span class="opt">(optioneel)</span><input type="text" name="korting_code" value="${values.korting_code != null ? values.korting_code : (req.session.kortingCode || '')}" autocomplete="off" style="text-transform:uppercase"></label>
    </details>
    <details><summary class="small" style="cursor:pointer;color:var(--gold-hi)">Heb je een campagnecode?</summary>
      <label class="f" style="margin-top:12px">Campagnecode <span class="opt">(geen korting, alleen zodat we weten waar je ons zag)</span><input type="text" name="campaign_code" value="${v.campaign_code || ''}"></label>
    </details>
    <p class="small muted" style="margin:14px 0 4px">Als klant krijg je af en toe (ongeveer eens per maand) nieuws en aanbiedingen van Ginger Gold. Afmelden kan altijd, met één klik onderaan elke nieuwsbrief.</p>
    <label class="check"><input type="checkbox" name="no_newsletter" value="1" ${v.newsletter === 0 ? raw('checked') : ''}> <span>Ik wil geen nieuwsbrief en aanbiedingen ontvangen.</span></label>
    <p class="small muted">Door te bestellen ga je akkoord met de <a href="/algemene-voorwaarden">algemene voorwaarden</a>. Omdat het een vers product is, kun je na levering niet herroepen. Is er iets mis met je levering? Stuur een foto via WhatsApp of e-mail, dan lossen we het op.</p>
    <button class="btn block" type="submit">Betalen · ${euro(q.total_cents)}</button>
    <p class="small muted center">iDEAL, creditcard, Apple Pay, Google Pay of PayPal</p>
  </form>
  <script>(function(){var f=document.getElementById('checkout');if(!f)return;var t;function save(){var d=new URLSearchParams(new FormData(f));d.delete('use_rewards');d.delete('rewards_changed');if(navigator.sendBeacon)navigator.sendBeacon('/afrekenen/onthoud',d);else fetch('/afrekenen/onthoud',{method:'POST',body:d,keepalive:true});}f.addEventListener('input',function(){clearTimeout(t);t=setTimeout(save,600);});f.addEventListener('change',save);window.addEventListener('pagehide',function(e){if(!f.dataset.sent)save();});f.addEventListener('submit',function(){f.dataset.sent=1;});})();</script>
  <div>${summary(q, { deliveryDate: next.date })}</div>
</div></section>`;
}

function thanksPage(req, { order, items, customer }) {
  const hasAccount = customer && customer.password_hash;
  const sources = ['Instagram', 'TikTok', 'Via een vriend', 'Sportschool', 'Winkel', 'Google', 'Anders'];
  return html`
<section class="page-head"><div class="wrap narrow">
  <p class="eyebrow">Bestelling ${order.number}</p>
  <h1>Dank je wel, <span class="gold">${order.first_name}</span>!</h1>
  <p>${order.status === 'betaald' ? html`Je betaling is gelukt. We persen je bestelling vers op <b>${T.nice(order.delivery_date)}</b> en versturen hem dezelfde dag.` : 'We wachten nog op de bevestiging van je betaling. Je krijgt een mail zodra die binnen is.'}</p>
  <p class="muted small">Je krijgt een bevestiging per e-mail op ${order.email}.</p>
</div></section>
<section class="section tight"><div class="wrap narrow stack">
  ${!hasAccount ? html`<div class="card black">
    <h3>Maak met één klik je account aan <span class="gold">en krijg een gratis shot</span></h3>
    <p class="muted">Je gegevens hebben we al. Kies alleen een wachtwoord. Bij je volgende bestelling krijg je een shot cadeau, en je kunt je bestellingen en facturen altijd terugvinden.</p>
    <form class="form" method="post" action="/account/vanuit-bestelling">
      <input type="hidden" name="_csrf" value="${req.session.csrf}"><input type="hidden" name="order" value="${order.id}">
      <label class="f">Kies een wachtwoord <span class="opt">(minimaal 8 tekens)</span><input type="password" name="password" minlength="8" required autocomplete="new-password"></label>
      <button class="btn" type="submit">Account aanmaken</button>
    </form>
  </div>` : ''}
  ${!order.how_found ? html`<form class="card" method="post" action="/bedankt/hoe-gevonden">
    <input type="hidden" name="_csrf" value="${req.session.csrf}"><input type="hidden" name="order" value="${order.id}">
    <h3>Hoe heb je ons gevonden?</h3>
    <p class="muted small">Optioneel, maar het helpt ons enorm.</p>
    <div class="choices">${sources.map((s) => html`<label><input type="radio" name="how_found" value="${s}" required><span>${s}</span></label>`)}</div>
    <label class="f" style="margin-top:12px">Anders, namelijk <span class="opt">(optioneel)</span><input type="text" name="how_found_other"></label>
    <button class="btn small" type="submit" style="margin-top:12px">Versturen</button>
  </form>` : html`<div class="alert ok">Dank je voor je antwoord!</div>`}
  <div class="card">
    <h3>Breng een vriend</h3>
    <p class="muted">Ken je iemand die ook van écht pittig houdt? Geef je persoonlijke code door. Bestelt je vriend voor minimaal €24,95, dan krijg jij een gratis fles.</p>
    <a class="btn small" href="${hasAccount ? '/account/breng-een-vriend' : '/breng-een-vriend'}">${hasAccount ? 'Naar mijn code' : 'Zo werkt het'}</a>
  </div>
</div></section>`;
}

function demoPay(req, { order }) {
  return html`
<section class="page-head"><div class="wrap narrow">
  <p class="eyebrow">Testbetaling</p>
  <h1>Nagebootste betaling</h1>
  <p class="muted">Dit is een nagebootste betaling (testmodus). Hier zou de klant bij ICEPAY met iDEAL betalen. Er wordt niets afgeschreven.</p>
</div></section>
<section class="section tight"><div class="wrap narrow">
  <div class="summary center">
    <p>Bestelling ${order.number}</p>
    <p class="gold" style="font-family:var(--serif);font-size:2rem">${euro(order.total_cents)}</p>
    <form method="post" action="/betalen/demo/${order.id}" class="row-actions" style="justify-content:center">
      <input type="hidden" name="_csrf" value="${req.session.csrf}"><input type="hidden" name="t" value="${req.query.t || ''}">
      <button class="btn" name="result" value="ok">Betaling gelukt</button>
      <button class="btn ghost" name="result" value="cancel">Annuleren</button>
    </form>
  </div>
</div></section>`;
}

module.exports = { orderPage, cartPage, checkoutPage, thanksPage, demoPay, productBlock, summary, addressFields, tierTable };

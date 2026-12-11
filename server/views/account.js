// Abonnement samenstellen en "Mijn account".
const { html, raw, euro } = require('../lib/html');
const T = require('../lib/time');
const delivery = require('../lib/delivery');
const pricing = require('../lib/pricing');
const SUB = require('../lib/subscriptions');
const S = require('./shop');

const csrf = (req) => html`<input type="hidden" name="_csrf" value="${req.session.csrf}">`;
const statusBadge = (st) => {
  const map = { betaald: 'ok', verzonden: 'ok', actief: 'ok', open: '', gepauzeerd: '', mislukt: 'warn', geannuleerd: 'warn', opgezegd: 'warn', terugbetaald: 'warn' };
  return html`<span class="badge ${map[st] || ''}">${st}</span>`;
};

function freqChoices(selected = 2, name = 'frequency') {
  return html`<div class="choices">${SUB.FREQUENCIES.map((f) => html`<label><input type="radio" name="${name}" value="${f}" ${f === Number(selected) ? raw('checked') : ''}><span>${SUB.freqText(f)}</span></label>`)}</div>`;
}

function subscribePage(req, { values = {}, error } = {}) {
  const ps = pricing.products();
  const sel = values.items || {};
  return html`
<section class="page-head"><div class="wrap narrow">
  <p class="eyebrow">Abonnement</p>
  <h1>Altijd vers in huis. <span class="gold">Nergens aan vast.</span></h1>
  <p>10% extra korting op elke levering, bovenop de staffelkorting. Je regelt alles zelf in je account: overslaan, verschuiven, pauzeren of opzeggen, met één klik.</p>
</div></section>
<section class="section tight black"><div class="wrap">
  <div class="grid3">
    <div class="feature"><h3>Overslaan met één klik</h3><p class="muted">Nog genoeg in de koelkast? Sla de volgende levering over.</p></div>
    <div class="feature"><h3>Vakantiestand</h3><p class="muted">Pauzeer van datum tot datum. Daarna gaat je abonnement vanzelf weer door.</p></div>
    <div class="feature"><h3>Direct opzeggen</h3><p class="muted">Eén knop. Kosteloos, zonder minimale looptijd. Geen mailtjes of telefoontjes nodig.</p></div>
  </div>
</div></section>
<section class="section tight">
  <form class="wrap" method="post" action="/abonnement" id="subform">
    ${csrf(req)}
    ${error ? html`<div class="alert error">${error}</div>` : ''}
    ${require('../lib/delivery').orderingOpen() && !require('../lib/payments').recurring ? html`<div class="alert">Abonnementen starten binnenkort. Tot die tijd kun je <a href="/bestellen">los bestellen</a>.</div>` : ''}
    <h2>1. Kies wat je wilt ontvangen</h2>
    <div class="products">${ps.map((p) => S.productBlock(p, sel[p.id] || 0, { sub: true }))}</div>
    <h2 style="margin-top:48px">2. Hoe vaak?</h2>
    ${freqChoices(values.frequency || 2)}
    <p class="small muted" style="margin-top:12px">We persen en versturen op woensdag. Wijzigen kan tot ${require('../lib/delivery').cutoffRule()} voor elke levering. Je eerste levering betaal je met iDEAL; daarna schrijven we elke levering automatisch af.</p>
    <p class="small muted">Voor een abonnement heb je een account nodig. Heb je er nog geen? Die maak je in de volgende stap aan.</p>
    <div class="sticky-bar">
      <div class="wrap">
        <div><div class="small muted">Per levering, excl. verzending</div><div class="total" data-total>€0,00</div><div class="save" data-save hidden></div></div>
        <button class="btn" type="submit">Verder</button>
      </div>
    </div>
  </form>
</section>`;
}

function subscribeConfirm(req, { q, next, frequency, customer, error }) {
  return html`
<section class="page-head"><div class="wrap narrow"><p class="eyebrow">Abonnement</p><h1>Controleer je abonnement</h1></div></section>
<section class="section tight"><div class="wrap grid2" style="align-items:start">
  <form class="form" method="post" action="/abonnement/bevestigen">
    ${csrf(req)}
    ${error ? html`<div class="alert error">${error}</div>` : ''}
    <h3>Bezorgadres</h3>
    <label class="f">E-mailadres<input type="email" value="${customer.email}" disabled></label>
    ${S.addressFields(customer)}
    <label class="check"><input type="checkbox" name="newsletter" value="1" ${customer.newsletter ? raw('checked') : ''}> <span>Ja, ik wil nieuws van Ginger Gold ontvangen (ongeveer eens per maand).</span></label>
    <p class="small muted">Je betaalt nu de eerste levering. Je geeft ons toestemming om de volgende leveringen automatisch af te schrijven, steeds na de wijzigingstermijn. Opzeggen kan altijd, direct en kosteloos.</p>
    <button class="btn block" type="submit">Betalen en starten · ${euro(q.total_cents)}</button>
  </form>
  <div>${S.summary(q, { deliveryDate: next.date, sub: true, frequency })}</div>
</div></section>`;
}

function authPage(req, { error, mode = 'login', next = '', email = '' } = {}) {
  return html`
<section class="page-head"><div class="wrap narrow"><p class="eyebrow">Mijn account</p><h1>${mode === 'register' ? 'Account aanmaken' : 'Inloggen'}</h1>
${next === '/abonnement/bevestigen' ? html`<p class="muted">Voor een abonnement heb je een account nodig, zodat je alles zelf kunt regelen.</p>` : ''}</div></section>
<section class="section tight"><div class="wrap grid2" style="align-items:start">
  <form class="form card" method="post" action="/account/inloggen">
    ${csrf(req)}<input type="hidden" name="next" value="${next}">
    <h3>Inloggen</h3>
    ${error && mode === 'login' ? html`<div class="alert error">${error}</div>` : ''}
    <label class="f">E-mailadres<input type="email" name="email" required autocomplete="email" value="${email}"></label>
    <label class="f">Wachtwoord<input type="password" name="password" required autocomplete="current-password"></label>
    <button class="btn" type="submit">Inloggen</button>
    <a class="small" href="/account/wachtwoord-vergeten">Wachtwoord vergeten?</a>
  </form>
  <form class="form card black" method="post" action="/account/registreren">
    ${csrf(req)}<input type="hidden" name="next" value="${next}">
    <h3>Nieuw hier?</h3>
    <p class="muted small">Met een account zie je je bestellingen en facturen, regel je je abonnement zelf, en krijg je een gratis shot bij je volgende bestelling.</p>
    ${error && mode === 'register' ? html`<div class="alert error">${error}</div>` : ''}
    <div class="two"><label class="f">Voornaam<input type="text" name="first_name" required autocomplete="given-name"></label>
    <label class="f">Achternaam<input type="text" name="last_name" required autocomplete="family-name"></label></div>
    <label class="f">E-mailadres<input type="email" name="email" required autocomplete="email"></label>
    <label class="f">Wachtwoord <span class="opt">(minimaal 8 tekens)</span><input type="password" name="password" minlength="8" required autocomplete="new-password"></label>
    <label class="check"><input type="checkbox" name="newsletter" value="1"> <span>Ja, ik wil nieuws van Ginger Gold ontvangen.</span></label>
    <button class="btn" type="submit">Account aanmaken</button>
  </form>
</div></section>`;
}

function simpleForm(req, { title, text, action, fields, button, msg, error }) {
  return html`<section class="page-head"><div class="wrap narrow"><p class="eyebrow">Mijn account</p><h1>${title}</h1>${text ? html`<p class="muted">${text}</p>` : ''}</div></section>
<section class="section tight"><div class="wrap narrow"><form class="form card" method="post" action="${action}">${csrf(req)}
  ${msg ? html`<div class="alert ok">${msg}</div>` : ''}${error ? html`<div class="alert error">${error}</div>` : ''}
  ${fields}<button class="btn" type="submit">${button}</button></form></div></section>`;
}

function subCard(req, s) {
  const q = SUB.quoteFor(s);
  const editable = SUB.canChange(s);
  const its = SUB.items(s);
  const ex = SUB.extras(s);
  const upcoming = delivery.upcoming(10, { need: q.equiv }).filter((d) => d.date !== s.next_delivery);
  const ps = pricing.products();
  const act = (a) => `/account/abonnement/${s.id}/${a}`;
  return html`<div class="card" id="abonnement-${s.id}">
    <div class="row-actions" style="justify-content:space-between"><h3 style="margin:0">Abonnement ${SUB.freqText(s.frequency_weeks)}</h3>${statusBadge(s.status)}</div>
    <p class="muted small" style="margin-top:6px">${its.map((i) => { const p = pricing.product(i.product_id); return p ? `${i.qty}× ${p.name}` : ''; }).join(', ')}${ex.length ? ` · eenmalig extra: ${ex.map((i) => `${i.qty}× ${(pricing.product(i.product_id) || {}).name}`).join(', ')}` : ''} · ${euro(q.total_cents)} per levering</p>
    ${s.payment_label ? html`<p class="muted small">Betaalmethode: ${s.payment_label}</p>` : ''}
    ${s.status === 'actief' ? html`
      <div class="alert"><b>Volgende verzenddag: ${T.nice(s.next_delivery)}</b><br><span class="small">${editable ? `Wijzigen kan tot ${delivery.cutoffText(s.next_delivery)}.` : 'Deze levering wordt al voorbereid en kan niet meer gewijzigd worden.'}</span></div>
      ${editable ? html`
      <div class="row-actions">
        <form method="post" action="${act('overslaan')}">${csrf(req)}<button class="btn small">Volgende overslaan</button></form>
        <details><summary class="btn small ghost">Verschuiven</summary>
          <form class="form" method="post" action="${act('verschuiven')}" style="margin-top:12px">${csrf(req)}
            <label class="f">Nieuwe leverdag<select name="date">${upcoming.map((d) => html`<option value="${d.date}" ${d.full ? raw('disabled') : ''}>${T.nice(d.date)}${d.full ? ' (vol)' : ''}</option>`)}</select></label>
            <button class="btn small">Verschuiven</button></form></details>
      </div>` : ''}
      <details style="margin-top:16px"><summary class="linkbtn">Eenmalig iets extra bij de volgende levering</summary>
        <form class="form" method="post" action="${act('extra')}" style="margin-top:12px">${csrf(req)}
          <div class="two">${ps.map((p) => html`<label class="f">${p.name}<input type="number" min="0" name="qty_${p.id}" value="${(ex.find((e) => e.product_id === p.id) || {}).qty || 0}"></label>`)}</div>
          <button class="btn small" ${editable ? '' : raw('disabled')}>Opslaan</button></form></details>
      <details style="margin-top:12px"><summary class="linkbtn">Inhoud of frequentie wijzigen</summary>
        <form class="form" method="post" action="${act('wijzigen')}" style="margin-top:12px">${csrf(req)}
          <div class="two">${ps.map((p) => html`<label class="f">${p.name} <span class="opt">${p.min_qty > 1 ? `(min. ${p.min_qty})` : ''}</span><input type="number" min="0" name="qty_${p.id}" value="${(its.find((e) => Number(e.product_id) === p.id) || {}).qty || 0}"></label>`)}</div>
          ${freqChoices(s.frequency_weeks)}
          <button class="btn small">Opslaan</button></form></details>
      <details style="margin-top:12px"><summary class="linkbtn">Vakantiestand / pauzeren</summary>
        <form class="form" method="post" action="${act('pauzeren')}" style="margin-top:12px">${csrf(req)}
          <label class="f">Weer leveren vanaf <span class="opt">(leeg = pauzeren tot je zelf weer start)</span><input type="date" name="until" min="${T.addDays(T.today(), 1)}"></label>
          <button class="btn small">Pauzeren</button></form></details>
      <details style="margin-top:12px"><summary class="linkbtn">Opzeggen</summary>
        <form class="form" method="post" action="${act('opzeggen')}" style="margin-top:12px">${csrf(req)}
          <p class="small muted">Jammer! Opzeggen gaat direct en is kosteloos. Wil je ons laten weten waarom? (optioneel)</p>
          <div class="choices">${SUB.CANCEL_REASONS.map((r) => html`<label><input type="radio" name="reason" value="${r}"><span>${r}</span></label>`)}</div>
          <label class="f">Toelichting <span class="opt">(optioneel)</span><textarea name="note" style="min-height:70px"></textarea></label>
          <button class="btn small ghost">Abonnement opzeggen</button></form></details>` : ''}
    ${s.status === 'gepauzeerd' ? html`<div class="alert">Gepauzeerd${s.pause_until ? ` tot ${T.nice(s.pause_until)}` : ''}.</div>
      <form method="post" action="${act('hervatten')}">${csrf(req)}<button class="btn small">Nu weer starten</button></form>` : ''}
    ${s.status === 'opgezegd' ? html`<p class="muted small">Opgezegd op ${T.niceDateTime(s.cancelled_at)}. <a href="/abonnement">Nieuw abonnement starten</a></p>` : ''}
  </div>`;
}

function dashboard(req, { customer, subs, orders, invoices, msg, rewardsAvailable = 0, kortingen = [] }) {
  return html`
<section class="page-head"><div class="wrap narrow"><p class="eyebrow">Mijn account</p><h1>Hoi <span class="gold">${customer.first_name || ''}</span></h1>
  ${customer.free_shot_available ? html`<p>Je hebt een <b>gratis shot</b> tegoed. Die gaat automatisch mee met je volgende bestelling.</p>` : ''}</div></section>
<section class="section tight"><div class="wrap narrow stack">
  ${msg ? html`<div class="alert ok">${msg}</div>` : ''}
  ${kortingen.length ? html`<div class="card korting-card"><b class="gold">Jouw korting</b>${kortingen.map((k) => html`<p style="margin:6px 0 0"><b>${k.percent}% korting</b>${k.min_cents ? ` bij een bestelling vanaf ${euro(k.min_cents)}` : ' op je volgende bestelling'}${k.expires_at ? `, geldig t/m ${T.nice(k.expires_at)}` : ''}. <span class="small muted">Code ${k.code}. Gaat vanzelf mee als je bestelt met ${customer.email}.</span></p>`)}<a class="btn small" style="margin-top:10px" href="/bestellen">Bestellen</a></div>` : ''}
  <a class="card ref-teaser" href="/account/breng-een-vriend"><b>Breng een vriend, krijg een fles</b><span class="small muted">${rewardsAvailable ? `Je hebt ${rewardsAvailable} ${rewardsAvailable === 1 ? 'beloning' : 'beloningen'}. ` : ''}Bekijk je persoonlijke code →</span></a>
  <h2>Abonnement</h2>
  ${subs.length ? subs.map((s) => subCard(req, s)) : html`<div class="card"><p class="muted">Je hebt nog geen abonnement.</p><a class="btn small" href="/abonnement">Stel je abonnement samen</a></div>`}
  <h2 style="margin-top:24px">Bestellingen</h2>
  ${orders.length ? html`<div class="card">${orders.map((o) => html`<div style="display:flex;justify-content:space-between;gap:12px;padding:12px 0;border-bottom:1px solid var(--line)">
      <div><b>${o.number}</b> ${statusBadge(o.status)}<br><span class="small muted">Levering ${T.nice(o.delivery_date)}${o.type === 'abonnement' ? ' · abonnement' : ''}</span>${o.tracking_code ? html`<br><span class="small">Track &amp; trace: ${o.tracking_code}</span>` : ''}</div>
      <div style="text-align:right;white-space:nowrap">${euro(o.total_cents)}<br>${invoices.filter((i) => i.order_id === o.id).map((i) => html`<a class="small" href="/account/factuur/${i.number}" target="_blank">factuur</a> `)}</div></div>`)}</div>` : html`<p class="muted">Nog geen bestellingen.</p>`}
  <h2 style="margin-top:24px">Mijn gegevens</h2>
  <form class="form card" method="post" action="/account/gegevens">${csrf(req)}
    <label class="f">E-mailadres<input type="email" value="${customer.email}" disabled></label>
    ${S.addressFields(customer)}
    <div class="two"><label class="f">Bedrijfsnaam <span class="opt">(optioneel)</span><input type="text" name="company" value="${customer.company || ''}"></label>
    <label class="f">Btw-nummer <span class="opt">(optioneel)</span><input type="text" name="vat_number" value="${customer.vat_number || ''}"></label></div>
    <label class="check"><input type="checkbox" name="newsletter" value="1" ${customer.newsletter ? raw('checked') : ''}> <span>Ik wil nieuws van Ginger Gold ontvangen.</span></label>
    <button class="btn small" type="submit">Opslaan</button>
  </form>
  <form method="post" action="/account/uitloggen">${csrf(req)}<button class="linkbtn">Uitloggen</button></form>
</div></section>`;
}

module.exports = { subscribePage, subscribeConfirm, authPage, dashboard, simpleForm, statusBadge, freqChoices };

// Klantaccount: Breng een vriend (code, deellink, voortgang, beloningen, uitbetalen).
const { html, raw, euro } = require('../lib/html');
const T = require('../lib/time');
const settings = require('../lib/settings');
const R = require('../lib/referral');

const csrf = (req) => html`<input type="hidden" name="_csrf" value="${req.session.csrf}">`;

function accountReferral(req, { customer, code, link, sum, hasActiveSub, msg, error }) {
  const thr = settings.get('referral_spend_threshold_cents');
  const min = settings.get('payout_min_rewards');
  const pay = settings.get('reward_payout_cents');
  const onderweg = sum.refs.filter((r) => r.status === 'qualifying' || r.status === 'flagged' || r.status === 'pending');
  const open = sum.rewards.filter((w) => ['available', 'reserved_order', 'reserved_payout'].includes(w.status));
  const wa = `Proef eens Ginger Gold: puur gembersap met citroen, superpittig. Bestel met mijn code ${code}: ${link}`;
  return html`
<section class="page-head"><div class="wrap narrow"><p class="eyebrow">Mijn account</p><h1>Breng een vriend, <span class="gold">krijg een fles</span></h1>
  <p class="muted">Bestelt iemand voor het eerst met jouw code en heeft die samen voor ${euro(thr)} of meer besteld? Dan krijg jij 1 beloning: een gratis fles, of ${euro(pay)} uitbetaald vanaf ${min} beloningen.</p></div></section>
<section class="section tight"><div class="wrap narrow">
  ${msg ? html`<div class="alert ok">${msg}</div>` : ''}${error ? html`<div class="alert error">${error}</div>` : ''}
  <div class="card ref-code">
    <p class="small muted" style="margin:0">Jouw code</p>
    <p class="ref-big gold">${code}</p>
    <label class="f">Jouw deellink<input type="text" readonly value="${link}" onclick="this.select()" id="reflink"></label>
    <div class="row-actions" style="display:flex;gap:10px;flex-wrap:wrap">
      <button class="btn small" type="button" onclick="navigator.clipboard&&navigator.clipboard.writeText(document.getElementById('reflink').value);this.textContent='Gekopieerd!'">Kopieer link</button>
      <a class="btn small ghost" href="https://wa.me/?text=${encodeURIComponent(wa)}" target="_blank" rel="noopener">Deel via WhatsApp</a>
    </div>
  </div>
  <div class="ref-counts">
    <div class="card center"><p class="ref-big">${sum.brought}</p><p class="muted small" style="margin:0">aangebracht</p></div>
    <div class="card center"><p class="ref-big gold">${sum.available}</p><p class="muted small" style="margin:0">${sum.available === 1 ? 'beloning' : 'beloningen'} beschikbaar</p></div>
  </div>
  ${sum.available ? html`<p class="muted">Je gratis flessen gaan vanzelf mee bij je volgende bestelling (je kunt het bij het afrekenen uitzetten). <a href="/bestellen">Bestellen</a></p>` : ''}
  ${hasActiveSub ? html`<form method="post" action="/account/breng-een-vriend/abonnement" class="card" style="padding:14px 16px">${csrf(req)}
    <label class="check" style="margin:0"><input type="checkbox" name="on" value="1" ${customer.auto_add_free_bottles ? raw('checked') : ''} onchange="this.form.submit()"> <span>Gratis flessen meesturen met mijn volgende abonnementslevering</span></label></form>` : ''}

  ${onderweg.length ? html`<h2 style="margin-top:28px">Onderweg</h2>
  ${onderweg.map((r) => html`<div class="ref-row"><div><b>${r.first_name || 'Iemand'}</b> <span class="muted small">· nog tot ${T.num(r.qualify_deadline)}</span></div>
    <div class="ref-bar"><span style="width:${Math.min(100, Math.round((r.referred_spend_cents / thr) * 100))}%"></span></div>
    <div class="small muted">${euro(r.referred_spend_cents)} van ${euro(thr)}${r.status === 'flagged' ? ' · wordt even gecontroleerd' : ''}</div></div>`)}` : ''}

  ${open.length ? html`<h2 style="margin-top:28px">Je beloningen</h2>
  <table class="table"><thead><tr><th>Gekregen</th><th>Geldig tot</th><th>Status</th></tr></thead><tbody>
  ${open.map((w) => html`<tr><td>${T.num(w.earned_at)}</td><td>${T.num(w.expires_at)}</td><td>${R.STATUS_NL[w.status] || w.status}</td></tr>`)}</tbody></table>` : ''}

  <h2 style="margin-top:28px">Laten uitbetalen</h2>
  ${sum.available >= min ? html`<p><a class="btn" href="/account/breng-een-vriend/uitbetalen">Laat uitbetalen</a></p>` : html`<p class="muted">Uitbetalen kan vanaf ${min} beloningen. Je hebt er nu ${sum.available}.</p>`}
  <p class="small muted">Een fles is €24,95 waard, uitbetalen ${euro(pay)} per beloning.</p>
  ${sum.payouts.length ? html`<table class="table"><thead><tr><th>Aangevraagd</th><th>Bedrag</th><th>Status</th></tr></thead><tbody>
    ${sum.payouts.map((p) => html`<tr><td>${T.num(p.requested_at)}</td><td>${euro(p.amount_cents)}</td><td>${R.STATUS_NL[p.status] || p.status}${p.reject_reason ? ` (${p.reject_reason})` : ''}</td></tr>`)}</tbody></table>` : ''}

  <div class="card" style="margin-top:28px">
    <h3>Regels voor delen</h3>
    <p class="small">Vertel eerlijk wat je ervan vindt. Geen gezondheidsclaims, geen spam, en deel je je code openbaar (Instagram, TikTok, YouTube)? Zet er dan #reclame of #ad bij.</p>
    <p class="small"><a href="/breng-een-vriend">Zo werkt het en veelgestelde vragen</a> · <a href="/actievoorwaarden">Actievoorwaarden</a></p>
  </div>
</div></section>`;
}

function payoutForm(req, { customer, available, values = {}, error }) {
  const min = settings.get('payout_min_rewards');
  const pay = settings.get('reward_payout_cents');
  const v = { count: available, full_name: `${customer.first_name || ''} ${customer.last_name || ''}`.trim(), address: [`${customer.street || ''} ${customer.house_number || ''}`.trim(), `${customer.postcode || ''} ${customer.city || ''}`.trim()].filter(Boolean).join(', '), ...values };
  return html`
<section class="page-head"><div class="wrap narrow"><p class="eyebrow">Breng een vriend</p><h1>Laat je beloningen uitbetalen</h1>
  <p class="muted">${euro(pay)} per beloning, vanaf ${min} beloningen. Alleen vanaf 18 jaar en op een rekening op je eigen naam.</p></div></section>
<section class="section tight"><div class="wrap narrow">
  <form class="form" method="post" action="/account/breng-een-vriend/uitbetalen">${csrf(req)}
    ${error ? html`<div class="alert error">${error}</div>` : ''}
    <label class="f">Aantal beloningen (${min} tot ${available})<input type="number" name="count" min="${min}" max="${available}" value="${v.count}" required></label>
    <label class="f">Volledige naam<input type="text" name="full_name" value="${v.full_name}" required></label>
    <label class="f">Geboortedatum<input type="date" name="date_of_birth" value="${v.date_of_birth || ''}" required></label>
    <label class="f">Adres<input type="text" name="address" value="${v.address}" required></label>
    <label class="f">IBAN<input type="text" name="iban" value="${v.iban || ''}" required autocomplete="off" placeholder="NL00 BANK 0123 4567 89"></label>
    <label class="check"><input type="checkbox" name="own_account" value="1" required> <span>Deze rekening staat op mijn naam</span></label>
    <label class="f">KvK-nummer <span class="opt">(optioneel)</span><input type="text" name="kvk_number" value="${v.kvk_number || ''}"></label>
    <p class="small muted">Laat je beloningen uitbetalen, dan ben je zelf verantwoordelijk om dat op te geven bij de Belastingdienst.</p>
    <button class="btn block" type="submit">Uitbetaling aanvragen</button>
    <p class="center small"><a href="/account/breng-een-vriend">Terug</a></p>
  </form>
</div></section>`;
}

module.exports = { accountReferral, payoutForm };

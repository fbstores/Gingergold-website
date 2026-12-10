// Admin: kortingen. Persoonlijke kortingen (door Claude klaargezet uit een mail of hier zelf gemaakt).
const express = require('express');
const T = require('../lib/time');
const K = require('../lib/kortingen');
const settings = require('../lib/settings');
const { can, log } = require('../lib/admin-auth');
const { html, euro } = require('../lib/html');
const { adminPage } = require('../views/admin-layout');
const { csrf, flash, need } = require('./admin-common');

const r = express.Router();
const STATUS = { concept: 'wacht op mail', actief: 'aan', uit: 'uit' };

r.get('/kortingen', need('bestellingen'), (req, res) => {
  const edit = can(req.admin, 'bestellingen', 'aanpassen');
  const ks = K.all();
  res.send(adminPage(req, { title: 'Kortingen', body: html`
  <p class="small muted">Geef je in de inbox een klant korting ("Zeg het tegen Claude"), dan zet Claude die hier klaar. Hij gaat aan zodra je het antwoord verstuurt. De klant krijgt de korting vanzelf bij bestellen met dat e-mailadres, of met de code. Alle kortingen samen zijn nooit meer dan ${settings.get('max_korting_pct')}% van de normale prijs.</p>
  ${ks.length ? html`<div class="k-list">${ks.map((k) => { const os = K.orders(k.id); return html`<div class="k-row">
      <div class="k-main"><b>${k.code}</b> · ${K.describe(k)} <span class="badge ${k.status === 'actief' ? 'ok' : k.status === 'concept' ? 'warn' : ''}">${STATUS[k.status] || k.status}</span>
        <div class="small muted">${k.email || 'iedereen met de code'} · ${k.uses}${k.max_uses ? ` van ${k.max_uses}` : ''} keer gebruikt${k.expires_at ? ` · t/m ${T.num(k.expires_at)}` : ''} · ${T.num(k.created_at)}${k.source_thread_id ? html` · <a href="/admin/inbox/${k.source_thread_id}">mail</a>` : ''}</div>
        ${os.length ? html`<div class="small">${os.map((o) => html`<a href="/admin/bestellingen/${o.id}">${o.number}</a> (−${euro(o.korting_cents)}) `)}</div>` : ''}</div>
      ${edit ? html`<form method="post" action="/admin/kortingen/${k.id}/status">${csrf(req)}<input type="hidden" name="status" value="${k.status === 'actief' ? 'uit' : 'actief'}"><button class="btn small ghost">${k.status === 'actief' ? 'Uit' : 'Aan'}</button></form>` : ''}
    </div>`; })}</div>` : html`<p class="muted">Nog geen kortingen.</p>`}
  ${edit ? html`<div class="panel"><h2>Zelf een korting maken</h2>
    <form class="form" method="post" action="/admin/kortingen/nieuw">${csrf(req)}
      <div class="two"><label class="f">Percentage<input type="number" name="percent" min="1" max="90" required placeholder="30"></label>
      <label class="f">Vanaf bedrag (€) <span class="opt">(0 = altijd)</span><input type="number" name="min_eur" min="0" step="1" value="0"></label></div>
      <div class="two"><label class="f">E-mailadres klant <span class="opt">(leeg = iedereen met de code)</span><input type="email" name="email"></label>
      <label class="f">Code <span class="opt">(leeg = maak ik zelf)</span><input type="text" name="code" style="text-transform:uppercase"></label></div>
      <div class="two"><label class="f">Hoe vaak te gebruiken <span class="opt">(leeg = onbeperkt)</span><input type="number" name="max_uses" min="1"></label>
      <label class="f">Geldig tot en met <span class="opt">(optioneel)</span><input type="date" name="expires_at"></label></div>
      <button class="btn small">Korting aanmaken</button>
    </form></div>` : ''}` }));
});

r.post('/kortingen/nieuw', need('bestellingen', 'aanpassen'), (req, res) => {
  try {
    const b = req.body;
    const k = K.create({ code: b.code, email: String(b.email || '').trim() || null, percent: b.percent, minCents: Math.round(Number(b.min_eur || 0) * 100),
      maxUses: Number(b.max_uses) || null, expiresAt: /^\d{4}-\d{2}-\d{2}$/.test(b.expires_at || '') ? b.expires_at : null, by: req.admin.name });
    log(req, `korting ${k.code} gemaakt (${K.describe(k)})`, 'kortingen', k.id);
    flash(req, `Korting ${k.code} staat aan: ${K.describe(k)}.`);
  } catch (e) { flash(req, e.message, 'error'); }
  res.redirect('/admin/kortingen');
});

r.post('/kortingen/:id/status', need('bestellingen', 'aanpassen'), (req, res) => {
  const k = K.get(req.params.id);
  if (k) {
    const st = req.body.status === 'actief' ? 'actief' : 'uit';
    K.setStatus(k.id, st);
    log(req, `korting ${k.code} ${st === 'actief' ? 'aangezet' : 'uitgezet'}`, 'kortingen', k.id);
    flash(req, `Korting ${k.code} staat ${st === 'actief' ? 'aan' : 'uit'}.`);
  }
  res.redirect('/admin/kortingen');
});

module.exports = r;

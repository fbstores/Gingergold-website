// Gedeelde hulpjes voor de admin-routes.
const { html } = require('../lib/html');
const { can } = require('../lib/admin-auth');
const { adminPage } = require('../views/admin-layout');
const csrf = (req) => html`<input type="hidden" name="_csrf" value="${req.session.csrf}">`;
const flash = (req, text, type = 'ok') => { req.session.flash = { text, type }; };
const denied = (req, res, text) => res.status(403).send(adminPage(req, { title: 'Geen toegang', body: html`<p>${text}</p>` }));
const need = (section, level = 'zien') => (req, res, next) => (can(req.admin, section, level) ? next() : denied(req, res, 'Je hebt geen rechten voor dit onderdeel. Vraag het aan de hoofdbeheerder.'));
const ownerOnly = (req, res, next) => (req.admin && req.admin.is_owner ? next() : denied(req, res, 'Alleen de hoofdbeheerder kan dit.'));
// Klantnummer: 5 cijfers, beginnend bij 10001 (afgeleid van het interne id).
const klantnr = (id) => (id ? String(10000 + Number(id)) : '');
const klantIdFromQuery = (q) => (/^1\d{4,}$/.test(String(q || '').trim()) ? Number(String(q).trim()) - 10000 : null);

// Periodekeuze (Vandaag / Deze week / Deze maand [/ Alles]) met pijltjes en kalender. Gedeeld door dashboard en bestellingen.
const T = require('../lib/time');
function period(query, { allowAll = false, def = 'dag' } = {}) {
  const realToday = T.today();
  const qd = String(query.dag || '');
  const day = /^\d{4}-\d{2}-\d{2}$/.test(qd) && qd <= realToday ? qd : realToday;
  const opts = allowAll ? ['dag', 'week', 'maand', 'alles'] : ['dag', 'week', 'maand'];
  const per = opts.includes(query.periode) ? query.periode : def;
  const wd = (T.weekday(day) + 6) % 7;
  let from = null, to = null, prevFrom = null, prevTo = null, back = null, fwd = null, label = 'Alle bestellingen';
  if (per === 'dag') {
    from = to = day; prevFrom = prevTo = T.addDays(day, -7);
    back = T.addDays(day, -1); fwd = T.addDays(day, 1);
    label = day === realToday ? 'Vandaag' : T.nice(day);
  } else if (per === 'week') {
    from = T.addDays(day, -wd); to = T.addDays(from, 6); prevFrom = T.addDays(from, -7); prevTo = T.addDays(to, -7);
    back = T.addDays(from, -7); fwd = T.addDays(from, 7);
    label = `Week ${T.nice(from, false)} – ${T.nice(to, false)}`;
  } else if (per === 'maand') {
    from = day.slice(0, 8) + '01';
    const nm = new Date(Date.UTC(Number(day.slice(0, 4)), Number(day.slice(5, 7)), 1)).toISOString().slice(0, 10);
    to = T.addDays(nm, -1); prevTo = T.addDays(from, -1); prevFrom = prevTo.slice(0, 8) + '01';
    back = prevFrom; fwd = nm;
    const m = T.MONTHS[Number(day.slice(5, 7)) - 1];
    label = m[0].toUpperCase() + m.slice(1) + ' ' + day.slice(0, 4);
  }
  if (fwd && fwd > realToday) fwd = null;
  return { per, day, realToday, from, to, prevFrom, prevTo, back, fwd, label, opts };
}
// keep = andere queryparameters die mee moeten (filters)
function periodNav(P, base, keep = {}) {
  const qs = (o) => `${base}?${new URLSearchParams(Object.entries({ ...keep, ...o }).filter(([, v]) => v != null && v !== ''))}`;
  const names = { dag: ['Vandaag', 'Vandaag'], week: ['Deze week', 'Week'], maand: ['Deze maand', 'Maand'], alles: ['Alles', 'Alles'] };
  return html`<div class="seg-tabs">${P.opts.map((k) => html`<a class="${P.per === k && (P.day === P.realToday || k === 'alles') ? 'on' : P.per === k ? 'on-other' : ''}" href="${qs({ periode: k })}"><span class="lbl-l">${names[k][0]}</span><span class="lbl-s">${names[k][1]}</span></a>`)}</div>
  ${P.per !== 'alles' ? html`<form class="daynav" method="get" action="${base}">
    ${Object.entries({ ...keep, periode: P.per }).filter(([, v]) => v).map(([k, v]) => html`<input type="hidden" name="${k}" value="${v}">`)}
    <a class="btn small ghost" href="${qs({ periode: P.per, dag: P.back })}" aria-label="Vorige">‹</a>
    <div class="daynav-mid"><b>${P.label}</b><input type="date" name="dag" value="${P.day}" max="${P.realToday}" data-autosubmit aria-label="Kies een dag"></div>
    ${P.fwd ? html`<a class="btn small ghost" href="${qs({ periode: P.per, dag: P.fwd })}" aria-label="Volgende">›</a>` : html`<span class="btn small ghost disabled" aria-hidden="true">›</span>`}
  </form>` : ''}`;
}
// CSV-export (Excel-vriendelijk: puntkomma's en BOM)
function csv(res, filename, rows) {
  const esc = (v) => { const s = v == null ? '' : String(v); return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  res.set('Content-Type', 'text/csv; charset=utf-8');
  res.set('Content-Disposition', `attachment; filename="${filename}"`);
  res.send('﻿' + rows.map((r) => r.map(esc).join(';')).join('\r\n'));
}
module.exports = { csrf, flash, need, ownerOnly, csv, klantnr, klantIdFromQuery, period, periodNav };

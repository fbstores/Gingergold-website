// Admin: #GingerGoldChallenge. Inzendingen per maand bekijken, winnaars kiezen, één filmpje op de homepage.
const express = require('express');
const db = require('../lib/db');
const T = require('../lib/time');
const settings = require('../lib/settings');
const CH = require('../lib/challenge');
const { can, log } = require('../lib/admin-auth');
const { html } = require('../lib/html');
const { adminPage } = require('../views/admin-layout');
const { csrf, flash, need } = require('./admin-common');

const r = express.Router();
const kort = (d) => { const x = T.num(d); return x ? x.slice(0, 6) + x.slice(8) : ''; };
const shiftMonth = (m, n) => { const d = new Date(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5, 7)) - 1 + n, 1)); return d.toISOString().slice(0, 7); };
const mb = (b) => (!b ? '' : b < 1048576 ? Math.max(1, Math.round(b / 1024)) + ' kB' : (b / 1048576).toFixed(b < 10485760 ? 1 : 0).replace('.', ',') + ' MB');
const stCls = { nieuw: 'st-open', winnaar: 'st-betaald', afgewezen: 'st-mislukt' };

r.get('/challenge', need('challenge'), (req, res) => {
  const now = CH.month();
  const m = /^\d{4}-\d{2}$/.test(String(req.query.maand || '')) && req.query.maand <= now ? req.query.maand : now;
  const rows = db.prepare('SELECT * FROM challenge_entries WHERE month = ? ORDER BY (status = \'winnaar\') DESC, id DESC').all(m);
  const max = Number(settings.get('challenge_winners_per_month'));
  const wins = rows.filter((e) => e.status === 'winnaar').length;
  const feat = CH.featured();
  const edit = can(req.admin, 'challenge', 'aanpassen');
  res.send(adminPage(req, { title: 'Challenge', body: html`
  <div class="panel">
    <div class="filters" style="align-items:center;justify-content:space-between">
      <a class="btn small ghost" href="/admin/challenge?maand=${shiftMonth(m, -1)}">‹</a>
      <b style="text-transform:capitalize">${CH.monthName(m)}</b>
      ${m < now ? html`<a class="btn small ghost" href="/admin/challenge?maand=${shiftMonth(m, 1)}">›</a>` : html`<span style="width:34px"></span>`}
    </div>
    <p class="small">${rows.length} ${rows.length === 1 ? 'inzending' : 'inzendingen'} · winnaars <b class="${wins >= max ? 'gold' : ''}">${wins} van ${max}</b>${m === now ? ' · deze maand loopt nog' : ''}</p>
    ${rows.length ? html`<div class="scroll-x"><table class="table tight klist"><thead><tr><th>Nr</th><th>Datum</th><th>Naam</th><th>Film</th><th>Status</th></tr></thead><tbody>
      ${rows.map((e) => html`<tr><td class="gold"><a class="nrlink" href="/admin/challenge/${e.id}">${e.id}</a></td><td>${kort(e.created_at)}</td>
        <td class="nm"><a href="/admin/challenge/${e.id}">${e.name || '(verwijderd)'}</a>${e.handle ? html` <span class="small muted">${e.handle}</span>` : ''}</td>
        <td>${e.file ? '▶' : e.link ? '🔗' : '–'}</td>
        <td><span class="st ${stCls[e.status]}">${CH.STATUS_NL[e.status]}</span>${e.featured ? html` <span class="gold" title="Op de homepage">★</span>` : ''}${e.prize_sent_at ? html` <span class="small muted" title="Fles verstuurd">📦</span>` : ''}</td></tr>`)}
    </tbody></table></div>` : html`<p class="muted">Nog geen inzendingen in deze maand.</p>`}
  </div>
  <div class="panel"><h2>Homepage</h2>
    ${feat ? html`<p class="small">Nu op de homepage: <a href="/admin/challenge/${feat.id}">#${feat.id} ${feat.name}</a> (${CH.monthName(feat.month)})</p>` : html`<p class="small muted">Nog geen filmpje gekozen. Open een inzending en kies "Op homepage".</p>`}
  </div>
  ${edit ? html`<div class="panel"><h2>Instellingen</h2>
    <form class="filters" method="post" action="/admin/challenge/instellingen">${csrf(req)}
      <label class="small">Winnaars per maand <input type="number" name="winners" min="1" max="20" value="${max}" style="width:64px"></label>
      <label class="small">Max. MB per filmpje <input type="number" name="max_mb" min="10" max="500" value="${settings.get('challenge_max_mb')}" style="width:72px"></label>
      <label class="small check" style="align-items:center"><input type="checkbox" name="open" value="1" ${settings.get('challenge_open') ? 'checked' : ''}> <span>Challenge open</span></label>
      <button class="btn small">Opslaan</button>
    </form>
    <p class="small muted">Opslag filmpjes: ${mb(CH.storedBytes()) || '0 MB'} van ${settings.get('challenge_max_total_gb')} GB. Filmpjes van niet-winnaars worden na ${settings.get('challenge_keep_months')} maanden automatisch verwijderd. <a href="/challenge" target="_blank">Actiepagina</a> · <a href="/challenge/voorwaarden" target="_blank">Voorwaarden</a></p>
  </div>` : ''}
  ` }));
});

r.post('/challenge/instellingen', need('challenge', 'aanpassen'), (req, res) => {
  const w = Math.min(20, Math.max(1, Number(req.body.winners) || 3));
  const mbv = Math.min(500, Math.max(10, Number(req.body.max_mb) || 100));
  settings.set('challenge_winners_per_month', w);
  settings.set('challenge_max_mb', mbv);
  settings.set('challenge_open', !!req.body.open);
  log(req, 'challenge-instellingen gewijzigd', 'settings', null, { winners: w, max_mb: mbv, open: !!req.body.open });
  flash(req, 'Opgeslagen.');
  res.redirect('/admin/challenge');
});

r.get('/challenge/:id', need('challenge'), (req, res, next) => {
  const e = CH.get(Number(req.params.id));
  if (!e) return next();
  const edit = can(req.admin, 'challenge', 'aanpassen');
  const max = Number(settings.get('challenge_winners_per_month'));
  const wins = CH.winnersIn(e.month);
  const btn = (action, label, ghost = false, extra = '') => html`<form method="post" action="/admin/challenge/${e.id}/${action}" style="display:inline">${csrf(req)}${extra}<button class="btn small ${ghost ? 'ghost' : ''}">${label}</button></form>`;
  res.send(adminPage(req, { title: `Inzending #${e.id}`, body: html`
  <p class="small"><a href="/admin/challenge?maand=${e.month}">‹ ${CH.monthName(e.month)}</a></p>
  <div class="panel">
    ${e.file ? html`<video src="/admin/challenge/${e.id}/video" controls playsinline preload="metadata" style="width:100%;max-height:70vh;background:#000;border-radius:10px"></video>`
      : e.link ? html`<p><a class="btn small" href="${e.link}" target="_blank" rel="noopener nofollow">Bekijk filmpje (link)</a> <span class="small muted">${e.link}</span></p>`
      : html`<p class="muted">Het filmpje is verwijderd${e.file_deleted_at ? ' op ' + T.num(e.file_deleted_at) : ''}.</p>`}
    ${e.file && e.link ? html`<p class="small">Ook een link: <a href="${e.link}" target="_blank" rel="noopener nofollow">${e.link}</a></p>` : ''}
  </div>
  <div class="panel"><table class="table tight"><tbody>
    <tr><th>Status</th><td><span class="st ${stCls[e.status]}">${CH.STATUS_NL[e.status]}</span>${e.featured ? html` · <span class="gold">★ op homepage</span>` : ''}</td></tr>
    <tr><th>Naam</th><td>${e.name}</td></tr>
    <tr><th>E-mail</th><td>${e.email ? html`<a href="mailto:${e.email}">${e.email}</a>` : html`<span class="muted">verwijderd</span>`}</td></tr>
    ${e.handle ? html`<tr><th>Account</th><td>${e.handle}</td></tr>` : ''}
    <tr><th>Ingestuurd</th><td>${T.numDateTime(e.created_at)}${e.file_size ? html` · ${mb(e.file_size)}` : ''}</td></tr>
    ${e.message ? html`<tr><th>Bericht</th><td>${e.message}</td></tr>` : ''}
    ${e.status === 'winnaar' ? html`<tr><th>Winnaarsmail</th><td>${e.winner_mail_at ? T.numDateTime(e.winner_mail_at) : html`<span class="muted">nog niet verstuurd</span>`}</td></tr>
    <tr><th>Fles</th><td>${e.prize_sent_at ? 'verstuurd ' + T.num(e.prize_sent_at) : html`<span class="muted">nog niet verstuurd</span>`}</td></tr>` : ''}
  </tbody></table></div>
  ${edit ? html`<div class="panel"><div class="stack" style="gap:10px">
    <div>${e.status !== 'winnaar' ? (wins < max ? btn('status/winnaar', `🏆 Winnaar (${wins}/${max})`) : html`<span class="small muted">Al ${max} winnaars in ${CH.monthName(e.month)}. </span>`) : btn('status/nieuw', 'Geen winnaar meer', true)}
      ${e.status !== 'afgewezen' ? btn('status/afgewezen', 'Afwijzen', true) : btn('status/nieuw', 'Terugzetten', true)}</div>
    ${e.status !== 'afgewezen' && (e.file || e.link) ? html`<div>${e.featured ? btn('homepage/uit', 'Van homepage halen', true) : btn('homepage/aan', '★ Op homepage')}</div>` : ''}
    ${e.status === 'winnaar' ? html`<div>${e.email ? btn('winnaarsmail', e.winner_mail_at ? 'Winnaarsmail opnieuw sturen' : '✉ Winnaarsmail sturen', !!e.winner_mail_at) : ''}
      ${btn(e.prize_sent_at ? 'fles/uit' : 'fles/aan', e.prize_sent_at ? 'Fles niet verstuurd' : '📦 Fles verstuurd', !!e.prize_sent_at)}</div>` : ''}
    <form method="post" action="/admin/challenge/${e.id}/notitie" class="filters">${csrf(req)}<input name="note" value="${e.note || ''}" placeholder="Notitie (bijv. adres winnaar)" style="flex:1"><button class="btn small ghost">Opslaan</button></form>
    <form method="post" action="/admin/challenge/${e.id}/verwijderen" onsubmit="return confirm('Inzending en filmpje definitief verwijderen?')">${csrf(req)}<button class="btn small ghost">Inzending verwijderen</button> <span class="small muted">Verwijdert ook het filmpje.</span></form>
  </div></div>` : ''}
  ` }));
});

r.get('/challenge/:id/video', need('challenge'), (req, res, next) => {
  const e = CH.get(Number(req.params.id));
  if (!e || !e.file) return next();
  res.type(e.mime || 'video/mp4');
  res.sendFile(CH.filePath(e), (err) => { if (err && !res.headersSent) next(); });
});

const back = (req, res, id) => res.redirect(303, `/admin/challenge/${id}`);
r.post('/challenge/:id/status/:st', need('challenge', 'aanpassen'), (req, res) => {
  const id = Number(req.params.id);
  const out = CH.setStatus(id, req.params.st);
  if (out.error) flash(req, out.error, 'error'); else { log(req, `challenge ${req.params.st}`, 'challenge', id); flash(req, req.params.st === 'winnaar' ? 'Gekozen als winnaar. Stuur nu de winnaarsmail.' : 'Opgeslagen.'); }
  back(req, res, id);
});
r.post('/challenge/:id/homepage/:onoff', need('challenge', 'aanpassen'), (req, res) => {
  const id = Number(req.params.id);
  const out = CH.setFeatured(id, req.params.onoff === 'aan');
  if (out.error) flash(req, out.error, 'error'); else { log(req, `challenge homepage ${req.params.onoff}`, 'challenge', id); flash(req, req.params.onoff === 'aan' ? 'Staat nu op de homepage.' : 'Van de homepage gehaald.'); }
  back(req, res, id);
});
r.post('/challenge/:id/winnaarsmail', need('challenge', 'aanpassen'), (req, res) => {
  const id = Number(req.params.id);
  const out = CH.winnerMail(id);
  if (out.error) flash(req, out.error, 'error'); else { log(req, 'challenge winnaarsmail', 'challenge', id); flash(req, 'Winnaarsmail verstuurd.'); }
  back(req, res, id);
});
r.post('/challenge/:id/fles/:onoff', need('challenge', 'aanpassen'), (req, res) => {
  const id = Number(req.params.id);
  CH.prizeSent(id, req.params.onoff === 'aan'); log(req, `challenge fles ${req.params.onoff}`, 'challenge', id); flash(req, 'Opgeslagen.');
  back(req, res, id);
});
r.post('/challenge/:id/notitie', need('challenge', 'aanpassen'), (req, res) => {
  const id = Number(req.params.id);
  CH.setNote(id, req.body.note); flash(req, 'Notitie opgeslagen.');
  back(req, res, id);
});
r.post('/challenge/:id/verwijderen', need('challenge', 'aanpassen'), (req, res) => {
  const id = Number(req.params.id);
  const e = CH.get(id);
  CH.remove(id); log(req, 'challenge inzending verwijderd', 'challenge', id);
  flash(req, 'Inzending verwijderd.');
  res.redirect(303, `/admin/challenge${e ? '?maand=' + e.month : ''}`);
});

module.exports = r;

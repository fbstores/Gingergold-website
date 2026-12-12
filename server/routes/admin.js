// Admin (beheer): inloggen, dashboard, instellingen, leverkalender, producten, gebruikers, logboek.
const crypto = require('crypto');
const express = require('express');
const db = require('../lib/db');
const T = require('../lib/time');
const settings = require('../lib/settings');
const delivery = require('../lib/delivery');
const pricing = require('../lib/pricing');
const session = require('../lib/session');
const { SECTIONS, PRESETS, can, log, voorMerk, magInMerk } = require('../lib/admin-auth');
const { html, raw, euro } = require('../lib/html');
const { adminPage } = require('../views/admin-layout');
const { chartPanel } = require('../views/admin-chart');
// Grafiek onthoudt per beheerder de laatste keuze (Frank 9 dec); eerste keer: 3 maanden, omzet.
function chartQuery(req) {
  const key = 'chart_pref_' + req.admin.id;
  const saved = settings.get(key) || {};
  const q = { ...req.query };
  if (q.g || q.gw) settings.set(key, { g: q.g || saved.g || 'maand', gw: q.gw || saved.gw || 'omzet' });
  if (!q.g) q.g = saved.g || 'maand';
  if (!q.gw) q.gw = saved.gw || 'omzet';
  return q;
}

const r = express.Router();
const { csrf, flash, need, ownerOnly, klantnr, period, periodNav } = require('./admin-common');

r.use((req, res, next) => {
  res.set('Cache-Control', 'no-store');
  if (req.session.adminId) req.admin = db.prepare('SELECT * FROM admin_users WHERE id = ? AND active = 1').get(req.session.adminId) || null;
  // Een inlog geldt alleen voor de admin waar je inlogde (Ginger Gold of FB Bouw).
  if (req.admin && (req.session.adminMerk || 'gingergold') !== (req.adminMerk || 'gingergold')) req.admin = null;
  // Aparte FB Bouw-admin: alleen inloggen, wachtwoord en de inbox; rechten via het recht "fbbouw".
  if (req.adminMerk === 'fbbouw') {
    req.admin = magInMerk(req.admin, 'fbbouw') ? voorMerk(req.admin, 'fbbouw') : null;
    if (!/^\/(inloggen|uitloggen|wachtwoord|inbox)(\/|$)/.test(req.path)) return res.redirect('/admin/inbox');
  }
  next();
});

// ---- Eerste beheerder (alleen als er nog geen is én met ADMIN_SETUP_TOKEN uit .env) ----
const noAdmins = () => !db.prepare('SELECT 1 FROM admin_users').get();
r.get('/eerste-beheerder', (req, res) => {
  if (!noAdmins() || !process.env.ADMIN_SETUP_TOKEN || req.query.token !== process.env.ADMIN_SETUP_TOKEN) return res.redirect('/admin/inloggen');
  res.send(adminPage(req, { title: 'Hoofdbeheerder aanmaken', body: html`<form class="form panel" method="post" style="max-width:460px">${csrf(req)}<input type="hidden" name="token" value="${req.query.token}">
    <label class="f">Naam<input type="text" name="name" required></label><label class="f">E-mailadres<input type="email" name="email" required></label>
    <label class="f">Wachtwoord (minimaal 10 tekens)<input type="password" name="password" minlength="10" required></label><button class="btn">Aanmaken</button></form>` }));
});
r.post('/eerste-beheerder', (req, res) => {
  if (!noAdmins() || !process.env.ADMIN_SETUP_TOKEN || req.body.token !== process.env.ADMIN_SETUP_TOKEN || String(req.body.password || '').length < 10) return res.redirect('/admin/inloggen');
  db.prepare('INSERT INTO admin_users (name, email, password_hash, is_owner) VALUES (?,?,?,1)').run(req.body.name, String(req.body.email).toLowerCase(), session.hashPassword(req.body.password));
  res.redirect('/admin/inloggen');
});

// Eenmalige herstel-link voor het beheerwachtwoord van de eigenaar (9 dec 2026, geldig t/m 11 dec).
// Alleen de sha256 van de link staat hier; de link zelf is alleen aan Frank gegeven.
const RESET_HASH = '5c4e719bdfafaf9ac11cbb20137a386184e54a59987f8cecc1f74576ffba6bde';
const RESET_UNTIL = Date.parse('2026-12-11T23:00:00Z');
const RESET_EMAIL = 'info@fbstores.nl';
function resetOk(token) {
  if (Date.now() > RESET_UNTIL || settings.get('owner_reset_used_' + RESET_HASH.slice(0, 8))) return false;
  const h = crypto.createHash('sha256').update(String(token)).digest('hex');
  return crypto.timingSafeEqual(Buffer.from(h), Buffer.from(RESET_HASH));
}
r.get('/herstel/:token', (req, res) => {
  if (!resetOk(req.params.token)) return res.redirect('/admin/inloggen');
  res.send(adminPage(req, { title: 'Nieuw wachtwoord kiezen', body: html`<form class="form panel" method="post">${csrf(req)}
  <p class="small muted">Voor ${RESET_EMAIL}. Deze link werkt maar één keer.</p>
  <p class="small muted">Database: ${db.name} · beheerders: ${db.prepare('SELECT COUNT(*) n FROM admin_users').get().n} · wachtlijst: ${db.prepare('SELECT COUNT(*) n FROM waitlist').get().n}</p>
  <label class="f">Nieuw wachtwoord (minimaal 10 tekens)<input type="password" name="password" minlength="10" required autocomplete="new-password"></label>
  <label class="f">Nog een keer<input type="password" name="password2" minlength="10" required autocomplete="new-password"></label>
  ${req.query.fout ? html`<div class="alert error">De twee wachtwoorden zijn niet gelijk of korter dan 10 tekens.</div>` : ''}
  <button class="btn">Opslaan</button></form>` }));
});
r.post('/herstel/:token', (req, res) => {
  if (!resetOk(req.params.token)) return res.redirect('/admin/inloggen');
  const pw = String(req.body.password || '');
  if (pw.length < 10 || pw !== String(req.body.password2 || '')) return res.redirect(`/admin/herstel/${encodeURIComponent(req.params.token)}?fout=1`);
  const u = db.prepare('SELECT * FROM admin_users WHERE email = ?').get(RESET_EMAIL);
  if (u) db.prepare('UPDATE admin_users SET password_hash = ?, active = 1, is_owner = 1 WHERE id = ?').run(session.hashPassword(pw), u.id);
  else db.prepare('INSERT INTO admin_users (name, email, password_hash, is_owner) VALUES (?,?,?,1)').run('Frank van den Bor', RESET_EMAIL, session.hashPassword(pw));
  settings.set('owner_reset_used_' + RESET_HASH.slice(0, 8), true);
  session.clearAttempts && session.clearAttempts('admin:' + req.ip);
  req.session.flash = { type: 'ok', text: 'Je nieuwe wachtwoord is opgeslagen. Log nu in.' };
  res.redirect('/admin/inloggen');
});

r.get('/inloggen', (req, res) => res.send(adminPage(req, { title: 'Inloggen', body: html`<form class="form panel" method="post" action="/admin/inloggen">${csrf(req)}
  ${req.query.fout ? html`<div class="alert error">E-mailadres of wachtwoord klopt niet.</div>` : ''}
  <label class="f">E-mailadres<input type="email" name="email" required autocomplete="username"></label>
  <label class="f">Wachtwoord<input type="password" name="password" required autocomplete="current-password"></label>
  <button class="btn">Inloggen</button></form>` })));
r.post('/inloggen', (req, res) => {
  const key = 'admin:' + req.ip;
  const u = db.prepare('SELECT * FROM admin_users WHERE email = ? AND active = 1').get(String(req.body.email || '').trim().toLowerCase());
  if (session.tooMany(key) || !u || !session.checkPassword(req.body.password, u.password_hash) || !magInMerk(u, req.adminMerk)) { session.failed(key); return res.redirect('/admin/inloggen?fout=1'); }
  req.regenerate();
  req.session = { csrf: crypto.randomBytes(16).toString('hex'), adminId: u.id, adminMerk: req.adminMerk || 'gingergold', customerId: req.session.customerId, cart: req.session.cart };
  db.prepare('UPDATE admin_users SET last_login_at = CURRENT_TIMESTAMP WHERE id = ?').run(u.id);
  req.admin = u; log(req, 'ingelogd');
  res.redirect('/admin');
});

r.use((req, res, next) => (req.admin ? next() : res.redirect('/admin/inloggen')));

r.post('/uitloggen', (req, res) => { req.regenerate(); req.session = { csrf: crypto.randomBytes(16).toString('hex') }; res.redirect('/admin/inloggen'); });
r.get('/wachtwoord', (req, res) => res.send(adminPage(req, { title: 'Wachtwoord wijzigen', body: html`<form class="form panel" method="post" style="max-width:420px">${csrf(req)}
  <label class="f">Huidig wachtwoord<input type="password" name="old" required></label><label class="f">Nieuw wachtwoord (minimaal 10 tekens)<input type="password" name="password" minlength="10" required></label><button class="btn">Opslaan</button></form>` })));
r.post('/wachtwoord', (req, res) => {
  if (!session.checkPassword(req.body.old, req.admin.password_hash) || String(req.body.password).length < 10) { flash(req, 'Niet gelukt: controleer je huidige wachtwoord en kies minimaal 10 tekens.', 'error'); return res.redirect('/admin/wachtwoord'); }
  db.prepare('UPDATE admin_users SET password_hash = ? WHERE id = ?').run(session.hashPassword(req.body.password), req.admin.id);
  log(req, 'wachtwoord gewijzigd'); flash(req, 'Je wachtwoord is gewijzigd.'); res.redirect('/admin');
});

// ---- Dashboard ----
function periodStats(from, to) {
  const o = db.prepare(`SELECT COUNT(*) n, COALESCE(SUM(ROUND((total_cents - COALESCE(shipping_cents,0)) / 1.09)),0) rev, COALESCE(SUM(total_cents),0) gross FROM orders WHERE test_mode = 0 AND status IN ('betaald','verzonden') AND date(paid_at) BETWEEN ? AND ?`).get(from, to);
  const nc = db.prepare(`SELECT COUNT(*) n FROM orders WHERE test_mode = 0 AND status IN ('betaald','verzonden') AND is_first_order = 1 AND date(paid_at) BETWEEN ? AND ?`).get(from, to).n;
  return { orders: o.n, revenue: o.rev, gross: o.gross, newCustomers: nc };
}
function delta(a, b) {
  if (!b) return a ? html`<span class="up">▲ nieuw</span>` : html`<span class="muted">–</span>`;
  const p = Math.round(((a - b) / b) * 100);
  return p >= 0 ? html`<span class="up">▲ ${p}%</span>` : html`<span class="down">▼ ${Math.abs(p)}%</span>`;
}
r.get('/', need('dashboard'), (req, res) => {
  const P = period(req.query);
  const { per, day, realToday, from, to, prevFrom, prevTo } = P;
  const a = periodStats(from, to), b = periodStats(prevFrom, prevTo);
  const list = db.prepare(`SELECT * FROM orders WHERE test_mode = 0 AND status IN ('betaald','verzonden','terugbetaald') AND date(paid_at) BETWEEN ? AND ? ORDER BY paid_at DESC`).all(from, to);
  const items = list.length ? db.prepare(`SELECT oi.order_id, oi.kind, oi.qty, oi.free_reason FROM order_items oi WHERE oi.order_id IN (${list.map(() => '?').join(',')})`).all(...list.map((o) => o.id)) : [];
  const bottles = items.filter((i) => i.kind === 'fles').reduce((t, i) => t + i.qty, 0);
  const shots = items.filter((i) => i.kind === 'shot').reduce((t, i) => t + i.qty, 0);
  const content = (id) => items.filter((i) => i.order_id === id).map((i) => `${i.qty}× ${i.kind === 'fles' ? 'fles 300 ml' : 'shot 30 ml'}${i.free_reason ? ' (gratis)' : ''}`).join(', ');
  const next = delivery.upcoming(1)[0];
  const withOrders = db.prepare("SELECT delivery_date d, COUNT(*) n FROM orders WHERE test_mode = 0 AND delivery_date >= ? AND status IN ('betaald','verzonden') GROUP BY d ORDER BY d LIMIT 1").get(realToday);
  const nd = [withOrders && withOrders.d, next && next.date].filter(Boolean).sort()[0];
  const open = {
    'Mislukte betalingen': [db.prepare("SELECT COUNT(*) n FROM orders WHERE status = 'mislukt'").get().n, '/admin/bestellingen?status=mislukt'],
    'Mails te beantwoorden': [require('../lib/inbox').counts('gingergold').open || 0, '/admin/inbox'],
    'Onbeantwoorde contactberichten': [db.prepare('SELECT COUNT(*) n FROM contact_messages WHERE handled = 0').get().n, '/admin/lijsten#contact'],
    'Mislukte e-mails': [db.prepare("SELECT COUNT(*) n FROM emails WHERE status = 'mislukt'").get().n, '/admin/emails'],
  };
  const openItems = Object.entries(open).filter(([, [n]]) => n);
  res.send(adminPage(req, { title: 'Dashboard', body: html`
  <div class="panel dash">
    ${periodNav(P, '/admin')}
    <div class="kpis">
      <div class="kpi"><div class="l">Omzet excl. btw</div><div class="v">${euro(a.revenue)}</div><div class="small">${delta(a.revenue, b.revenue)}</div></div>
      <div class="kpi"><div class="l">Bestellingen</div><div class="v">${a.orders}</div><div class="small">${delta(a.orders, b.orders)}</div></div>
      <div class="kpi"><div class="l">Flessen · shots</div><div class="v">${bottles} · ${shots}</div></div>
      <div class="kpi"><div class="l">Nieuwe klanten</div><div class="v">${a.newCustomers}</div><div class="small">${delta(a.newCustomers, b.newCustomers)}</div></div>
    </div>
    <p class="small muted" style="margin:6px 0 0">Vergeleken met ${per === 'dag' ? 'dezelfde dag een week eerder' : per === 'week' ? 'de week ervoor' : 'de maand ervoor'}. Omzet is zonder btw en zonder verzendkosten. Telt betaalde bestellingen op de dag van betaling.</p>
  </div>
  <div class="panel">
    <h2>Bestellingen · ${P.label} (${list.length})</h2>
    ${list.length ? html`<div class="olist">${list.map((o) => html`<a class="orow" href="/admin/bestellingen/${o.id}">
      <span class="o-main"><b>${o.first_name} ${o.last_name}</b> <span class="muted small">${klantnr(o.customer_id)} · ${o.number}${o.type === 'abonnement' ? ' · abonnement' : ''}${o.status !== 'betaald' ? ' · ' + o.status : ''}</span><br>
        <span class="small">${content(o.id)}</span> <span class="small muted">· ${T.numDateTime(o.paid_at)} · levering ${T.num(o.delivery_date)}</span></span>
      <span class="o-amt">${euro(o.total_cents)}</span></a>`)}</div>` : html`<p class="muted">Geen bestellingen in deze periode.</p>`}
  </div>
  ${chartPanel(chartQuery(req), { periode: req.query.periode, dag: req.query.dag })}
  <div class="panel small">
    ${nd ? html`Eerstvolgende verzenddag: <a href="/admin/pakdag?date=${nd}"><b>${T.num(nd)}</b></a> · ${(Math.round(delivery.used(nd) * 10) / 10).toLocaleString('nl-NL')} van ${delivery.capacity(nd)} flessen-equivalent` : html`<span class="muted">Geen leverdag gepland.</span>`}
    · ${db.prepare("SELECT COUNT(*) n FROM subscriptions WHERE status = 'actief'").get().n} actieve abonnementen
    ${openItems.length ? html`<br>${openItems.map(([l, [n, href]]) => html`<a href="${href}">${l}: <b>${n}</b></a> `)}` : ''}
  </div>` }));
});

// ---- Leverkalender en leverstatus ----
r.get('/leveren', need('instellingen', 'aanpassen'), (req, res) => {
  const s = settings.all();
  const days = [];
  let d = T.today();
  for (let i = 0; i < 84; i++, d = T.addDays(d, 1)) {
    const ex = db.prepare('SELECT * FROM delivery_days WHERE date = ?').get(d);
    if (s.delivery_weekdays.includes(T.weekday(d)) || ex) days.push({ date: d, ex, open: delivery.isDeliveryDay(d), used: delivery.used(d), cap: delivery.capacity(d) });
  }
  const wd = ['zo', 'ma', 'di', 'wo', 'do', 'vr', 'za'];
  res.send(adminPage(req, { title: 'Leverkalender', body: html`
  <form class="panel form" method="post" action="/admin/leveren">${csrf(req)}
    <h2>Leverstatus</h2>
    <div class="choices">${[['open', 'Open: bestellen voor de eerstvolgende leverdag'], ['pauze', 'Pauze / vakantie'], ['prelaunch', 'Nog niet gestart (pre-launch)']].map(([v, l]) => html`<label><input type="radio" name="delivery_status" value="${v}" ${s.delivery_status === v ? raw('checked') : ''}><span>${l}</span></label>`)}</div>
    <div class="two">
      <label class="f">Eerste leverdag (bij pre-launch)<input type="date" name="first_delivery_date" value="${s.first_delivery_date}"></label>
      <label class="f">Weer leveren vanaf (bij pauze)<input type="date" name="pause_until" value="${s.pause_until}"></label>
    </div>
    <label class="check"><input type="checkbox" name="prelaunch_orders_allowed" value="1" ${s.prelaunch_orders_allowed ? raw('checked') : ''}> <span>In pre-launch al bestellen toestaan (voor de eerste leverdag). Uit = alleen wachtlijst.</span></label>
    <label class="check"><input type="checkbox" name="admin_testmode" value="1" ${s.admin_testmode ? raw('checked') : ''}> <span>Testmodus: als ik in de admin ben ingelogd, kan ik op de site bestellen met een nepbetaling (klanten merken er niets van).</span></label>
    <h2 style="margin-top:12px">Leverdagen en besteltermijn</h2>
    <div class="choices">${[1, 2, 3, 4, 5, 6, 0].map((n) => html`<label><input type="checkbox" name="delivery_weekdays" value="${n}" ${s.delivery_weekdays.includes(n) ? raw('checked') : ''}><span>${T.DAYS[n]}</span></label>`)}</div>
    <div class="two">
      <label class="f">Bestellen tot … dagen vóór de leverdag<input type="number" min="0" max="7" name="cutoff_days_before" value="${s.cutoff_days_before}"></label>
      <label class="f">… tot (uur, 24 = 23:59)<input type="number" min="0" max="24" name="cutoff_hour" value="${s.cutoff_hour}"></label>
    </div>
    <h2 style="margin-top:12px">Capaciteit</h2>
    <label class="f">Maximum per leverdag (flessen-equivalent; 1 shot = 0,1 fles)<input type="number" step="0.5" min="0" name="capacity_per_day" value="${s.capacity_per_day}"></label>
    <label class="check"><input type="checkbox" name="show_remaining" value="1" ${s.show_remaining ? raw('checked') : ''}> <span>Op de site tonen hoeveel er nog beschikbaar is ("nog 12 flessen")</span></label>
    <button class="btn">Opslaan</button>
  </form>
  <div class="panel"><h2>Komende 12 weken</h2>
    <p class="small muted">Zet een dag uit om hem te sluiten (vakantie, feestdag). Wordt direct opgeslagen.</p>
    <div class="scroll-x"><table class="table tight klist"><thead><tr><th>Datum</th><th>Bezetting</th><th>Open</th></tr></thead><tbody>
    ${days.map((x) => html`<tr><td>${wd[T.weekday(x.date)]} ${T.num(x.date)}${x.ex && x.ex.extra ? html` <span class="small muted">extra</span>` : ''}</td>
      <td>${String(Math.round(x.used * 10) / 10).replace(".", ",")} / ${String(x.cap).replace(".", ",")}</td>
      <td><form method="post" action="/admin/leveren/dag" class="sw-form">${csrf(req)}<input type="hidden" name="date" value="${x.date}"><input type="hidden" name="action" value="${x.open ? 'sluiten' : 'openen'}">
        <label class="switch" title="${x.open ? 'Open: klik om te sluiten' : 'Gesloten: klik om te openen'}"><input type="checkbox" ${x.open ? raw('checked') : ''} onchange="ggSwitch(this)"><span></span></label></form></td></tr>`)}
    </tbody></table></div>
    <form class="filters" method="post" action="/admin/leveren/dag" style="margin-top:14px">${csrf(req)}<input type="hidden" name="action" value="extra">
      <label class="f">Extra leverdag toevoegen<input type="date" name="date" required></label><button class="btn small">Toevoegen</button></form>
  </div>` }));
});
r.post('/leveren', need('instellingen', 'aanpassen'), (req, res) => {
  const b = req.body;
  const st = ['open', 'pauze', 'prelaunch'].includes(b.delivery_status) ? b.delivery_status : 'open';
  const changes = {
    delivery_status: st, first_delivery_date: b.first_delivery_date || '', pause_until: b.pause_until || '',
    prelaunch_orders_allowed: !!b.prelaunch_orders_allowed, admin_testmode: !!b.admin_testmode, show_remaining: !!b.show_remaining,
    delivery_weekdays: [].concat(b.delivery_weekdays || []).map(Number).filter((n) => n >= 0 && n <= 6),
    cutoff_days_before: Math.max(0, Math.min(7, Number(b.cutoff_days_before) || 0)), cutoff_hour: Math.max(0, Math.min(24, Number(b.cutoff_hour) || 0)),
    capacity_per_day: Math.max(0, Number(b.capacity_per_day) || 0),
  };
  if (!changes.delivery_weekdays.length) changes.delivery_weekdays = [3];
  for (const [k, v] of Object.entries(changes)) settings.set(k, v);
  log(req, 'leverinstellingen gewijzigd', 'settings', null, changes);
  flash(req, 'Opgeslagen. Abonnementen die op een gesloten dag vallen, schuiven automatisch op (klanten krijgen een mail).');
  res.redirect('/admin/leveren');
});
r.post('/leveren/dag', need('instellingen', 'aanpassen'), (req, res) => {
  const { date, action, value } = req.body;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date || '')) return res.redirect('/admin/leveren');
  const up = (cols) => db.prepare(`INSERT INTO delivery_days (date, closed, extra, capacity, note) VALUES (@date, @closed, @extra, @capacity, @note)
    ON CONFLICT(date) DO UPDATE SET closed = @closed, extra = @extra, capacity = @capacity, note = @note`).run({ date, closed: 0, extra: 0, capacity: null, note: null, ...db.prepare('SELECT closed, extra, capacity, note FROM delivery_days WHERE date = ?').get(date), ...cols });
  if (action === 'sluiten') up({ closed: 1, extra: 0, note: value || null });
  if (action === 'openen') {
    // Gewone leverdag: uitzondering weghalen. Andere dag: als extra leverdag open laten.
    if (settings.get('delivery_weekdays').includes(T.weekday(date))) db.prepare('DELETE FROM delivery_days WHERE date = ?').run(date);
    else up({ extra: 1, closed: 0 });
  }
  if (action === 'maximum') up({ capacity: Number(String(value).replace(',', '.')) || 0 });
  if (action === 'extra') up({ extra: 1, closed: 0 });
  log(req, `leverdag ${action}`, 'delivery_day', null, { date, value });
  require('../lib/jobs').run();
  if (req.get('x-requested-with') === 'fetch') return res.json({ ok: true, open: delivery.isDeliveryDay(date) });
  res.redirect('/admin/leveren');
});

// ---- Producten en prijzen ----
r.get('/producten', need('instellingen', 'aanpassen'), (req, res) => {
  const ps = pricing.products(false);
  const e = (c) => (c / 100).toFixed(2).replace('.', ',');
  res.send(adminPage(req, { title: 'Producten & prijzen', body: html`
  <p class="small muted">Prijzen inclusief btw. Staffels gelden per bestelling, en bij abonnementen per levering. Kostprijs is excl. btw (voor de margegrafieken).</p>
  ${ps.map((p) => html`<form class="panel form" method="post" action="/admin/producten/${p.id}">${csrf(req)}
    <h2>${p.name}</h2>
    <div class="two"><label class="f">Naam<input name="name" value="${p.name}"></label><label class="f">Minimaal aantal<input type="number" name="min_qty" min="1" value="${p.min_qty}"></label></div>
    <label class="f">Omschrijving<input name="description" value="${p.description || ''}"></label>
    <table class="table"><thead><tr><th>Vanaf aantal</th><th>Losse prijs (€)</th><th>Abonnementsprijs (€)</th></tr></thead><tbody>
    ${[...p.tiers, { min: '', price: '', sub_price: '' }].map((t) => html`<tr><td><input name="tier_min" value="${t.min}" style="width:90px"></td><td><input name="tier_price" value="${t.price === '' ? '' : e(t.price)}" style="width:110px"></td><td><input name="tier_sub" value="${t.sub_price === '' ? '' : e(t.sub_price)}" style="width:110px"></td></tr>`)}
    </tbody></table><p class="small muted">Lege rij = nieuwe staffel toevoegen. Maak "vanaf aantal" leeg om een staffel te verwijderen.</p>
    <div class="two"><label class="f">Kostprijs per stuk excl. btw (€)<input name="cost" value="${e(p.cost_cents)}"></label><label class="f">Btw-tarief (%)<input name="vat_rate" value="${p.vat_rate}"></label></div>
    <label class="check"><input type="checkbox" name="active" value="1" ${p.active ? raw('checked') : ''}> <span>Te koop op de site</span></label>
    <button class="btn small">Opslaan</button></form>`)}` }));
});
r.post('/producten/:id', need('instellingen', 'aanpassen'), (req, res) => {
  const b = req.body;
  const cents = (v) => Math.round(Number(String(v || '').replace(',', '.')) * 100);
  const mins = [].concat(b.tier_min), prices = [].concat(b.tier_price), subs = [].concat(b.tier_sub);
  const tiers = mins.map((m, i) => ({ min: Number(m), price: cents(prices[i]), sub_price: cents(subs[i]) })).filter((t) => t.min > 0 && t.price > 0 && t.sub_price > 0).sort((a, c) => a.min - c.min);
  if (!tiers.length) { flash(req, 'Minimaal één staffel nodig.', 'error'); return res.redirect('/admin/producten'); }
  db.prepare('UPDATE products SET name = ?, description = ?, min_qty = ?, tiers = ?, cost_cents = ?, vat_rate = ?, active = ? WHERE id = ?')
    .run(String(b.name), String(b.description || ''), Math.max(1, Number(b.min_qty) || 1), JSON.stringify(tiers), cents(b.cost), Number(String(b.vat_rate).replace(',', '.')) || 9, b.active ? 1 : 0, req.params.id);
  log(req, 'product gewijzigd', 'product', Number(req.params.id), { tiers });
  flash(req, 'Prijzen opgeslagen.'); res.redirect('/admin/producten');
});

// ---- Algemene instellingen ----
const GENERAL = [
  ['shipping_cents', 'Verzendkosten flessen / grote bestelling, €', 'euro'],
  ['carrier_bottles', 'Vervoerder voor flessen (bijv. PostNL of Trunkrs)', 'text'],
  ['shipping_shots_cents', 'Verzendkosten alleen shots (PostNL brievenbuspakje), €', 'euro'],
  ['shipping_shots_max', 'Maximaal aantal shots in een brievenbuspakje', 'number'],
  ['vat_rate', 'Btw-tarief (%)', 'number'],
  ['banner_text', 'Eigen tekst in de balk bovenaan (leeg = automatisch de leverdag)', 'text'],
  ['whatsapp_number', 'WhatsApp-nummer (bijv. 31612345678)', 'text'],
  ['contact_email', 'Contact e-mailadres', 'text'],
  ['instagram_url', 'Instagram-link', 'text'], ['tiktok_url', 'TikTok-link', 'text'],
  ['company_line', 'Bedrijfsregel (footer en factuur)', 'text'], ['kvk', 'KvK-nummer', 'text'], ['btw', 'Btw-nummer', 'text'], ['address', 'Adres', 'text'],
  ['best_before_days', 'Houdbaarheid na persen (dagen, voor batches)', 'number'],
  ['ginger_g_per_bottle', 'Gram gember per fles (productielijst)', 'number'], ['lemon_g_per_bottle', 'Gram citroen per fles (productielijst)', 'number'],
  ['attribution_days', 'Herkomst onthouden (dagen)', 'number'],
  ['zenvoices_email', 'Zenvoices-aanleveradres verkoopfacturen', 'text'],
  ['zenvoices_auto', 'Facturen automatisch naar Zenvoices sturen', 'bool'],
  ['trustpilot_on', 'Trustpilot: klanten uitnodigen voor een review (BCC bij de mail "Je bestelling is onderweg")', 'bool'],
  ['trustpilot_bcc', 'Trustpilot-uitnodigingsadres (BCC)', 'text'],
  ['trustpilot_site', 'Trustpilot-blok op de homepage tonen', 'bool'],
  ['organic_enabled', '"Biologisch" tonen op de site (ALLEEN met Skal-certificaat!)', 'bool'],
];
r.get('/instellingen', need('instellingen', 'aanpassen'), (req, res) => {
  const s = settings.all();
  res.send(adminPage(req, { title: 'Instellingen', body: html`<form class="panel form" method="post">${csrf(req)}
    ${GENERAL.map(([k, label, type]) => type === 'bool'
      ? html`<label class="check"><input type="checkbox" name="${k}" value="1" ${s[k] ? raw('checked') : ''}> <span>${label}</span></label>`
      : html`<label class="f">${label}<input name="${k}" value="${type === 'euro' ? (s[k] / 100).toFixed(2).replace('.', ',') : s[k]}"></label>`)}
    <button class="btn">Opslaan</button></form>
    <div class="panel"><h2>Koppelingen</h2>
      <dl class="kv"><dt>Betalen</dt><dd>${payStatus()}${req.admin.is_owner ? html` · <a href="/admin/instellingen/betalen">ICEPAY koppelen</a>` : ''}</dd>
      <dt>E-mail versturen</dt><dd>${process.env.MAILCHIMP_TRANSACTIONAL_KEY ? 'via Mailchimp' : require('../lib/inbox').sendReady() ? 'via TransIP Mailservice (zelfde als de inbox)' : 'nog niet gekoppeld (mails blijven in de wachtrij)'}</dd></dl>
      <p class="small muted">Sleutels worden alleen op de server bewaard en nooit getoond.</p></div>` }));
});

// ---- Betalen: ICEPAY koppelen (alleen hoofdbeheerder) ----
function payStatus() {
  const payments = require('../lib/payments');
  if (payments.provider === 'stripe') return payments.mode === 'live' ? 'Stripe (LIVE)' : 'Stripe (test)';
  if (payments.provider === 'icepay') return settings.get('icepay_live') ? 'ICEPAY gekoppeld · LIVE (echt geld)' : 'ICEPAY gekoppeld · testomgeving';
  return 'nog niet gekoppeld';
}
r.get('/instellingen/betalen', ownerOnly, (req, res) => {
  const payments = require('../lib/payments');
  const c = payments.icepayConfig();
  const fromEnv = (k) => (process.env[k] ? html` <span class="small muted">(staat in .env op de server)</span>` : '');
  const base = process.env.BASE_URL || `${req.protocol}://${req.get('host')}`;
  res.send(adminPage(req, { title: 'Betalen koppelen (ICEPAY)', body: html`<p class="small"><a href="/admin/instellingen">‹ Instellingen</a></p>
  <div class="panel"><h2>Nu</h2><dl class="kv"><dt>Status</dt><dd>${payStatus()}</dd>
    <dt>Bestellen voor klanten</dt><dd>${delivery.orderingOpen() && !require('../lib/testmode').on() ? 'open' : 'dicht (wachtlijst)'}</dd>
    <dt>Abonnementen afschrijven</dt><dd>${settings.get('icepay_recurring') ? 'aan' : 'nog niet (ICEPAY moet dit eerst aanzetten)'}</dd></dl></div>
  <form class="panel form" method="post" autocomplete="off">${csrf(req)}
    <h2>1. Sleutels uit het ICEPAY Portal</h2>
    <p class="small">In het ICEPAY Portal: <b>Merchants › View Merchant</b>. Neem de <b>Merchant ID</b> en het <b>Merchant Secret</b> over.</p>
    <label class="f">Merchant ID${fromEnv('ICEPAY_MERCHANT_ID')}<input name="icepay_merchant_id" value="${c.id}" autocomplete="off"></label>
    <label class="f">Merchant Secret${fromEnv('ICEPAY_MERCHANT_SECRET')}<input type="password" name="icepay_merchant_secret" placeholder="${c.secret ? '•••••••• (ingevuld, laat leeg om te houden)' : ''}" autocomplete="new-password"></label>
    <h2>2. Test of echt</h2>
    <label class="check"><input type="checkbox" name="icepay_live" value="1" ${settings.get('icepay_live') ? raw('checked') : ''}> <span>LIVE: klanten betalen met echt geld. Alleen aanzetten als de merchant in het ICEPAY Portal ook op live staat.</span></label>
    <label class="check"><input type="checkbox" name="icepay_recurring" value="1" ${settings.get('icepay_recurring') ? raw('checked') : ''}> <span>ICEPAY heeft automatisch afschrijven (SEPA-incasso via de API) voor mij aangezet. Pas dan kunnen klanten een abonnement afsluiten.</span></label>
    <p class="small muted">Webhook-adres (vult de webshop zelf in bij elke betaling): ${base}/icepay/webhook</p>
    <div class="ib-btns"><button class="btn">Opslaan</button> <button class="btn ghost" name="test" value="1">Opslaan en testen</button></div>
  </form>
  <p class="small muted">De webshop zelf blijft op de wachtlijst tot je bij Leverkalender bestellen opent. Met de testmodus kun je als beheerder alvast proefbestellen.</p>` }));
});
r.post('/instellingen/betalen', ownerOnly, async (req, res) => {
  if (req.body.icepay_merchant_id !== undefined) settings.set('icepay_merchant_id', String(req.body.icepay_merchant_id).trim());
  if (req.body.icepay_merchant_secret) settings.set('icepay_merchant_secret', String(req.body.icepay_merchant_secret).trim());
  settings.set('icepay_live', !!req.body.icepay_live);
  settings.set('icepay_recurring', !!req.body.icepay_recurring);
  log(req, 'betaalkoppeling gewijzigd', 'settings', null, { icepay_live: !!req.body.icepay_live, icepay_recurring: !!req.body.icepay_recurring });
  if (!req.body.test) { flash(req, 'Opgeslagen.'); return res.redirect('/admin/instellingen/betalen'); }
  try {
    const methods = await require('../lib/payments').icepayTest();
    flash(req, `ICEPAY werkt. Betaalmethodes: ${methods.join(', ') || 'geen gevonden'}.`);
  } catch (e) { flash(req, 'ICEPAY lukt niet: ' + e.message, 'error'); }
  res.redirect('/admin/instellingen/betalen');
});
r.post('/instellingen', need('instellingen', 'aanpassen'), (req, res) => {
  const changes = {};
  for (const [k, , type] of GENERAL) {
    const v = req.body[k];
    changes[k] = type === 'bool' ? !!v : type === 'euro' ? Math.round(Number(String(v || '0').replace(',', '.')) * 100) : type === 'number' ? Number(String(v || '0').replace(',', '.')) : String(v || '').trim();
    settings.set(k, changes[k]);
  }
  log(req, 'instellingen gewijzigd', 'settings', null, changes);
  flash(req, 'Instellingen opgeslagen.'); res.redirect('/admin/instellingen');
});

// ---- Gebruikers en rechten (alleen hoofdbeheerder) ----
function permForm(req, u = {}) {
  const p = u.permissions ? JSON.parse(u.permissions) : {};
  return html`<table class="table perm-table"><tbody>${SECTIONS.map(([key, label, levels]) => html`<tr><td>${label}</td><td>
    <div class="choices"><label><input type="radio" name="p_${key}" value="" ${!p[key] ? raw('checked') : ''}><span>geen</span></label>
    ${levels.map((l) => html`<label><input type="radio" name="p_${key}" value="${l}" ${p[key] === l ? raw('checked') : ''}><span>${l}</span></label>`)}</div></td></tr>`)}</tbody></table>`;
}
const readPerms = (b) => Object.fromEntries(SECTIONS.map(([k]) => [k, b[`p_${k}`]]).filter(([, v]) => v));
r.get('/gebruikers', ownerOnly, (req, res) => {
  const users = db.prepare('SELECT * FROM admin_users ORDER BY is_owner DESC, name').all();
  res.send(adminPage(req, { title: 'Gebruikers en rechten', body: html`
  <div class="panel scroll-x"><table class="table"><thead><tr><th>Naam</th><th>E-mail</th><th>Rol</th><th>Laatst ingelogd</th><th></th></tr></thead><tbody>
  ${users.map((u) => html`<tr><td>${u.name}</td><td>${u.email}</td><td>${u.is_owner ? 'hoofdbeheerder' : Object.keys(JSON.parse(u.permissions || '{}')).length + ' onderdelen'}${u.active ? '' : html` <span class="badge warn">ingetrokken</span>`}</td><td>${T.numDateTime(u.last_login_at)}</td><td>${u.is_owner ? '' : html`<a href="/admin/gebruikers/${u.id}">Aanpassen</a>`}</td></tr>`)}
  </tbody></table></div>
  <form class="panel form" method="post" action="/admin/gebruikers">${csrf(req)}<h2>Medewerker toevoegen</h2>
    <div class="two"><label class="f">Naam<input name="name" required></label><label class="f">E-mailadres<input type="email" name="email" required></label></div>
    <label class="f">Tijdelijk wachtwoord (minimaal 10 tekens; laat de medewerker het daarna zelf wijzigen)<input name="password" minlength="10" required></label>
    <label class="f">Kant-en-klare rol (daarna per vinkje aan te passen)<select name="preset"><option value="">Zelf kiezen hieronder</option>${Object.keys(PRESETS).map((k) => html`<option>${k}</option>`)}</select></label>
    ${permForm(req)}<button class="btn">Toevoegen</button></form>` }));
});
r.post('/gebruikers', ownerOnly, (req, res) => {
  const b = req.body;
  if (String(b.password || '').length < 10) { flash(req, 'Wachtwoord moet minimaal 10 tekens zijn.', 'error'); return res.redirect('/admin/gebruikers'); }
  const perms = PRESETS[b.preset] ? { ...PRESETS[b.preset], ...readPerms(b) } : readPerms(b);
  try {
    const id = db.prepare('INSERT INTO admin_users (name, email, password_hash, permissions) VALUES (?,?,?,?)').run(b.name, String(b.email).toLowerCase(), session.hashPassword(b.password), JSON.stringify(perms)).lastInsertRowid;
    log(req, 'gebruiker toegevoegd', 'admin_user', id, { name: b.name, perms });
    flash(req, `${b.name} is toegevoegd.`);
  } catch (e) { flash(req, 'Dit e-mailadres bestaat al.', 'error'); }
  res.redirect('/admin/gebruikers');
});
r.get('/gebruikers/:id', ownerOnly, (req, res) => {
  const u = db.prepare('SELECT * FROM admin_users WHERE id = ? AND is_owner = 0').get(req.params.id);
  if (!u) return res.redirect('/admin/gebruikers');
  res.send(adminPage(req, { title: u.name, body: html`<form class="panel form" method="post">${csrf(req)}
    <div class="two"><label class="f">Naam<input name="name" value="${u.name}"></label><label class="f">E-mailadres<input type="email" name="email" value="${u.email}"></label></div>
    <label class="f">Nieuw wachtwoord <span class="opt">(leeg = niet wijzigen)</span><input name="password" minlength="10"></label>
    <label class="check"><input type="checkbox" name="active" value="1" ${u.active ? raw('checked') : ''}> <span>Toegang actief (uitvinken = direct intrekken)</span></label>
    ${permForm(req, u)}<button class="btn">Opslaan</button></form>` }));
});
r.post('/gebruikers/:id', ownerOnly, (req, res) => {
  const b = req.body;
  const u = db.prepare('SELECT * FROM admin_users WHERE id = ? AND is_owner = 0').get(req.params.id);
  if (!u) return res.redirect('/admin/gebruikers');
  db.prepare('UPDATE admin_users SET name = ?, email = ?, active = ?, permissions = ? WHERE id = ?').run(b.name, String(b.email).toLowerCase(), b.active ? 1 : 0, JSON.stringify(readPerms(b)), u.id);
  if (String(b.password || '').length >= 10) db.prepare('UPDATE admin_users SET password_hash = ? WHERE id = ?').run(session.hashPassword(b.password), u.id);
  if (!b.active) db.prepare("DELETE FROM sessions WHERE data LIKE ?").run(`%"adminId":${u.id}%`);
  log(req, 'gebruiker gewijzigd', 'admin_user', u.id, { active: !!b.active, perms: readPerms(b) });
  flash(req, 'Opgeslagen.'); res.redirect('/admin/gebruikers');
});

r.get('/logboek', ownerOnly, (req, res) => {
  const rows = db.prepare('SELECT * FROM audit_log ORDER BY id DESC LIMIT 300').all();
  res.send(adminPage(req, { title: 'Logboek', body: html`<div class="panel scroll-x"><table class="table"><thead><tr><th>Wanneer</th><th>Wie</th><th>Wat</th><th>Details</th></tr></thead><tbody>
    ${rows.map((x) => html`<tr><td>${T.numDateTime(x.created_at)}</td><td>${x.who}</td><td>${x.action}${x.entity ? html` <span class="muted small">${x.entity} ${x.entity_id || ''}</span>` : ''}</td><td class="wrap small muted">${(x.details || '').slice(0, 300)}</td></tr>`)}
  </tbody></table></div>` }));
});

r.use(require('./admin-orders'));
r.use(require('./admin-customers'));
r.use(require('./admin-referral'));
r.use(require('./admin-challenge'));
r.use(require('./admin-inbox'));
r.use(require('./admin-kortingen'));

module.exports = r;

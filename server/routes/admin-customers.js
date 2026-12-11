// Admin: klanten, abonnementen, berichten, lijsten, e-mails en rapportages.
const express = require('express');
const db = require('../lib/db');
const T = require('../lib/time');
const delivery = require('../lib/delivery');
const pricing = require('../lib/pricing');
const SUB = require('../lib/subscriptions');
const mail = require('../lib/mail');
const { can, log } = require('../lib/admin-auth');
const { html, raw, euro } = require('../lib/html');
const { adminPage } = require('../views/admin-layout');
const { statusBadge, freqChoices } = require('../views/account');
const { csrf, flash, need, csv, klantnr, klantIdFromQuery } = require('./admin-common');

const r = express.Router();
const hide = (req) => can(req.admin, 'contact_verbergen');
const contact = (req, v) => (hide(req) ? '•••' : v);
const itemsText = (its) => its.map((i) => { const p = pricing.product(i.product_id); return p ? `${i.qty}× ${p.kind}` : ''; }).join(', ');

// ---- Klanten ----
// Wijzigingslog van abonnementen: wanneer, wat, door wie.
const logTable = (ev) => (ev.length ? html`<div class="scroll-x"><table class="table tight logt"><thead><tr><th>Wanneer</th><th>Wijziging</th><th>Door</th></tr></thead><tbody>
  ${ev.map((e) => html`<tr><td>${T.numDateTime(e.created_at)}</td><td class="wrap">${SUB.describeEvent(e)}</td><td>${SUB.whoText(e)}</td></tr>`)}</tbody></table></div>` : html`<p class="muted small">Nog geen wijzigingen.</p>`);
// Korte datum voor smalle tabellen op de telefoon: 09-12-26.
const kort = (d) => { const x = T.num(d); return x ? x.slice(0, 6) + x.slice(8) : ''; };
const R_NL = require('../lib/referral').STATUS_NL;
const iplog = require('../lib/iplog');
const settings = require('../lib/settings');
const SORTS = { nr: 'c.id', naam: 'c.last_name COLLATE NOCASE', sinds: 'c.created_at', best: 'n', besteed: 'spent' };
r.get('/klanten', need('klanten'), (req, res) => {
  const sort = SORTS[req.query.sort] ? req.query.sort : 'sinds';
  const dir = req.query.dir === 'op' ? 'op' : 'af';
  const kid = klantIdFromQuery(req.query.zoek);
  const z = req.query.zoek ? `%${req.query.zoek}%` : null;
  const rows = db.prepare(`SELECT c.*, (SELECT COUNT(*) FROM orders o WHERE o.customer_id = c.id AND o.status IN ('betaald','verzonden')) n,
    (SELECT COALESCE(SUM(total_cents - refunded_cents),0) FROM orders o WHERE o.customer_id = c.id AND o.status IN ('betaald','verzonden','terugbetaald')) spent,
    (SELECT COUNT(*) FROM subscriptions s WHERE s.customer_id = c.id AND s.status IN ('actief','gepauzeerd')) subs
    FROM customers c ${z ? 'WHERE c.email LIKE ? OR c.first_name LIKE ? OR c.last_name LIKE ? OR c.postcode LIKE ? OR c.id IN (SELECT customer_id FROM orders WHERE number LIKE ?) OR c.id = ?' : ''}
    ORDER BY ${SORTS[sort]} ${dir === 'op' ? 'ASC' : 'DESC'}, c.id DESC LIMIT 300`).all(...(z ? [z, z, z, z, z, kid || -1] : []));
  // Kolomkop = sorteerknop; nog een keer tikken draait de volgorde om.
  const th = (key, label, cls = '') => {
    const active = sort === key;
    const q = new URLSearchParams({ ...(req.query.zoek ? { zoek: req.query.zoek } : {}), sort: key, dir: active && dir === 'af' ? 'op' : 'af' });
    return html`<th class="${cls}"><a class="sort ${active ? 'on' : ''}" href="?${q.toString()}">${label}${active ? (dir === 'op' ? ' ▲' : ' ▼') : ''}</a></th>`;
  };
  res.send(adminPage(req, { title: 'Klanten', body: html`
  <form class="filters"><input type="hidden" name="sort" value="${sort}"><input type="hidden" name="dir" value="${dir}"><input name="zoek" placeholder="Klantnummer, naam, e-mail, postcode" value="${req.query.zoek || ''}"><button class="btn small">Zoek</button></form>
  <p class="small muted abo-legend"><span class="abo-dot"></span>= abonnee</p>
  <div class="panel scroll-x show-m klist-p"><table class="table tight klist"><thead><tr>${th('nr', 'Nr')}${th('naam', 'Naam')}${th('sinds', 'Sinds')}${th('best', 'Best.', 'r')}${th('besteed', 'Besteed', 'r')}</tr></thead><tbody>
  ${rows.map((c) => html`<tr><td class="gold">${klantnr(c.id)}</td><td class="nm"><a href="/admin/klanten/${c.id}">${c.subs ? html`<span class="abo-dot" title="abonnee"></span>` : ''}${c.first_name || ''} ${c.last_name || ''}</a></td><td>${T.num(c.created_at)}</td><td class="r">${c.n}</td><td class="r">${euro(c.spent)}</td></tr>`)}
  </tbody></table>${!rows.length ? html`<p class="muted">Geen klanten gevonden.</p>` : ''}</div>
  <div class="panel scroll-x hide-m"><table class="table"><thead><tr>${th('nr', 'Klantnr')}${th('naam', 'Naam')}<th>E-mail</th><th>Plaats</th>${th('best', 'Bestellingen')}${th('besteed', 'Besteed')}<th>Abonnee</th><th>Account</th><th>Bron</th>${th('sinds', 'Klant sinds')}</tr></thead><tbody>
  ${rows.map((c) => html`<tr><td>${klantnr(c.id)}</td><td><a href="/admin/klanten/${c.id}">${c.first_name || ''} ${c.last_name || ''}</a></td><td>${contact(req, c.email)}</td><td>${c.city || ''}</td><td>${c.n}</td><td>${euro(c.spent)}</td><td>${c.subs ? 'Ja' : 'Nee'}</td><td>${c.password_hash ? 'ja' : 'gast'}</td><td class="small muted">${c.source || c.how_found || ''}</td><td>${T.num(c.created_at)}</td></tr>`)}
  </tbody></table></div>` }));
});

r.get('/klanten/:id', need('klanten'), (req, res) => {
  const c = db.prepare('SELECT * FROM customers WHERE id = ?').get(req.params.id);
  if (!c) return res.redirect('/admin/klanten');
  const os = db.prepare('SELECT * FROM orders WHERE customer_id = ? ORDER BY id DESC').all(c.id);
  const subs = db.prepare('SELECT * FROM subscriptions WHERE customer_id = ? ORDER BY id DESC').all(c.id);
  const mails = db.prepare('SELECT * FROM emails WHERE customer_id = ? ORDER BY id DESC LIMIT 50').all(c.id);
  const ev = SUB.eventsFor('s.customer_id = ?', c.id);
  const refBy = db.prepare("SELECT r.*, a.first_name, a.last_name FROM referrals r JOIN customers a ON a.id = r.referrer_customer_id WHERE r.referred_customer_id = ?").get(c.id);
  const refSum = db.prepare("SELECT COUNT(*) n, SUM(status = 'approved') ok FROM referrals WHERE referrer_customer_id = ?").get(c.id);
  const rewardsAv = db.prepare("SELECT COUNT(*) n FROM rewards WHERE customer_id = ? AND status = 'available'").get(c.id).n;
  // Frank (9 dec): zien wie iemand heeft aangebracht, met welke IP-adressen, en de laatste IP's van de klant zelf.
  const brought = db.prepare(`SELECT r.status, r.created_at, r.reject_reason, b.id, b.first_name, b.last_name FROM referrals r JOIN customers b ON b.id = r.referred_customer_id
    WHERE r.referrer_customer_id = ? ORDER BY r.id DESC`).all(c.id);
  const ips = iplog.recent(c.id, 15);
  const myIps = new Set(iplog.ipsOf(c.id));
  const byIps = refBy ? new Set(iplog.ipsOf(refBy.referrer_customer_id)) : new Set();
  const paid = os.filter((o) => ['betaald', 'verzonden', 'terugbetaald'].includes(o.status));
  const edit = can(req.admin, 'klanten', 'aanpassen');
  res.send(adminPage(req, { title: `${c.first_name || ''} ${c.last_name || ''} · ${klantnr(c.id)}`, body: html`
  ${req.query.bewerk && edit ? html`<form class="panel form" method="post" action="/admin/klanten/${c.id}">${csrf(req)}<h2>Gegevens aanpassen</h2>
      ${hide(req) ? html`<p class="muted">Contactgegevens zijn verborgen voor jouw account.</p>` : html`
      <label class="f">E-mail<input name="email" value="${c.email}"></label>
      <div class="two"><label class="f">Voornaam<input name="first_name" value="${c.first_name || ''}"></label><label class="f">Achternaam<input name="last_name" value="${c.last_name || ''}"></label></div>
      <div class="two"><label class="f">Straat<input name="street" value="${c.street || ''}"></label><label class="f">Huisnummer<input name="house_number" value="${c.house_number || ''}"></label></div>
      <div class="two"><label class="f">Postcode<input name="postcode" value="${c.postcode || ''}"></label><label class="f">Plaats<input name="city" value="${c.city || ''}"></label></div>
      <div class="two"><label class="f">Telefoon<input name="phone" value="${c.phone || ''}"></label><label class="f">Bedrijf / btw<input name="company" value="${c.company || ''}"></label></div>`}
      <label class="f">Herkomst<input name="source" value="${c.source || ''}"></label>
      <label class="f">Notities<textarea name="notes">${c.notes || ''}</textarea></label>
      <div class="row-actions"><button class="btn small">Opslaan</button> <a class="btn small ghost" href="/admin/klanten/${c.id}">Annuleren</a></div></form>` : html`
  <div class="panel klant-card">
    <div class="kc-head"><div><span class="m-id">${klantnr(c.id)}</span> <b>${c.first_name || ''} ${c.last_name || ''}</b>${c.company ? html` · ${c.company}` : ''}${subs.some((x) => ['actief', 'gepauzeerd'].includes(x.status)) ? html` <span class="abo-flag" title="abonnee"><span class="abo-dot"></span>abonnee</span>` : ''}</div>
      ${edit ? html`<a class="btn small ghost" href="/admin/klanten/${c.id}?bewerk=1">Aanpassen</a>` : ''}</div>
    ${hide(req) ? html`<p class="muted small">Contactgegevens zijn verborgen voor jouw account.</p>` : html`<p class="kc-lines">${c.street || ''} ${c.house_number || ''}, ${c.postcode || ''} ${c.city || ''}<br>
      <a href="mailto:${c.email}">${c.email}</a>${c.phone ? html` · <a href="tel:${c.phone}">${c.phone}</a>` : ''}</p>`}
    <dl class="kv compact">
      <dt>Besteed</dt><dd>${euro(paid.reduce((t, o) => t + o.total_cents - o.refunded_cents, 0))} · ${paid.length} ${paid.length === 1 ? 'bestelling' : 'bestellingen'}</dd>
      <dt>Abonnee</dt><dd>${subs.some((x) => x.status === 'actief') ? 'Ja' : 'Nee'}</dd>
      <dt>Klant sinds</dt><dd>${T.num(String(c.created_at).slice(0, 10))}</dd>
      <dt>Account</dt><dd>${c.password_hash ? 'ja' : 'gast'} · nieuwsbrief ${c.newsletter ? 'ja' : 'nee'}${c.free_shot_available ? ' · gratis shot tegoed' : ''}</dd>
      <dt>Herkomst</dt><dd>${c.source || c.how_found || '–'}${c.how_found_other ? ` (${c.how_found_other})` : ''}</dd>
      <dt>Vriendencode</dt><dd>${c.referral_code || '–'}${c.referral_blocked ? html` <span class="st st-mislukt">geblokkeerd</span>` : ''}${refSum.n ? html` · ${refSum.n} aangebracht (${refSum.ok || 0} goed)` : ''}${rewardsAv ? ` · ${rewardsAv} beloning${rewardsAv === 1 ? '' : 'en'}` : ''}
        ${c.referral_code && can(req.admin, 'referral', 'aanpassen') ? html`<form method="post" action="/admin/vrienden/blokkeren/${c.id}" style="display:inline">${csrf(req)}${c.referral_blocked ? '' : html`<input type="hidden" name="on" value="1">`}<button class="linkbtn small">${c.referral_blocked ? 'vrijgeven' : 'blokkeren'}</button></form>` : ''}</dd>
      ${refBy ? html`<dt>Via vriend</dt><dd><a href="/admin/klanten/${refBy.referrer_customer_id}">${refBy.first_name} ${refBy.last_name}</a> · ${R_NL[refBy.status] || refBy.status}${!hide(req) && [...myIps].some((ip) => byIps.has(ip)) ? html` · <span class="ip-same">zelfde IP-adres</span>` : ''}</dd>` : ''}
      ${c.notes ? html`<dt>Notities</dt><dd>${c.notes}</dd>` : ''}
    </dl>
    <p class="small" style="margin:8px 0 0"><a href="/admin/berichten?doel=klant&klant=${c.id}">Bericht sturen</a></p>
  </div>`}
  <div>
    <div>
      <div class="panel"><h2>Bestellingen</h2>${os.length ? html`<div class="scroll-x"><table class="table tight klist olist-t"><thead><tr><th>Nr</th><th>Betaald</th><th>Lever</th><th class="r">Bedrag</th><th>Status</th></tr></thead><tbody>
        ${os.map((o) => html`<tr><td><a class="nrlink" href="/admin/bestellingen/${o.id}">${o.number}</a></td><td>${o.paid_at ? kort(String(o.paid_at).slice(0, 10)) : '–'}</td><td>${kort(o.delivery_date)}</td><td class="r">${euro(o.total_cents)}</td><td><span class="st st-${o.status}">${o.status}</span></td></tr>`)}
      </tbody></table></div>` : html`<p class="muted">Nog geen.</p>`}</div>
      <div class="panel"><h2>Abonnementen</h2>${subs.length ? subs.map((s) => html`<p><a href="/admin/abonnementen/${s.id}">${SUB.freqText(s.frequency_weeks)}</a> ${statusBadge(s.status)} <span class="small muted">${itemsText(SUB.items(s))}${s.next_delivery && s.status === 'actief' ? ` · volgende ${T.num(s.next_delivery)}` : ''}</span></p>`) : html`<p class="muted">Geen.</p>`}</div>
      ${subs.length ? html`<details class="panel logbox"><summary><h2>Wijzigingen abonnement <span class="small muted">(${ev.length})</span></h2></summary>${logTable(ev)}</details>` : ''}
      <div class="panel"><h2>Verstuurde e-mails</h2>${mails.map((m) => html`<p class="small" style="margin:3px 0">${T.numDateTime(m.created_at)} · ${m.subject} <span class="muted">(${m.status})</span></p>`)}</div>
      ${brought.length ? html`<div class="panel"><h2>Aangebracht <span class="small muted">(${brought.length})</span></h2><div class="scroll-x"><table class="table tight klist"><thead><tr><th>Nr</th><th>Naam</th><th>Sinds</th><th>Status</th>${hide(req) ? '' : html`<th>IP</th>`}</tr></thead><tbody>
        ${brought.map((b) => { const bi = iplog.ipsOf(b.id); return html`<tr><td class="gold">${klantnr(b.id)}</td><td class="nm"><a href="/admin/klanten/${b.id}">${b.first_name} ${b.last_name}</a></td><td>${kort(String(b.created_at).slice(0, 10))}</td>
          <td><span class="st ${b.status === 'approved' ? 'st-betaald' : ['rejected', 'revoked', 'expired'].includes(b.status) ? 'st-mislukt' : 'st-open'}">${R_NL[b.status] || b.status}</span></td>
          ${hide(req) ? '' : html`<td class="small ipcell">${bi.length ? bi.slice(0, 3).map((ip) => html`<span class="${myIps.has(ip) ? 'ip-same' : ''}">${ip}</span>`) : html`<span class="muted">–</span>`}</td>`}</tr>`; })}
      </tbody></table></div>${hide(req) ? '' : html`<p class="small muted" style="margin:6px 0 0"><span class="ip-same">rood</span> = zelfde IP-adres als ${c.first_name || 'deze klant'}.</p>`}</div>` : ''}
      ${hide(req) ? '' : html`<details class="panel logbox" ${ips.length ? raw('open') : ''}><summary><h2>IP-adressen <span class="small muted">(laatste ${ips.length})</span></h2></summary>
        ${ips.length ? html`<div class="scroll-x"><table class="table tight klist iplist"><thead><tr><th>Datum</th><th>Wat</th><th>IP-adres</th><th>Ook bij</th></tr></thead><tbody>
        ${ips.map((x) => { const others = iplog.othersOn(x.ip, c.id); const sameRef = byIps.has(x.ip); return html`<tr><td>${String(x.created_at).slice(8, 10)}-${String(x.created_at).slice(5, 7)} ${String(x.created_at).slice(11, 16)}</td><td>${x.event === 'bestelling' ? 'Best.' : iplog.EVENT_NL[x.event] || x.event}${x.order_id ? html` <a class="small" href="/admin/bestellingen/${x.order_id}">›</a>` : ''}</td>
          <td class="${others.length || sameRef ? 'ip-same' : ''}">${x.ip}</td><td class="small">${others.length ? others.map((o, i) => html`${i ? ', ' : ''}<a href="/admin/klanten/${o.id}">${o.first_name} ${String(o.last_name || '').split(' ').pop().slice(0, 1)}.</a>`) : html`<span class="muted">–</span>`}</td></tr>`; })}
        </tbody></table></div>` : html`<p class="muted small">Nog geen IP-adressen bekend.</p>`}
        <p class="small muted" style="margin:6px 0 0">Bij account aanmaken, inloggen en bestellen. Wordt na ${settings.get('ip_retention_months')} maanden automatisch verwijderd.</p></details>`}
    </div>
  </div>` }));
});
r.post('/klanten/:id', need('klanten', 'aanpassen'), (req, res) => {
  const b = req.body; const id = Number(req.params.id);
  if (!hide(req)) db.prepare('UPDATE customers SET email = ?, first_name = ?, last_name = ?, street = ?, house_number = ?, postcode = ?, city = ?, phone = ?, company = ? WHERE id = ?')
    .run(String(b.email).trim().toLowerCase(), b.first_name, b.last_name, b.street, b.house_number, String(b.postcode || '').toUpperCase(), b.city, b.phone, b.company, id);
  db.prepare('UPDATE customers SET source = ?, notes = ? WHERE id = ?').run(b.source || null, b.notes || null, id);
  log(req, 'klant gewijzigd', 'customer', id);
  flash(req, 'Opgeslagen.'); res.redirect('/admin/klanten/' + id);
});

// ---- Abonnementen ----
r.get('/abonnementen', need('abonnementen'), (req, res) => {
  const st = req.query.status || '';
  const rows = db.prepare(`SELECT s.*, c.first_name, c.last_name FROM subscriptions s JOIN customers c ON c.id = s.customer_id ${st ? 'WHERE s.status = ?' : "WHERE s.status != 'wacht_op_betaling'"} ORDER BY s.id DESC`).all(...(st ? [st] : []));
  res.send(adminPage(req, { title: 'Abonnementen', body: html`
  <form class="filters"><select name="status" onchange="this.form.submit()"><option value="">Alle</option>${['actief', 'gepauzeerd', 'opgezegd', 'wacht_op_betaling'].map((s) => html`<option ${st === s ? raw('selected') : ''}>${s}</option>`)}</select></form>
  <div class="panel scroll-x"><table class="table"><thead><tr><th>Klant</th><th>Inhoud</th><th>Frequentie</th><th>Volgende verzenddag</th><th>Per levering</th><th>Status</th></tr></thead><tbody>
  ${rows.map((s) => html`<tr><td><a href="/admin/abonnementen/${s.id}">${s.first_name} ${s.last_name}</a></td><td class="small">${itemsText(SUB.items(s))}</td><td>${SUB.freqText(s.frequency_weeks)}</td><td>${s.status === 'actief' ? T.num(s.next_delivery) : s.pause_until ? `pauze tot ${T.num(s.pause_until)}` : '–'}</td><td>${euro(SUB.quoteFor(s).total_cents)}</td><td>${statusBadge(s.status)}</td></tr>`)}
  </tbody></table></div>` }));
});
r.get('/abonnementen/:id', need('abonnementen'), (req, res) => {
  const s = SUB.get(Number(req.params.id));
  if (!s) return res.redirect('/admin/abonnementen');
  const c = db.prepare('SELECT * FROM customers WHERE id = ?').get(s.customer_id);
  const ev = SUB.eventsFor('e.subscription_id = ?', s.id);
  const os = db.prepare('SELECT * FROM orders WHERE subscription_id = ? ORDER BY id DESC').all(s.id);
  const edit = can(req.admin, 'abonnementen', 'aanpassen');
  const its = SUB.items(s);
  const act = (a) => `/admin/abonnementen/${s.id}/${a}`;
  res.send(adminPage(req, { title: `Abonnement ${c.first_name} ${c.last_name}`, body: html`
  <div class="cols2">
    <div class="panel"><h2>Overzicht ${statusBadge(s.status)}</h2><dl class="kv">
      <dt>Klant</dt><dd><a href="/admin/klanten/${c.id}">${c.first_name} ${c.last_name}</a></dd><dt>Inhoud</dt><dd>${itemsText(its)}</dd>
      <dt>Frequentie</dt><dd>${SUB.freqText(s.frequency_weeks)}</dd><dt>Volgende verzenddag</dt><dd>${s.next_delivery ? T.num(s.next_delivery) : '–'}${s.next_delivery ? html` <span class="small muted">(wijzigen kan tot ${delivery.cutoffText(s.next_delivery)})</span>` : ''}</dd>
      <dt>Per levering</dt><dd>${euro(SUB.quoteFor(s).total_cents)}</dd><dt>Betaalmethode</dt><dd>${s.payment_label || '–'}</dd>
      ${s.cancel_reason || s.cancel_note ? html`<dt>Reden opzeggen</dt><dd>${s.cancel_reason || ''} ${s.cancel_note || ''}</dd>` : ''}</dl></div>
    ${edit ? html`<div class="panel"><h2>Acties</h2>
      ${s.status === 'actief' ? html`<div class="row-actions">
        <form method="post" action="${act('overslaan')}">${csrf(req)}<button class="btn small">Volgende overslaan</button></form>
        <form method="post" action="${act('pauzeren')}" class="row-actions">${csrf(req)}<input type="date" name="until" style="width:auto"><button class="btn small ghost">Pauzeren</button></form></div>
        <form class="filters" method="post" action="${act('verschuiven')}" style="margin-top:12px">${csrf(req)}<select name="date">${delivery.upcoming(10).map((d) => html`<option value="${d.date}">${T.num(d.date)} (nog ${Math.floor(d.remaining)} flessen vrij)</option>`)}</select><button class="btn small">Verschuiven</button></form>` : ''}
      ${s.status === 'gepauzeerd' ? html`<form method="post" action="${act('hervatten')}">${csrf(req)}<button class="btn small">Hervatten</button></form>` : ''}
      ${s.status !== 'opgezegd' ? html`<form method="post" action="${act('opzeggen')}" style="margin-top:12px">${csrf(req)}<button class="btn small ghost" data-confirm="Zeker? Klik nog eens">Opzeggen namens klant</button></form>` : ''}
      <form class="form" method="post" action="${act('wijzigen')}" style="margin-top:16px">${csrf(req)}<h3>Inhoud en frequentie</h3>
        <div class="two">${pricing.products().map((p) => html`<label class="f">${p.name}<input type="number" min="0" name="qty_${p.id}" value="${(its.find((i) => Number(i.product_id) === p.id) || {}).qty || 0}"></label>`)}</div>
        ${freqChoices(s.frequency_weeks)}<button class="btn small">Opslaan</button></form>
    </div>` : ''}
  </div>
  <div class="cols2">
    <div class="panel"><h2>Leveringen</h2>${os.map((o) => html`<p style="margin:3px 0"><a href="/admin/bestellingen/${o.id}">${o.number}</a> · ${T.num(o.delivery_date)} · ${euro(o.total_cents)} ${statusBadge(o.status)}</p>`)}</div>
    <div class="panel"><h2>Wijzigingen</h2>${logTable(ev)}</div>
  </div>` }));
});
const subAct = (name, fn) => r.post(`/abonnementen/:id/${name}`, need('abonnementen', 'aanpassen'), (req, res) => {
  const s = SUB.get(Number(req.params.id));
  if (!s) return res.redirect('/admin/abonnementen');
  try { const msg = fn(req, s); log(req, `abonnement ${name}`, 'subscription', s.id, req.body); flash(req, msg || 'Gelukt.'); } catch (e) { flash(req, e.message, 'error'); }
  res.redirect('/admin/abonnementen/' + s.id);
});
subAct('overslaan', (req, s) => { SUB.skip(s, req.admin.id); return 'Volgende levering overgeslagen.'; });
subAct('verschuiven', (req, s) => { SUB.shift(s, req.body.date, req.admin.id); return 'Verschoven.'; });
subAct('pauzeren', (req, s) => { SUB.pause(s, req.body.until || null, req.admin.id); return 'Gepauzeerd.'; });
subAct('hervatten', (req, s) => { SUB.resume({ ...s, pause_until: null }, req.admin.id); return 'Hervat.'; });
subAct('opzeggen', (req, s) => { SUB.cancel(s, 'Door Ginger Gold', null, req.admin.id); return 'Opgezegd.'; });
subAct('wijzigen', (req, s) => {
  const items = pricing.products().map((p) => ({ product_id: p.id, qty: Number(req.body[`qty_${p.id}`]) || 0 })).filter((i) => i.qty > 0);
  const q = pricing.quote(items, { subscription: true });
  if (!q.lines.length || q.errors.length) throw new Error(q.errors[0] || 'Kies minimaal één product.');
  SUB.update(s, items, SUB.FREQUENCIES.includes(Number(req.body.frequency)) ? Number(req.body.frequency) : s.frequency_weeks, req.admin.id);
  return 'Abonnement aangepast.';
});

// ---- Berichten naar klanten (service, geen reclame) ----
const TEMPLATES = {
  vertraging: ['Je levering komt later', 'Hoi {voornaam},\n\nHelaas komt je levering een dag later dan gepland. Sorry voor het ongemak!\n\nMet vriendelijke groet,\nFrank van den Bor\nGinger Gold'],
  verschoven: ['Je leverdag is verschoven', 'Hoi {voornaam},\n\nJe levering schuift op naar een andere dag. In je account zie je de nieuwe datum.\n\nMet vriendelijke groet,\nFrank van den Bor\nGinger Gold'],
  pauze: ['Ginger Gold neemt even pauze', 'Hoi {voornaam},\n\nWe nemen even pauze. Je abonnement schuift automatisch op en je hoeft niets te doen.\n\nMet vriendelijke groet,\nFrank van den Bor\nGinger Gold'],
  terugroepen: ['Belangrijk: niet drinken', 'Hoi {voornaam},\n\nUit voorzorg vragen we je om de Ginger Gold uit batch {batch} niet te drinken. Je krijgt je geld terug of een nieuwe fles. Stuur ons even een berichtje via WhatsApp of e-mail.\n\nSorry voor het ongemak.\n\nMet vriendelijke groet,\nFrank van den Bor\nGinger Gold'],
  vrij: ['', 'Hoi {voornaam},\n\n\n\nMet vriendelijke groet,\nFrank van den Bor\nGinger Gold'],
};
function recipients(q) {
  if (q.doel === 'klant') return db.prepare('SELECT id, email, first_name FROM customers WHERE id = ?').all(Number(q.klant));
  if (q.doel === 'leverdag') return db.prepare("SELECT DISTINCT c.id, c.email, c.first_name FROM orders o JOIN customers c ON c.id = o.customer_id WHERE o.delivery_date = ? AND o.status IN ('betaald','verzonden')").all(q.leverdag || '');
  if (q.doel === 'batch') return db.prepare('SELECT DISTINCT c.id, c.email, c.first_name FROM orders o JOIN customers c ON c.id = o.customer_id WHERE o.batch_id = ?').all(Number(q.batch));
  if (q.doel === 'abonnees') return db.prepare("SELECT DISTINCT c.id, c.email, c.first_name FROM subscriptions s JOIN customers c ON c.id = s.customer_id WHERE s.status = 'actief'").all();
  return [];
}
r.get('/berichten', need('berichten', 'aanpassen'), (req, res) => {
  const q = req.query;
  const t = TEMPLATES[q.sjabloon] || TEMPLATES.vrij;
  const batch = q.batch ? db.prepare('SELECT * FROM batches WHERE id = ?').get(q.batch) : null;
  const rec = recipients(q);
  const body = (q.tekst || t[1]).replace('{batch}', batch ? batch.code : '{batch}');
  res.send(adminPage(req, { title: 'Bericht naar klanten', body: html`
  <p class="small muted">Alleen voor service (vertraging, leverdag, pauze, terugroepen). Reclame en nieuws gaan via de nieuwsbrief in Mailchimp, alleen naar mensen met toestemming.</p>
  <form class="panel form" method="get" action="/admin/berichten">
    <div class="two"><label class="f">Naar<select name="doel">${[['klant', 'Eén klant'], ['leverdag', 'Alle klanten van een leverdag'], ['batch', 'Alle klanten van een batch'], ['abonnees', 'Alle actieve abonnees']].map(([v, l]) => html`<option value="${v}" ${q.doel === v ? raw('selected') : ''}>${l}</option>`)}</select></label>
    <label class="f">Sjabloon<select name="sjabloon">${Object.keys(TEMPLATES).map((k) => html`<option ${q.sjabloon === k ? raw('selected') : ''}>${k}</option>`)}</select></label></div>
    <div class="two"><label class="f">Leverdag (bij leverdag)<input type="date" name="leverdag" value="${q.leverdag || ''}"></label>
    <label class="f">Batch (bij batch)<select name="batch"><option value="">–</option>${db.prepare('SELECT * FROM batches ORDER BY id DESC LIMIT 30').all().map((b) => html`<option value="${b.id}" ${String(q.batch) === String(b.id) ? raw('selected') : ''}>${b.code}</option>`)}</select></label></div>
    <input type="hidden" name="klant" value="${q.klant || ''}"><button class="btn small ghost">Ontvangers en sjabloon laden</button></form>
  <form class="panel form" method="post" action="/admin/berichten">${csrf(req)}
    ${['doel', 'klant', 'leverdag', 'batch'].map((k) => html`<input type="hidden" name="${k}" value="${q[k] || ''}">`)}
    <p><b>${rec.length} ontvanger(s)</b>${rec.length && rec.length <= 10 ? html`: ${rec.map((x) => x.first_name).join(', ')}` : ''}</p>
    <label class="f">Onderwerp<input name="subject" required value="${q.onderwerp || t[0]}"></label>
    <label class="f">Bericht ({voornaam} wordt automatisch ingevuld)<textarea name="text" style="min-height:220px">${body}</textarea></label>
    <details><summary class="linkbtn">WhatsApp-tekst om te kopiëren</summary><textarea readonly style="margin-top:8px">${body.replace('{voornaam}', '')}</textarea></details>
    <button class="btn" ${rec.length ? '' : raw('disabled')} data-confirm="Zeker? Klik nog eens om ${rec.length} mail(s) te sturen">Versturen</button></form>` }));
});
r.post('/berichten', need('berichten', 'aanpassen'), (req, res) => {
  const rec = recipients(req.body);
  const text = String(req.body.text || '');
  for (const c of rec) {
    const personal = text.replace(/\{voornaam\}/g, c.first_name || '');
    mail.send({ to: c.email, kind: 'servicebericht', customer_id: c.id, subject: String(req.body.subject).slice(0, 200), title: String(req.body.subject).slice(0, 200),
      body: html`${personal.split('\n').map((l) => html`${l}<br>`)}` });
  }
  log(req, 'bericht verstuurd', 'emails', null, { doel: req.body.doel, aantal: rec.length, subject: req.body.subject });
  flash(req, `${rec.length} bericht(en) verstuurd.`); res.redirect('/admin/berichten');
});

// ---- Wachtlijst, proefreacties, contactberichten ----
r.get('/lijsten', need('lijsten'), (req, res) => {
  const wl = db.prepare('SELECT * FROM waitlist ORDER BY id DESC').all();
  const pr = db.prepare('SELECT * FROM proef_responses ORDER BY id DESC LIMIT 200').all();
  const cm = db.prepare('SELECT * FROM contact_messages ORDER BY handled, id DESC LIMIT 200').all();
  res.send(adminPage(req, { title: 'Wachtlijst en berichten', body: html`
  <div class="panel scroll-x" id="wachtlijst"><h2>Wachtlijst (${wl.length})</h2><p><a href="/admin/lijsten/wachtlijst.csv">Exporteren (Excel/CSV)</a></p>
    <table class="table"><thead><tr><th>Datum</th><th>Naam</th><th>E-mail</th><th>Soort</th><th>Besteld?</th></tr></thead><tbody>
    ${wl.map((w) => html`<tr><td>${T.numDateTime(w.created_at)}</td><td>${w.first_name}</td><td>${contact(req, w.email)}</td><td>${w.kind}</td><td>${db.prepare("SELECT 1 FROM orders WHERE email = ? AND status IN ('betaald','verzonden')").get(w.email) ? 'ja' : ''}</td></tr>`)}</tbody></table></div>
  <div class="panel" id="contact"><h2>Contactberichten</h2>${cm.map((m) => html`<div style="border-bottom:1px solid var(--line);padding:10px 0"><b>${m.name || '(geen naam)'}</b> · ${contact(req, m.email)} · <span class="small muted">${T.numDateTime(m.created_at)}</span>
    <p style="white-space:pre-wrap;margin:6px 0">${m.message}</p>${m.handled ? html`<span class="badge ok">afgehandeld</span>` : html`<form method="post" action="/admin/lijsten/contact/${m.id}">${csrf(req)}<button class="btn small ghost">Afgehandeld</button></form>`}</div>`)}</div>
  <div class="panel scroll-x" id="proef"><h2>Proefreacties gymtest (${pr.length})</h2><p><a href="/admin/lijsten/proef.csv">Exporteren (Excel/CSV)</a></p>
    <table class="table"><tbody>${pr.map((p) => { const d = JSON.parse(p.data); return html`<tr><td>${T.numDateTime(p.created_at)}</td><td class="wrap small">${Object.entries(d).map(([k, v]) => html`<b>${k}</b>: ${v} · `)}</td></tr>`; })}</tbody></table></div>` }));
});
r.post('/lijsten/contact/:id', need('lijsten'), (req, res) => { db.prepare('UPDATE contact_messages SET handled = 1 WHERE id = ?').run(req.params.id); res.redirect('/admin/lijsten#contact'); });
r.get('/lijsten/wachtlijst.csv', need('lijsten'), (req, res) => {
  log(req, 'wachtlijst geëxporteerd');
  csv(res, 'wachtlijst.csv', [['Datum', 'Voornaam', 'E-mail', 'Soort', 'Toestemming'], ...db.prepare('SELECT * FROM waitlist ORDER BY id').all().map((w) => [w.created_at, w.first_name, w.email, w.kind, w.consent ? 'ja' : 'nee'])]);
});
r.get('/lijsten/proef.csv', need('lijsten'), (req, res) => {
  const rows = db.prepare('SELECT * FROM proef_responses ORDER BY id').all().map((p) => ({ datum: p.created_at, ...JSON.parse(p.data) }));
  const keys = [...new Set(rows.flatMap((x) => Object.keys(x)))];
  csv(res, 'proefreacties.csv', [keys, ...rows.map((x) => keys.map((k) => x[k]))]);
});

// ---- E-mails ----
r.get('/emails', need('klanten'), (req, res) => {
  const rows = db.prepare('SELECT * FROM emails ORDER BY id DESC LIMIT 200').all();
  res.send(adminPage(req, { title: 'E-mails', body: html`<p class="small muted">${process.env.MAILCHIMP_TRANSACTIONAL_KEY ? 'Mails gaan via Mailchimp Transactional.' : 'Mailchimp is nog niet gekoppeld: mails worden hier bewaard en verstuurd zodra de koppeling er is.'}</p>
  <div class="panel scroll-x"><table class="table"><thead><tr><th>Wanneer</th><th>Aan</th><th>Onderwerp</th><th>Soort</th><th>Status</th></tr></thead><tbody>
  ${rows.map((m) => html`<tr><td>${T.numDateTime(m.created_at)}</td><td>${contact(req, m.to_email)}</td><td><a href="/admin/emails/${m.id}" target="_blank">${m.subject}</a></td><td>${m.kind}</td><td>${m.status}${m.error ? html` <span class="small muted">${m.error}</span>` : ''}</td></tr>`)}
  </tbody></table></div>` }));
});
r.get('/emails/:id', need('klanten'), (req, res) => {
  const m = db.prepare('SELECT * FROM emails WHERE id = ?').get(req.params.id);
  if (!m) return res.redirect('/admin/emails');
  res.set('Content-Security-Policy', "script-src 'none'");
  res.send(m.html);
});

// ---- Rapportages (stap 4) ----
r.get('/rapportages', need('rapportages'), (req, res) => {
  const byMonth = db.prepare(`SELECT substr(paid_at,1,7) m, COUNT(*) n, SUM(total_cents) rev FROM orders WHERE status IN ('betaald','verzonden') GROUP BY m ORDER BY m DESC LIMIT 12`).all();
  const found = db.prepare("SELECT COALESCE(how_found,'(niet ingevuld)') k, COUNT(*) n FROM customers GROUP BY k ORDER BY n DESC").all();
  const reasons = db.prepare("SELECT COALESCE(cancel_reason,'(geen reden)') k, COUNT(*) n FROM subscriptions WHERE status = 'opgezegd' GROUP BY k ORDER BY n DESC").all();
  res.send(adminPage(req, { title: 'Rapportages', body: html`
  <div class="alert">De uitgebreide grafieken (omzet per klantgroep, cohorten, marge, marketingbureaus, kaart) komen in stap 4. Alle gegevens die daarvoor nodig zijn, worden vanaf nu al opgeslagen.</div>
  <div class="cols2">
    <div class="panel"><h2>Omzet per maand</h2><table class="table">${byMonth.map((x) => html`<tr><td>${x.m}</td><td>${x.n} bestellingen</td><td style="text-align:right">${euro(x.rev)}</td></tr>`)}</table></div>
    <div class="panel"><h2>Hoe gevonden</h2><table class="table">${found.map((x) => html`<tr><td>${x.k}</td><td style="text-align:right">${x.n}</td></tr>`)}</table></div>
    <div class="panel"><h2>Redenen opzeggen</h2><table class="table">${reasons.map((x) => html`<tr><td>${x.k}</td><td style="text-align:right">${x.n}</td></tr>`)}</table></div>
    <div class="panel"><h2>Bekeken pagina's (laatste 30 dagen)</h2><table class="table">${db.prepare("SELECT path, COUNT(*) n, COUNT(DISTINCT visitor) v FROM pageviews WHERE day >= ? GROUP BY path ORDER BY n DESC LIMIT 15").all(T.addDays(T.today(), -30)).map((x) => html`<tr><td>${x.path}</td><td style="text-align:right">${x.n} (${x.v} bezoekers)</td></tr>`)}</table></div>
  </div>` }));
});

module.exports = r;

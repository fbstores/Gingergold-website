// Admin: bestellingen, pakdag, batches en facturen.
const crypto = require('crypto');
const express = require('express');
const db = require('../lib/db');
const T = require('../lib/time');
const settings = require('../lib/settings');
const delivery = require('../lib/delivery');
const pricing = require('../lib/pricing');
const orders = require('../lib/orders');
const payments = require('../lib/payments');
const mail = require('../lib/mail');
const { can, log } = require('../lib/admin-auth');
const { html, raw, euro } = require('../lib/html');
const { adminPage } = require('../views/admin-layout');
const { statusBadge } = require('../views/account');
const { invoice } = require('../views/invoice');
const { csrf, flash, need, csv, klantnr, klantIdFromQuery, period, periodNav } = require('./admin-common');

const r = express.Router();
const STATUSES = ['open', 'betaald', 'verzonden', 'mislukt', 'geannuleerd', 'terugbetaald'];
const itemsText = (id) => orders.items(id).map((i) => `${i.qty}× ${i.kind === 'fles' ? 'fles' : 'shot'}${i.free_reason ? ' (gratis)' : ''}`).join(', ');
const hideContact = (req) => can(req.admin, 'contact_verbergen');
const contact = (req, v) => (hideContact(req) ? '•••' : v);

// ---- Bestellingen ----
const OSORTS = { nr: 'number', naam: 'last_name COLLATE NOCASE', lever: 'delivery_date', bedrag: 'total_cents', status: 'status' };
// Compact voor de telefoon: flessen/shots, bv. "4/6" (4 flessen, 6 shots) of "4" (alleen flessen).
const itemsShort = (id) => { let f = 0, sh = 0; orders.items(id).forEach((i) => { if (i.kind === 'fles') f += i.qty; else sh += i.qty; }); return sh ? `${f || '–'}/${sh}` : String(f); };
r.get('/bestellingen', need('bestellingen'), (req, res) => {
  const q = req.query;
  const sort = OSORTS[q.sort] ? q.sort : 'nr';
  const dir = q.dir === 'op' ? 'op' : 'af';
  const P = period(q, { allowAll: true, def: 'alles' });
  const where = []; const args = [];
  if (P.from) { where.push('date(COALESCE(paid_at, created_at)) BETWEEN ? AND ?'); args.push(P.from, P.to); }
  if (q.status) { where.push('status = ?'); args.push(q.status); }
  if (q.leverdag) { where.push('delivery_date = ?'); args.push(q.leverdag); }
  if (q.type) { where.push('type = ?'); args.push(q.type); }
  if (q.zoek) { where.push('(number LIKE ? OR email LIKE ? OR last_name LIKE ? OR first_name LIKE ? OR postcode LIKE ? OR customer_id = ?)'); const z = `%${q.zoek}%`; args.push(z, z, z, z, z, klantIdFromQuery(q.zoek) || -1); }
  if (q.bron) { where.push('(source LIKE ? OR campaign_code LIKE ? OR how_found LIKE ?)'); const z = `%${q.bron}%`; args.push(z, z, z); }
  const rows = db.prepare(`SELECT *, (SELECT COUNT(*) FROM subscriptions s WHERE s.customer_id = orders.customer_id AND s.status IN ('actief','gepauzeerd')) subs FROM orders ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY ${OSORTS[sort]} ${dir === 'op' ? 'ASC' : 'DESC'}, id DESC LIMIT 300`).all(...args);
  const nTest = db.prepare("SELECT COUNT(*) n FROM orders WHERE test_mode = 1").get().n;
  const days = db.prepare('SELECT DISTINCT delivery_date d FROM orders ORDER BY d DESC LIMIT 30').all();
  const keep = { zoek: q.zoek, status: q.status, leverdag: q.leverdag, type: q.type, bron: q.bron, sort: q.sort, dir: q.dir };
  // Kolomkop = sorteerknop (net als bij Klanten); nog een keer tikken draait om.
  const th = (key, label, cls = '') => {
    const active = sort === key;
    const qs = new URLSearchParams(Object.entries({ ...keep, periode: P.per, dag: P.per !== 'alles' ? P.day : '', sort: key, dir: active && dir === 'af' ? 'op' : 'af' }).filter(([, v]) => v != null && v !== ''));
    return html`<th class="${cls}"><a class="sort ${active ? 'on' : ''}" href="?${qs.toString()}">${label}${active ? (dir === 'op' ? ' ▲' : ' ▼') : ''}</a></th>`;
  };
  const sum = rows.filter((o) => ['betaald', 'verzonden'].includes(o.status)).reduce((t, o) => t + o.total_cents, 0);
  res.send(adminPage(req, { title: 'Bestellingen', body: html`
  <div class="panel dash">${periodNav(P, '/admin/bestellingen', keep)}
    <p class="small" style="margin:0"><b>${rows.length}</b> bestellingen · betaald <b>${euro(sum)}</b></p></div>
  <details class="zoekbox" ${[q.zoek, q.status, q.leverdag, q.type, q.bron].some(Boolean) ? raw('open') : ''}>
  <summary><span class="btn small ghost">🔍 Zoeken${[q.zoek, q.status, q.leverdag, q.type, q.bron].some(Boolean) ? ' (filter actief)' : ''}</span>
    ${can(req.admin, 'bestellingen', 'aanpassen') ? html`<a class="btn small ghost" href="/admin/bestellingen/nieuw">+ Handmatige bestelling</a>` : ''}</summary>
  <form class="filters">${q.sort ? html`<input type="hidden" name="sort" value="${sort}"><input type="hidden" name="dir" value="${dir}">` : ''}${P.per !== 'alles' ? html`<input type="hidden" name="periode" value="${P.per}"><input type="hidden" name="dag" value="${P.day}">` : ''}
    <input name="zoek" placeholder="Zoek naam, e-mail, postcode, order- of klantnr" value="${q.zoek || ''}">
    <select name="status"><option value="">Alle statussen</option>${STATUSES.map((s) => html`<option ${q.status === s ? raw('selected') : ''}>${s}</option>`)}</select>
    <select name="leverdag"><option value="">Alle leverdagen</option>${days.map((d) => html`<option value="${d.d}" ${q.leverdag === d.d ? raw('selected') : ''}>${T.num(d.d)}</option>`)}</select>
    <select name="type"><option value="">Los + abonnement</option><option value="los" ${q.type === 'los' ? raw('selected') : ''}>Los</option><option value="abonnement" ${q.type === 'abonnement' ? raw('selected') : ''}>Abonnement</option></select>
    <input name="bron" placeholder="Bron / campagne" value="${q.bron || ''}">
    <button class="btn small">Zoek</button>
    ${[q.zoek, q.status, q.leverdag, q.type, q.bron].some(Boolean) ? html`<a class="small" href="/admin/bestellingen${P.per !== 'alles' ? `?periode=${P.per}&dag=${P.day}` : ''}">Wissen</a>` : ''}
  </form></details>
  <p class="small muted abo-legend"><span class="abo-dot"></span>= abonnee</p>
  ${nTest && can(req.admin, 'bestellingen', 'aanpassen') ? html`<form method="post" action="/admin/bestellingen/test-verwijderen" class="small" onsubmit="return confirm('Alle ${nTest} testbestellingen verwijderen?')">${csrf(req)}<span class="muted">${nTest} testbestelling${nTest === 1 ? '' : 'en'} (testmodus).</span> <button class="btn small ghost">Verwijder testbestellingen</button></form>` : ''}
  <div class="panel scroll-x show-m klist-p"><table class="table tight klist olist-t"><thead><tr>${th('nr', 'Nr')}${th('naam', 'Naam')}<th class="r">Fl/Sh</th>${th('lever', 'Lever')}${th('bedrag', 'Bedrag', 'r')}${th('status', 'Status')}</tr></thead><tbody>
  ${rows.map((o) => html`<tr><td><a class="nrlink" href="/admin/bestellingen/${o.id}">${o.number}</a></td><td class="nm"><a href="/admin/bestellingen/${o.id}">${o.subs ? html`<span class="abo-dot" title="abonnee"></span>` : ''}${o.first_name} ${o.last_name}</a></td><td class="r">${itemsShort(o.id)}</td><td>${T.num(o.delivery_date).slice(0, 6) + T.num(o.delivery_date).slice(8)}</td><td class="r">${euro(o.total_cents)}</td><td>${o.test_mode ? html`<span class="st st-mislukt" title="testbestelling (${o.status})">test</span>` : html`<span class="st st-${o.status}">${o.status}</span>`}</td></tr>`)}
  </tbody></table>${!rows.length ? html`<p class="muted">Geen bestellingen gevonden.</p>` : ''}</div>
  <div class="panel scroll-x hide-m"><table class="table"><thead><tr>${th('nr', 'Nr')}${th('naam', 'Klant')}<th>Inhoud</th>${th('lever', 'Leverdag')}${th('bedrag', 'Bedrag')}${th('status', 'Status')}<th>Bron</th></tr></thead><tbody>
  ${rows.map((o) => html`<tr><td><a href="/admin/bestellingen/${o.id}">${o.number}</a>${o.type === 'abonnement' ? html`<br><span class="small muted">abonnement</span>` : ''}</td>
    <td>${o.subs ? html`<span class="abo-dot" title="abonnee"></span>` : ''}${o.first_name} ${o.last_name}<br><span class="small muted">${klantnr(o.customer_id)} · ${o.postcode} ${o.city}</span></td><td class="small">${itemsText(o.id)}</td><td>${T.num(o.delivery_date)}</td><td>${euro(o.total_cents)}</td><td>${statusBadge(o.status)}${o.test_mode ? html` <span class="st st-mislukt">test</span>` : ''}</td>
    <td class="small muted">${[o.source, o.campaign_code, o.how_found].filter(Boolean).join(' · ')}</td></tr>`)}
  </tbody></table>${!rows.length ? html`<p class="muted">Geen bestellingen gevonden.</p>` : ''}</div>` }));
});

r.get('/bestellingen/nieuw', need('bestellingen', 'aanpassen'), (req, res) => {
  const ps = pricing.products();
  res.send(adminPage(req, { title: 'Handmatige bestelling', body: html`<form class="panel form" method="post" action="/admin/bestellingen/nieuw">${csrf(req)}
    <p class="small muted">Bijvoorbeeld voor iemand die via WhatsApp bestelt. Je krijgt een betaallink om door te sturen.</p>
    <div class="two">${ps.map((p) => html`<label class="f">${p.name}<input type="number" min="0" name="qty_${p.id}" value="0"></label>`)}</div>
    <label class="f">E-mailadres<input type="email" name="email" required></label>
    <div class="two"><label class="f">Voornaam<input name="first_name" required></label><label class="f">Achternaam<input name="last_name" required></label></div>
    <div class="two"><label class="f">Straat<input name="street" required></label><label class="f">Huisnummer<input name="house_number" required></label></div>
    <div class="two"><label class="f">Postcode<input name="postcode" required></label><label class="f">Plaats<input name="city" required></label></div>
    <div class="two"><label class="f">Telefoon<input name="phone"></label><label class="f">Leverdag<select name="date">${delivery.upcoming(8).map((d) => html`<option value="${d.date}">${T.num(d.date)} (nog ${Math.floor(d.remaining)} flessen vrij)</option>`)}</select></label></div>
    <label class="check"><input type="checkbox" name="paid" value="1"> <span>Al betaald (bijv. contant of Tikkie): direct op betaald zetten</span></label>
    <button class="btn">Bestelling aanmaken</button></form>` }));
});
// Testbestellingen (testmodus beheerder) in één keer weg, met hun facturen en testabonnementen.
r.post('/bestellingen/test-verwijderen', need('bestellingen', 'aanpassen'), (req, res) => {
  const n = db.transaction(() => {
    const subs = db.prepare("SELECT DISTINCT subscription_id id FROM orders WHERE test_mode = 1 AND subscription_id IS NOT NULL").all().map((x) => x.id);
    for (const t of ['invoices', 'order_items', 'order_ip_log']) db.prepare(`DELETE FROM ${t} WHERE order_id IN (SELECT id FROM orders WHERE test_mode = 1)`).run();
    db.prepare('UPDATE emails SET order_id = NULL WHERE order_id IN (SELECT id FROM orders WHERE test_mode = 1)').run();
    const k = db.prepare('DELETE FROM orders WHERE test_mode = 1').run().changes;
    for (const id of subs) if (!db.prepare('SELECT 1 FROM orders WHERE subscription_id = ?').get(id)) {
      db.prepare('DELETE FROM subscription_events WHERE subscription_id = ?').run(id);
      db.prepare('DELETE FROM subscriptions WHERE id = ?').run(id);
    }
    return k;
  })();
  log(req, 'testbestellingen verwijderd', 'order', n);
  flash(req, `${n} testbestelling${n === 1 ? '' : 'en'} verwijderd.`);
  res.redirect('/admin/bestellingen');
});

r.post('/bestellingen/nieuw', need('bestellingen', 'aanpassen'), (req, res) => {
  const { cleanAddress, validAddress, upsertCustomer } = require('./shop').helpers;
  const d = cleanAddress(req.body);
  const items = pricing.products().map((p) => ({ product_id: p.id, qty: Number(req.body[`qty_${p.id}`]) || 0 })).filter((i) => i.qty > 0);
  const q = pricing.quote(items);
  const err = validAddress(d) || (!q.lines.length && 'Kies minimaal één product.') || q.errors[0];
  if (err) { flash(req, err, 'error'); return res.redirect('/admin/bestellingen/nieuw'); }
  const c = upsertCustomer(d);
  const o = orders.create({ customer: c, data: d, quote: q, deliveryDate: req.body.date, touch: { source: 'handmatig' } });
  const token = crypto.randomBytes(16).toString('hex');
  db.prepare("UPDATE orders SET pay_token = ?, source = 'handmatig' WHERE id = ?").run(token, o.id);
  if (req.body.paid) orders.markPaid(o.id, { method: 'handmatig' });
  log(req, 'handmatige bestelling', 'order', o.id);
  flash(req, req.body.paid ? 'Bestelling aangemaakt en op betaald gezet.' : 'Bestelling aangemaakt. Stuur de betaallink hieronder naar de klant.');
  res.redirect(`/admin/bestellingen/${o.id}`);
});

r.get('/bestellingen/:id', need('bestellingen'), (req, res) => {
  const o = orders.get(req.params.id);
  if (!o) return res.redirect('/admin/bestellingen');
  const its = orders.items(o.id);
  const isSub = o.customer_id && db.prepare("SELECT 1 FROM subscriptions WHERE customer_id = ? AND status IN ('actief','gepauzeerd')").get(o.customer_id);
  const invs = db.prepare('SELECT * FROM invoices WHERE order_id = ?').all(o.id);
  const edit = can(req.admin, 'bestellingen', 'aanpassen');
  const batch = o.batch_id ? db.prepare('SELECT * FROM batches WHERE id = ?').get(o.batch_id) : null;
  const base = process.env.BASE_URL || `${req.protocol}://${req.get('host')}`;
  const mails = db.prepare('SELECT * FROM emails WHERE order_id = ? ORDER BY id DESC').all(o.id);
  res.send(adminPage(req, { title: `Bestelling ${o.number}`, body: html`
  <div class="cols2">
    <div class="panel"><h2>Overzicht ${statusBadge(o.status)}${isSub ? html`<span class="abo-flag" title="abonnee"><span class="abo-dot"></span>abonnee</span>` : ''}</h2>
      <dl class="kv"><dt>Leverdag</dt><dd>${T.num(o.delivery_date)}</dd><dt>Type</dt><dd>${o.type}${o.subscription_id ? html` · <a href="/admin/abonnementen/${o.subscription_id}">abonnement</a>` : ''}</dd>
      <dt>Klant</dt><dd>${o.customer_id ? html`<a href="/admin/klanten/${o.customer_id}">${o.first_name} ${o.last_name}</a> <span class="muted">(klantnr ${klantnr(o.customer_id)})</span>` : `${o.first_name} ${o.last_name}`}${o.company ? html`<br>${o.company} ${o.vat_number || ''}` : ''}</dd>
      <dt>E-mail</dt><dd>${contact(req, o.email)}</dd><dt>Telefoon</dt><dd>${contact(req, o.phone || '–')}</dd>
      <dt>Adres</dt><dd>${contact(req, `${o.street} ${o.house_number}`)}<br>${o.postcode} ${o.city}</dd>
      <dt>Betaling</dt><dd>${o.paid_at ? `${T.numDateTime(o.paid_at)} · ${o.payment_method || ''}` : 'nog niet betaald'}${o.stripe_payment_intent ? html`<br><span class="small muted">${o.stripe_payment_intent}</span>` : ''}${o.refunded_cents ? html`<br>Terugbetaald: ${euro(o.refunded_cents)}` : ''}</dd>
      <dt>Batch</dt><dd>${batch ? html`<a href="/admin/batches/${batch.id}">${batch.code}</a>` : '–'}</dd>
      <dt>Verzending</dt><dd>${o.carrier || ''} ${o.tracking_code ? `· ${o.tracking_code}` : ''} ${o.shipped_at ? `· verzonden ${T.numDateTime(o.shipped_at)}` : ''}</dd>
      <dt>Herkomst</dt><dd>${[o.source, o.campaign_code, o.how_found, o.is_first_order ? 'eerste bestelling' : '', o.guest ? 'gast' : ''].filter(Boolean).join(' · ') || '–'}</dd>
      <dt>Facturen</dt><dd>${invs.map((i) => html`<a href="/admin/facturen/${i.number}" target="_blank">${i.number}</a> `)}</dd></dl>
      ${o.status === 'open' && o.pay_token ? html`<p class="small" style="margin-top:12px">Betaallink voor de klant:<br><input readonly value="${base}/betalen/${o.id}?t=${o.pay_token}" onclick="this.select()"></p>` : ''}
    </div>
    <div class="panel"><h2>Inhoud</h2>
      <table class="table">${its.map((i) => { const pct = i.unit_cents && i.list_unit_cents > i.unit_cents ? Math.round((1 - i.unit_cents / i.list_unit_cents) * 100) : 0;
        // Bij een abonnementslevering: staffel- en abonnementskorting apart.
        const p = o.type === 'abonnement' && i.unit_cents && i.product_id ? pricing.product(i.product_id) : null;
        const t = p ? pricing.tierFor(p, i.qty) : null;
        const st = t && i.list_unit_cents > t.price ? Math.round((1 - t.price / i.list_unit_cents) * 100) : 0;
        // Beide als deel van de normale prijs, zodat ze optellen: staffel 10% + abo 10% = 20%.
        const ab = t && t.price > i.unit_cents ? Math.round(((t.price - i.unit_cents) / i.list_unit_cents) * 100) : 0;
        return html`<tr><td>${i.qty}× ${i.name}${p && ab ? html` <span class="gold">−${st + ab}%</span> <span class="small muted">(${st ? `staffel ${st} + ` : ''}abo ${ab})</span>` : pct ? html` <span class="gold">−${pct}%</span>` : ''}</td><td style="text-align:right">${i.unit_cents ? euro(i.unit_cents * i.qty) : 'gratis'}</td></tr>`; })}
      ${o.korting_cents ? html`<tr><td class="small muted">Waarvan persoonlijke korting (al verrekend) <a class="small" href="/admin/kortingen">(${(require('../lib/kortingen').get(o.korting_id) || {}).code || 'korting'})</a></td><td style="text-align:right" class="small muted">${euro(o.korting_cents)}</td></tr>` : ''}
      <tr><td>Verzendkosten</td><td style="text-align:right">${euro(o.shipping_cents)}</td></tr>
      <tr><td><b>Totaal incl. btw</b></td><td style="text-align:right"><b>${euro(o.total_cents)}</b></td></tr><tr><td class="muted">waarvan btw</td><td style="text-align:right" class="muted">${euro(o.vat_cents)}</td></tr></table>
      ${o.notes ? html`<p class="small" style="white-space:pre-wrap;margin-top:10px">${o.notes}</p>` : ''}
    </div>
  </div>
  ${edit ? html`<div class="cols2">
    <form class="panel form" method="post" action="/admin/bestellingen/${o.id}/leverdag">${csrf(req)}<h2>Leverdag verzetten</h2>
      <select name="date">${delivery.upcoming(10).map((d) => html`<option value="${d.date}" ${d.date === o.delivery_date ? raw('selected') : ''}>${T.num(d.date)} (nog ${Math.floor(d.remaining)} flessen vrij)</option>`)}</select>
      <label class="check"><input type="checkbox" name="notify" value="1" checked> <span>Klant mailen</span></label><button class="btn small">Verzetten</button></form>
    <form class="panel form" method="post" action="/admin/bestellingen/${o.id}/verzonden">${csrf(req)}<h2>Verzending</h2>
      <label class="f">Track-and-trace-code<input name="tracking" value="${o.tracking_code || ''}"></label>
      <label class="check"><input type="checkbox" name="notify" value="1" checked> <span>Klant mailen met track-and-trace</span></label><button class="btn small">Op verzonden zetten</button></form>
    <form class="panel form" method="post" action="/admin/bestellingen/${o.id}/adres">${csrf(req)}<h2>Adres wijzigen</h2>
      <div class="two"><input name="street" value="${o.street}"><input name="house_number" value="${o.house_number}"></div><div class="two"><input name="postcode" value="${o.postcode}"><input name="city" value="${o.city}"></div><button class="btn small">Opslaan</button></form>
    <form class="panel form" method="post" action="/admin/bestellingen/${o.id}/gratis">${csrf(req)}<h2>Gratis fles of shot toevoegen</h2>
      <p class="small muted">Als gebaar, bijvoorbeeld na een klacht. Komt op de factuur als regel van €0 (via een nieuwe factuur).</p>
      <div class="two"><select name="product_id">${pricing.products().map((p) => html`<option value="${p.id}">${p.name}</option>`)}</select><input type="number" name="qty" min="1" value="1"></div><button class="btn small">Toevoegen</button></form>
    <form class="panel form" method="post" action="/admin/bestellingen/${o.id}/notitie">${csrf(req)}<h2>Notitie</h2><textarea name="note"></textarea><button class="btn small">Toevoegen</button></form>
    <div class="panel"><h2>Annuleren of terugbetalen</h2>
      ${o.status === 'open' || o.status === 'mislukt' ? html`<form method="post" action="/admin/bestellingen/${o.id}/annuleren">${csrf(req)}<button class="btn small ghost" data-confirm="Zeker? Klik nog eens">Annuleren</button></form>` : ''}
      ${['betaald', 'verzonden'].includes(o.status) && can(req.admin, 'terugbetalen', 'aanpassen') ? html`<form class="form" method="post" action="/admin/bestellingen/${o.id}/terugbetalen">${csrf(req)}
        <label class="f">Bedrag terugbetalen (€, max ${euro(o.total_cents - o.refunded_cents)})<input name="amount" value="${((o.total_cents - o.refunded_cents) / 100).toFixed(2).replace('.', ',')}"></label>
        <label class="check"><input type="checkbox" name="cancel" value="1"> <span>Bestelling ook annuleren (niet leveren)</span></label>
        <button class="btn small ghost" data-confirm="Zeker? Klik nog eens om terug te betalen">Terugbetalen via Stripe</button><p class="small muted">Er wordt automatisch een creditfactuur gemaakt.</p></form>` : ''}
      <form method="post" action="/admin/bestellingen/${o.id}/bevestiging" style="margin-top:12px">${csrf(req)}<button class="linkbtn">Orderbevestiging opnieuw mailen</button></form>
    </div>
  </div>` : ''}
  <div class="panel"><h2>Verstuurde e-mails</h2>${mails.length ? mails.map((m) => html`<p class="small">${T.numDateTime(m.created_at)} · ${m.subject} · <span class="muted">${m.status}</span></p>`) : html`<p class="muted small">Nog geen.</p>`}</div>` }));
});

const back = (res, o) => res.redirect(`/admin/bestellingen/${o.id}`);
const load = (req, res) => { const o = orders.get(req.params.id); if (!o) res.redirect('/admin/bestellingen'); return o; };
r.post('/bestellingen/:id/leverdag', need('bestellingen', 'aanpassen'), (req, res) => {
  const o = load(req, res); if (!o) return;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(req.body.date || '')) return back(res, o);
  db.prepare('UPDATE orders SET delivery_date = ? WHERE id = ?').run(req.body.date, o.id);
  if (req.body.notify) mail.send({ to: o.email, kind: 'levering_verschoven', customer_id: o.customer_id, order_id: o.id, subject: `Je Ginger Gold-bestelling komt ${T.nice(req.body.date)}`, title: 'Nieuwe leverdag', body: html`<p>Hoi ${o.first_name}, je bestelling ${o.number} komt op <b>${T.nice(req.body.date)}</b>.</p>` });
  log(req, 'leverdag verzet', 'order', o.id, { from: o.delivery_date, to: req.body.date });
  flash(req, 'Leverdag verzet.'); back(res, o);
});
r.post('/bestellingen/:id/verzonden', need('bestellingen', 'aanpassen'), (req, res) => {
  const o = load(req, res); if (!o) return;
  markShipped(req, o, String(req.body.tracking || '').trim(), !!req.body.notify);
  flash(req, 'Op verzonden gezet.'); back(res, o);
});
function markShipped(req, o, tracking, notify) {
  db.prepare("UPDATE orders SET status = CASE WHEN status = 'betaald' THEN 'verzonden' ELSE status END, tracking_code = COALESCE(NULLIF(?, ''), tracking_code), shipped_at = COALESCE(shipped_at, CURRENT_TIMESTAMP) WHERE id = ?").run(tracking, o.id);
  if (notify) mail.send({ to: o.email, kind: 'verzonden', customer_id: o.customer_id, order_id: o.id, subject: 'Je Ginger Gold is onderweg', title: 'Je bestelling is onderweg',
    body: html`<p>Hoi ${o.first_name}, je bestelling ${o.number} is vandaag vers geperst en verstuurd met ${o.carrier || 'de vervoerder'}.${tracking ? html` Je track-and-trace-code is <b>${tracking}</b>.` : ''}</p><p>Zet je pakket bij aankomst meteen in de koelkast. Proost!</p>` });
  log(req, 'verzonden', 'order', o.id, { tracking });
}
r.post('/bestellingen/:id/adres', need('bestellingen', 'aanpassen'), (req, res) => {
  const o = load(req, res); if (!o) return;
  const f = (k) => String(req.body[k] || '').trim().slice(0, 120);
  db.prepare('UPDATE orders SET street = ?, house_number = ?, postcode = ?, city = ? WHERE id = ?').run(f('street'), f('house_number'), f('postcode').toUpperCase(), f('city'), o.id);
  log(req, 'adres gewijzigd', 'order', o.id); flash(req, 'Adres opgeslagen.'); back(res, o);
});
r.post('/bestellingen/:id/gratis', need('bestellingen', 'aanpassen'), (req, res) => {
  const o = load(req, res); if (!o) return;
  const p = pricing.product(Number(req.body.product_id)); const qty = Math.max(1, Number(req.body.qty) || 1);
  if (p) {
    db.prepare("INSERT INTO order_items (order_id, product_id, name, kind, qty, unit_cents, list_unit_cents, vat_rate, free_reason) VALUES (?,?,?,?,?,0,?,?,'gebaar')").run(o.id, p.id, p.name + ' (gratis)', p.kind, qty, p.tiers[0].price, p.vat_rate);
    log(req, 'gratis product toegevoegd', 'order', o.id, { product: p.name, qty });
    flash(req, `${qty}× ${p.name} gratis toegevoegd.`);
  }
  back(res, o);
});
r.post('/bestellingen/:id/notitie', need('bestellingen', 'aanpassen'), (req, res) => {
  const o = load(req, res); if (!o) return;
  const note = `${T.numDateTime(new Date().toISOString())} ${req.admin.name}: ${String(req.body.note || '').slice(0, 2000)}`;
  db.prepare("UPDATE orders SET notes = COALESCE(notes || char(10), '') || ? WHERE id = ?").run(note, o.id);
  back(res, o);
});
r.post('/bestellingen/:id/annuleren', need('bestellingen', 'aanpassen'), (req, res) => {
  const o = load(req, res); if (!o) return;
  db.prepare("UPDATE orders SET status = 'geannuleerd' WHERE id = ? AND status IN ('open','mislukt')").run(o.id);
  require('../lib/referral').releaseOrder(o.id);
  log(req, 'geannuleerd', 'order', o.id); flash(req, 'Bestelling geannuleerd.'); back(res, o);
});
r.post('/bestellingen/:id/terugbetalen', need('terugbetalen', 'aanpassen'), async (req, res, next) => {
  try {
    const o = load(req, res); if (!o) return;
    const amount = Math.round(Number(String(req.body.amount || '0').replace(',', '.')) * 100);
    const max = o.total_cents - o.refunded_cents;
    if (!(amount > 0 && amount <= max)) { flash(req, 'Ongeldig bedrag.', 'error'); return back(res, o); }
    await payments.refund(o.stripe_payment_intent, amount, `${o.number}-terugbetaling`);
    const full = amount === max;
    db.prepare('UPDATE orders SET refunded_cents = refunded_cents + ?, status = ? WHERE id = ?').run(amount, full || req.body.cancel ? 'terugbetaald' : o.status, o.id);
    require('../lib/referral').onRefund(o.id);
    const vat = Math.round(amount - amount / (1 + settings.get('vat_rate') / 100));
    const cn = orders.createInvoice(o, 'creditfactuur', amount, vat);
    mail.send({ to: o.email, kind: 'terugbetaling', customer_id: o.customer_id, order_id: o.id, subject: 'Terugbetaling Ginger Gold', title: 'We hebben je geld teruggestort',
      body: html`<p>Hoi ${o.first_name}, we hebben ${euro(amount)} teruggestort voor bestelling ${o.number}. Het staat binnen een paar werkdagen op je rekening. Creditfactuur: ${cn}.</p>` });
    log(req, 'terugbetaald', 'order', o.id, { amount, creditnote: cn });
    flash(req, `${euro(amount)} terugbetaald. Creditfactuur ${cn} is aangemaakt.`); back(res, o);
  } catch (e) { next(e); }
});
r.post('/bestellingen/:id/bevestiging', need('bestellingen', 'aanpassen'), (req, res) => {
  const o = load(req, res); if (!o) return;
  mail.send({ to: o.email, kind: 'orderbevestiging', customer_id: o.customer_id, order_id: o.id, subject: `Je bestelling ${o.number} bij Ginger Gold`, title: `Dank je wel, ${o.first_name}!`,
    body: html`<p>Je bestelling komt op <b>${T.nice(o.delivery_date)}</b>.</p>${mail.orderTable(o, orders.items(o.id))}` });
  flash(req, 'Bevestiging opnieuw gemaild.'); back(res, o);
});

// ---- Pakdag ----
function dayOrders(date) {
  return db.prepare("SELECT * FROM orders WHERE test_mode = 0 AND delivery_date = ? AND status IN ('betaald','verzonden') ORDER BY postcode").all(date);
}
r.get('/pakdag', need('pakdag'), (req, res) => {
  const upcoming = delivery.upcoming(6);
  const recent = db.prepare("SELECT DISTINCT delivery_date d FROM orders WHERE test_mode = 0 AND delivery_date < ? AND status IN ('betaald','verzonden') ORDER BY d DESC LIMIT 6").all(T.today()).map((x) => x.d);
  // Ook leverdagen met bestellingen die (nog) niet in de leverkalender staan, bijv. tijdens pre-launch.
  const withOrders = db.prepare("SELECT DISTINCT delivery_date d FROM orders WHERE test_mode = 0 AND delivery_date >= ? AND status IN ('betaald','verzonden') ORDER BY d LIMIT 12").all(T.today()).map((x) => x.d);
  const todayHas = withOrders.includes(T.today());
  const firstCandidate = [withOrders[0], upcoming[0] && upcoming[0].date].filter(Boolean).sort()[0];
  const date = /^\d{4}-\d{2}-\d{2}$/.test(req.query.date || '') ? req.query.date : (todayHas || (delivery.isDeliveryDay(T.today()) && !withOrders.length) ? T.today() : firstCandidate);
  if (!date) return res.send(adminPage(req, { title: 'Pakdag', body: html`<p>Geen leverdag gepland.</p>` }));
  const os = dayOrders(date);
  const all = os.flatMap((o) => orders.items(o.id));
  const bottles = all.filter((i) => i.kind === 'fles').reduce((s, i) => s + i.qty, 0);
  const shots = all.filter((i) => i.kind === 'shot').reduce((s, i) => s + i.qty, 0);
  const free = all.filter((i) => i.free_reason).reduce((s, i) => s + i.qty, 0);
  const pendingSubs = db.prepare("SELECT * FROM subscriptions WHERE status = 'actief' AND next_delivery = ?").all(date);
  const equiv = bottles + shots * 0.1;
  const gGinger = settings.get('ginger_g_per_bottle'), gLemon = settings.get('lemon_g_per_bottle');
  const batch = db.prepare('SELECT * FROM batches WHERE press_date = ?').get(date);
  const edit = can(req.admin, 'pakdag', 'aanpassen');
  const code = 'L' + date.slice(2).replace(/-/g, ''); // Frank (9 dec): L + JJMMDD (persdatum), bv. L261209
  res.send(adminPage(req, { title: `Pakdag ${T.num(date)}`, body: html`
  <form class="filters no-print"><select name="date" onchange="this.form.submit()">${[...new Set([date, ...withOrders, ...upcoming.map((u) => u.date), ...recent])].sort().map((d) => html`<option value="${d}" ${d === date ? raw('selected') : ''}>${T.num(d)}</option>`)}</select>
    <a class="btn small ghost" href="/admin/pakdag/print?date=${date}" target="_blank">Paklijsten printen</a></form>
  <div class="panel"><h2>Productielijst</h2>
    <div class="kpis"><div class="kpi"><div class="l">Flessen 300 ml</div><div class="v">${bottles}</div></div><div class="kpi"><div class="l">Shots 30 ml</div><div class="v">${shots}</div></div>
    <div class="kpi"><div class="l">Gember nodig</div><div class="v">${(equiv * gGinger / 1000).toFixed(1).replace('.', ',')} kg</div></div><div class="kpi"><div class="l">Citroen nodig</div><div class="v">${(equiv * gLemon / 1000).toFixed(1).replace('.', ',')} kg</div></div></div>
    <p class="small muted">Inclusief ${free} gratis exemplaren. ${os.length} bestellingen. ${pendingSubs.length ? html`<b>Let op:</b> ${pendingSubs.length} abonnement(en) worden na de besteltermijn (${delivery.cutoffText(date)}) nog automatisch toegevoegd.` : ''}</p>
  </div>
  <div class="panel"><h2>Batch</h2>
    ${batch ? html`<p>Batch <a href="/admin/batches/${batch.id}"><b>${batch.code}</b></a> · THT ${T.num(batch.best_before)} · ${db.prepare('SELECT COUNT(*) n FROM orders WHERE batch_id = ?').get(batch.id).n} bestellingen gekoppeld</p>
      ${edit ? html`<form method="post" action="/admin/pakdag/koppel">${csrf(req)}<input type="hidden" name="date" value="${date}"><button class="btn small">Alle bestellingen van deze dag aan ${batch.code} koppelen</button></form>` : ''}`
    : edit ? html`<form class="form" method="post" action="/admin/batches">${csrf(req)}<input type="hidden" name="press_date" value="${date}"><input type="hidden" name="back" value="/admin/pakdag?date=${date}">
      <div class="two"><label class="f">Batchnummer<input name="code" value="${code}"></label><label class="f">Houdbaar tot<input type="date" name="best_before" value="${T.addDays(date, settings.get('best_before_days'))}"></label></div>
      <button class="btn small">Batch aanmaken en bestellingen koppelen</button></form>` : html`<p class="muted">Nog geen batch.</p>`}
  </div>
  <div class="panel scroll-x"><h2>Bestellingen</h2><table class="table"><thead><tr><th>Bestelling</th><th>Naam en adres</th><th>Inhoud</th><th>Vervoerder</th><th>Verzending</th></tr></thead><tbody>
  ${os.map((o) => html`<tr><td><a href="/admin/bestellingen/${o.id}">${o.number}</a></td><td class="wrap">${o.first_name} ${o.last_name}<br><span class="small">${contact(req, `${o.street} ${o.house_number}`)}, ${o.postcode} ${o.city}</span></td>
    <td class="small">${itemsText(o.id)}</td><td>${o.carrier}</td>
    <td>${o.status === 'verzonden' ? html`<span class="badge ok">verzonden</span> <span class="small">${o.tracking_code || ''}</span>` : edit ? html`<form class="inline" method="post" action="/admin/bestellingen/${o.id}/verzonden">${csrf(req)}<input type="hidden" name="notify" value="1"><input name="tracking" placeholder="track & trace" style="width:130px;padding:6px"> <button class="btn small">Verzonden</button></form>` : 'nog niet'}</td></tr>`)}
  </tbody></table>
  ${edit && os.some((o) => o.status === 'betaald') ? html`<form method="post" action="/admin/pakdag/alles-verzonden" style="margin-top:12px">${csrf(req)}<input type="hidden" name="date" value="${date}"><button class="btn small ghost" data-confirm="Zeker? Iedereen krijgt een mail">Alles op verzonden zetten (zonder track-and-trace)</button></form>` : ''}
  <p class="small muted" style="margin-top:10px">Verzendlabels in één keer aanmaken via ${settings.get('carrier_bottles') || 'PostNL'} komt zodra je zakelijke accounts er zijn.</p></div>` }));
});
r.post('/pakdag/koppel', need('pakdag', 'aanpassen'), (req, res) => {
  const b = db.prepare('SELECT * FROM batches WHERE press_date = ?').get(req.body.date);
  if (b) db.prepare("UPDATE orders SET batch_id = ? WHERE delivery_date = ? AND status IN ('betaald','verzonden')").run(b.id, req.body.date);
  log(req, 'bestellingen aan batch gekoppeld', 'batch', b && b.id);
  res.redirect('/admin/pakdag?date=' + req.body.date);
});
r.post('/pakdag/alles-verzonden', need('pakdag', 'aanpassen'), (req, res) => {
  for (const o of dayOrders(req.body.date).filter((x) => x.status === 'betaald')) markShipped(req, o, '', true);
  flash(req, 'Alle bestellingen staan op verzonden.'); res.redirect('/admin/pakdag?date=' + req.body.date);
});
r.get('/pakdag/print', need('pakdag'), (req, res) => {
  const date = req.query.date;
  const os = dayOrders(date);
  const batch = db.prepare('SELECT * FROM batches WHERE press_date = ?').get(date);
  res.send(adminPage(req, { title: `Paklijsten ${T.num(date)}`, body: html`<p class="no-print"><button class="btn small" onclick="window.print()">Printen</button></p>
  ${os.map((o) => html`<div class="panel"><h2>${o.number} · ${o.first_name} ${o.last_name}</h2>
    <p>${o.street} ${o.house_number}<br>${o.postcode} ${o.city}${o.phone ? html`<br>${o.phone}` : ''}</p>
    <table class="table">${orders.items(o.id).map((i) => html`<tr><td style="font-size:1.2rem"><b>${i.qty}×</b></td><td>${i.name}</td></tr>`)}</table>
    <p class="small">Vervoerder: ${o.carrier} · Batch: <b>${batch ? batch.code : '________'}</b> · THT: <b>${batch ? T.num(batch.best_before) : '________'}</b></p></div>`)}` }));
});

// ---- Batches ----
r.get('/batches', need('batches'), (req, res) => {
  const rows = db.prepare('SELECT b.*, (SELECT COUNT(*) FROM orders o WHERE o.batch_id = b.id) n FROM batches b ORDER BY press_date DESC').all();
  res.send(adminPage(req, { title: 'Batches', body: html`<div class="panel scroll-x"><table class="table"><thead><tr><th>Batch</th><th>Persdatum</th><th>Houdbaar tot</th><th>Bestellingen</th><th>Notities</th></tr></thead><tbody>
    ${rows.map((b) => html`<tr><td><a href="/admin/batches/${b.id}">${b.code}</a></td><td>${T.num(b.press_date)}</td><td>${T.num(b.best_before)}</td><td>${b.n}</td><td class="wrap small muted">${b.notes || ''}</td></tr>`)}
  </tbody></table>${!rows.length ? html`<p class="muted">Nog geen batches. Maak er een aan vanuit de pakdag.</p>` : ''}</div>` }));
});
r.post('/batches', need('batches', 'aanpassen'), (req, res) => {
  const b = req.body;
  try {
    const id = db.prepare('INSERT INTO batches (code, press_date, best_before, notes) VALUES (?,?,?,?)').run(String(b.code).trim(), b.press_date, b.best_before, b.notes || null).lastInsertRowid;
    db.prepare("UPDATE orders SET batch_id = ? WHERE delivery_date = ? AND status IN ('betaald','verzonden') AND batch_id IS NULL").run(id, b.press_date);
    log(req, 'batch aangemaakt', 'batch', id, { code: b.code });
    flash(req, `Batch ${b.code} aangemaakt.`);
  } catch (e) { flash(req, 'Dit batchnummer bestaat al.', 'error'); }
  res.redirect(b.back && b.back.startsWith('/admin/') ? b.back : '/admin/batches');
});
r.get('/batches/:id', need('batches'), (req, res) => {
  const b = db.prepare('SELECT * FROM batches WHERE id = ?').get(req.params.id);
  if (!b) return res.redirect('/admin/batches');
  const os = db.prepare('SELECT * FROM orders WHERE batch_id = ? ORDER BY id').all(b.id);
  const its = os.flatMap((o) => orders.items(o.id));
  const sum = (k) => its.filter((i) => i.kind === k).reduce((s, i) => s + i.qty, 0);
  const edit = can(req.admin, 'batches', 'aanpassen');
  res.send(adminPage(req, { title: `Batch ${b.code}`, body: html`
  <div class="cols2">
    <form class="panel form" method="post" action="/admin/batches/${b.id}">${csrf(req)}<h2>Gegevens</h2>
      <dl class="kv"><dt>Persdatum</dt><dd>${T.num(b.press_date)}</dd><dt>Verstuurd</dt><dd>${sum('fles')} flessen, ${sum('shot')} shots, ${os.length} bestellingen</dd></dl>
      <div class="two"><label class="f">Houdbaar tot<input type="date" name="best_before" value="${b.best_before}"></label><label class="f">pH<input name="ph" value="${b.ph || ''}"></label></div>
      <div class="two"><label class="f">Geperste flessen<input type="number" name="bottles" value="${b.bottles}"></label><label class="f">Geperste shots<input type="number" name="shots" value="${b.shots}"></label></div>
      <label class="f">Temperatuur koelkast (°C)<input name="temperature" value="${b.temperature || ''}"></label>
      <label class="f">Notities (herkomst gember/citroen, partijnummer inkoop)<textarea name="notes">${b.notes || ''}</textarea></label>
      ${edit ? html`<button class="btn small">Opslaan</button>` : ''}</form>
    <div class="panel"><h2>Terugroepen</h2><p class="small muted">Stuur alle ${os.length} klanten van deze batch een bericht. Je kunt de tekst eerst bekijken en aanpassen.</p>
      <a class="btn small ghost" href="/admin/berichten?doel=batch&batch=${b.id}&sjabloon=terugroepen">Terugroepbericht opstellen</a>
      <p style="margin-top:12px"><a href="/admin/batches/${b.id}/export">Klantenlijst exporteren (Excel/CSV)</a></p></div>
  </div>
  <div class="panel scroll-x"><h2>Bestellingen in deze batch</h2><table class="table"><tbody>${os.map((o) => html`<tr><td><a href="/admin/bestellingen/${o.id}">${o.number}</a></td><td>${o.first_name} ${o.last_name}</td><td class="small">${itemsText(o.id)}</td></tr>`)}</tbody></table></div>` }));
});
r.post('/batches/:id', need('batches', 'aanpassen'), (req, res) => {
  const b = req.body; const num = (v) => (v === '' || v == null ? null : Number(String(v).replace(',', '.')));
  db.prepare('UPDATE batches SET best_before = ?, ph = ?, temperature = ?, bottles = ?, shots = ?, notes = ? WHERE id = ?').run(b.best_before, num(b.ph), num(b.temperature), Number(b.bottles) || 0, Number(b.shots) || 0, b.notes || null, req.params.id);
  log(req, 'batch gewijzigd', 'batch', Number(req.params.id));
  flash(req, 'Batch opgeslagen.'); res.redirect('/admin/batches/' + req.params.id);
});
r.get('/batches/:id/export', need('batches'), (req, res) => {
  const b = db.prepare('SELECT * FROM batches WHERE id = ?').get(req.params.id);
  const os = db.prepare('SELECT * FROM orders WHERE batch_id = ?').all(req.params.id);
  log(req, 'batch geëxporteerd', 'batch', b.id);
  csv(res, `batch-${b.code}.csv`, [['Bestelling', 'Voornaam', 'Achternaam', 'E-mail', 'Telefoon', 'Adres', 'Postcode', 'Plaats', 'Inhoud'],
    ...os.map((o) => [o.number, o.first_name, o.last_name, o.email, o.phone, `${o.street} ${o.house_number}`, o.postcode, o.city, itemsText(o.id)])]);
});

// ---- Facturen ----
function quarterRange(y, q) { const m = (q - 1) * 3 + 1; const from = `${y}-${String(m).padStart(2, '0')}-01`; const end = T.addDays(`${q === 4 ? y + 1 : y}-${String(q === 4 ? 1 : m + 3).padStart(2, '0')}-01`, -1); return [from, end]; }
r.get('/facturen', need('facturen'), (req, res) => {
  const y = Number(req.query.jaar) || Number(T.today().slice(0, 4));
  const rows = db.prepare('SELECT i.*, o.number onr, o.first_name, o.last_name, o.company FROM invoices i JOIN orders o ON o.id = i.order_id ORDER BY i.id DESC LIMIT 300').all();
  res.send(adminPage(req, { title: 'Facturen', body: html`
  <div class="panel"><h2>Kwartaal-export voor de accountant</h2>
    <form class="filters"><select name="jaar" onchange="this.form.submit()">${[y - 1, y, y + 1].map((j) => html`<option ${j === y ? raw('selected') : ''}>${j}</option>`)}</select></form>
    <div class="row-actions">${[1, 2, 3, 4].map((q) => html`<a class="btn small ghost" href="/admin/facturen/export?jaar=${y}&kwartaal=${q}">Q${q} ${y}</a>`)}</div>
    <p class="small muted" style="margin-top:8px">Eén regel per factuur, met totaalregel en samenvatting per btw-tarief. Opent in Excel.</p></div>
  <div class="panel scroll-x"><h2>Alle facturen</h2><table class="table"><thead><tr><th>Nr</th><th>Datum</th><th>Bestelling</th><th>Klant</th><th>Bedrag</th><th>Zenvoices</th></tr></thead><tbody>
  ${rows.map((i) => html`<tr><td><a href="/admin/facturen/${i.number}" target="_blank">${i.number}</a>${i.type === 'creditfactuur' ? html` <span class="badge warn">credit</span>` : ''}</td><td>${T.numDateTime(i.issued_at)}</td><td>${i.onr}</td><td>${i.company || `${i.first_name} ${i.last_name}`}</td><td>${euro((i.type === 'creditfactuur' ? -1 : 1) * i.total_cents)}</td><td class="small muted">${i.zenvoices_sent_at ? 'verstuurd' : 'nog niet'}</td></tr>`)}
  </tbody></table><p class="small muted">Automatisch naar Zenvoices sturen (als pdf) wordt aangezet zodra je boekhouder het aanleveradres heeft gegeven.</p></div>` }));
});
r.get('/facturen/export', need('facturen'), (req, res) => {
  const y = Number(req.query.jaar), q = Number(req.query.kwartaal);
  if (!(q >= 1 && q <= 4) || !y) return res.redirect('/admin/facturen');
  const [from, to] = quarterRange(y, q);
  const rows = db.prepare('SELECT i.*, o.* , i.number inr, o.number onr, i.type itype FROM invoices i JOIN orders o ON o.id = i.order_id WHERE date(i.issued_at) BETWEEN ? AND ? ORDER BY i.id').all(from, to);
  const e = (c) => (c / 100).toFixed(2).replace('.', ',');
  const rate = settings.get('vat_rate');
  let tot = { prod: 0, ship: 0, disc: 0, vat: 0, total: 0 };
  const lines = rows.map((x) => {
    const s = x.itype === 'creditfactuur' ? -1 : 1;
    const total = s * x.total_cents, vat = s * x.vat_cents;
    const ship = x.itype === 'creditfactuur' ? 0 : Math.round(x.shipping_cents / (1 + rate / 100));
    const prod = total - vat - ship;
    tot = { prod: tot.prod + prod, ship: tot.ship + ship, disc: tot.disc + (s > 0 ? x.discount_cents : 0), vat: tot.vat + vat, total: tot.total + total };
    return [T.num(x.issued_at.slice(0, 10)), x.inr, x.onr, x.delivery_date, `${x.first_name} ${x.last_name}`, x.company || '', `${x.street} ${x.house_number}`, x.postcode, x.city, x.country, x.email, x.vat_number || '',
      e(prod), e(ship), e(s > 0 ? x.discount_cents : 0), rate === 9 ? e(vat) : '0,00', rate === 21 ? e(vat) : '0,00', e(total), x.payment_method || '', x.stripe_payment_intent || '', x.paid_at ? x.paid_at.slice(0, 10) : '',
      x.itype === 'creditfactuur' ? 'creditfactuur' : x.type === 'abonnement' ? 'abonnement' : 'bestelling'];
  });
  log(req, `kwartaal-export Q${q} ${y}`);
  csv(res, `ginger-gold-facturen-${y}-Q${q}.csv`, [
    ['Factuurdatum', 'Factuurnummer', 'Ordernummer', 'Leverdatum', 'Klantnaam', 'Bedrijfsnaam', 'Adres', 'Postcode', 'Plaats', 'Land', 'E-mail', 'Btw-nummer klant', 'Omzet producten excl. btw', 'Verzendkosten excl. btw', 'Korting', 'Btw 9%', 'Btw 21%', 'Totaal incl. btw', 'Betaalmethode', 'Stripe-referentie', 'Betaaldatum', 'Type'],
    ...lines,
    ['TOTAAL', '', '', '', '', '', '', '', '', '', '', '', e(tot.prod), e(tot.ship), e(tot.disc), rate === 9 ? e(tot.vat) : '0,00', rate === 21 ? e(tot.vat) : '0,00', e(tot.total)],
    [], ['Samenvatting per btw-tarief'], ['Tarief', 'Omzet excl. btw', 'Btw'], [`${rate}%`, e(tot.prod + tot.ship), e(tot.vat)],
  ]);
});
r.get('/facturen/:number', need('facturen'), (req, res) => {
  const inv = db.prepare('SELECT * FROM invoices WHERE number = ?').get(req.params.number);
  if (!inv) return res.redirect('/admin/facturen');
  res.send(invoice({ inv, order: orders.get(inv.order_id), items: orders.items(inv.order_id) }));
});

module.exports = r;

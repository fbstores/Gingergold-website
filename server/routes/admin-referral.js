// Admin: Breng een vriend. Overzicht per aanbrenger, twijfelgevallen, uitbetalingen, handmatig koppelen, blokkeren.
const express = require('express');
const db = require('../lib/db');
const T = require('../lib/time');
const settings = require('../lib/settings');
const R = require('../lib/referral');
const { can, log } = require('../lib/admin-auth');
const { html, raw, euro } = require('../lib/html');
const { adminPage } = require('../views/admin-layout');
const { csrf, flash, need, csv, klantnr } = require('./admin-common');

const r = express.Router();
const nl = (s) => R.STATUS_NL[s] || s;
const kort = (d) => { const x = T.num(d); return x ? x.slice(0, 6) + x.slice(8) : ''; };

r.get('/vrienden', need('referral'), (req, res) => {
  const edit = can(req.admin, 'referral', 'aanpassen');
  const tops = db.prepare(`SELECT c.id, c.first_name, c.last_name, c.referral_code, c.referral_blocked, c.reward_debt,
      SUM(r.status = 'approved') ok, SUM(r.status IN ('qualifying','pending','flagged')) busy, SUM(r.status IN ('rejected','revoked','expired')) nok,
      (SELECT COUNT(*) FROM rewards w WHERE w.customer_id = c.id AND w.status = 'available') av,
      (SELECT COALESCE(SUM(amount_cents),0) FROM payouts p WHERE p.customer_id = c.id AND p.status = 'paid') paid
    FROM referrals r JOIN customers c ON c.id = r.referrer_customer_id GROUP BY c.id ORDER BY ok DESC, busy DESC`).all();
  const recent = db.prepare(`SELECT r.*, a.first_name af, a.last_name al, b.first_name bf, b.last_name bl FROM referrals r
    JOIN customers a ON a.id = r.referrer_customer_id JOIN customers b ON b.id = r.referred_customer_id ORDER BY r.id DESC LIMIT 100`).all();
  const flagged = recent.filter((x) => x.status === 'flagged');
  const payouts = db.prepare(`SELECT p.*, c.first_name, c.last_name FROM payouts p JOIN customers c ON c.id = p.customer_id WHERE p.status IN ('requested','approved') ORDER BY p.id`).all();
  const thr = settings.get('referral_spend_threshold_cents');
  res.send(adminPage(req, { title: 'Breng een vriend', body: html`
  ${flagged.length ? html`<div class="panel"><h2>Te controleren (${flagged.length})</h2><div class="scroll-x"><table class="table tight"><thead><tr><th>Aanbrenger</th><th>Nieuwe klant</th><th>Reden</th><th></th></tr></thead><tbody>
    ${flagged.map((x) => html`<tr><td><a href="/admin/klanten/${x.referrer_customer_id}">${x.af} ${x.al}</a></td><td><a href="/admin/klanten/${x.referred_customer_id}">${x.bf} ${x.bl}</a></td><td class="small">${x.reject_reason || ''}</td>
      <td>${edit ? html`<form method="post" action="/admin/vrienden/${x.id}/goed" style="display:inline">${csrf(req)}<button class="btn small">Goed</button></form> <form method="post" action="/admin/vrienden/${x.id}/af" style="display:inline">${csrf(req)}<button class="btn small ghost">Afwijzen</button></form>` : ''}</td></tr>`)}
  </tbody></table></div></div>` : ''}

  ${payouts.length ? html`<div class="panel"><h2>Uitbetalingen (${payouts.length})</h2><div class="scroll-x"><table class="table tight"><thead><tr><th>Klant</th><th>Bedrag</th><th>Naam / IBAN</th><th>Status</th><th></th></tr></thead><tbody>
    ${payouts.map((p) => html`<tr><td><a href="/admin/klanten/${p.customer_id}">${p.first_name} ${p.last_name}</a><br><span class="small muted">${T.num(p.requested_at)}</span></td><td>${euro(p.amount_cents)}<br><span class="small muted">${p.reward_count} beloningen</span></td>
      <td class="small">${p.full_name}<br>${p.iban}${p.kvk_number ? html`<br>KvK ${p.kvk_number}` : ''}</td><td>${nl(p.status)}</td>
      <td>${edit ? html`${p.status === 'requested' ? html`<form method="post" action="/admin/vrienden/uitbetaling/${p.id}/approved" style="display:inline">${csrf(req)}<button class="btn small">Goedkeuren</button></form> ` : ''}
        <form method="post" action="/admin/vrienden/uitbetaling/${p.id}/paid" style="display:inline">${csrf(req)}<button class="btn small">Overgemaakt</button></form>
        <form method="post" action="/admin/vrienden/uitbetaling/${p.id}/rejected" style="display:inline">${csrf(req)}<input name="reason" placeholder="Reden" style="width:90px"><button class="btn small ghost">Afwijzen</button></form>` : ''}</td></tr>`)}
  </tbody></table></div></div>` : ''}

  <div class="panel"><h2>Aanbrengers</h2>
  ${tops.length ? html`<div class="scroll-x"><table class="table tight klist"><thead><tr><th>Nr</th><th>Naam</th><th class="r">Goed</th><th class="r">Bezig</th><th class="r">Af</th><th class="r">Bel.</th><th class="r">Uitb.</th></tr></thead><tbody>
    ${tops.map((t) => html`<tr><td class="gold">${klantnr(t.id)}</td><td class="nm"><a href="/admin/klanten/${t.id}">${t.first_name} ${t.last_name}</a>${t.referral_blocked ? html` <span class="st st-mislukt">geblokkeerd</span>` : ''}</td>
      <td class="r">${t.ok}</td><td class="r">${t.busy}</td><td class="r">${t.nok}</td><td class="r">${t.av}${t.reward_debt ? html` <span class="small muted">(−${t.reward_debt})</span>` : ''}</td><td class="r">${euro(t.paid)}</td></tr>`)}
  </tbody></table></div>` : html`<p class="muted">Nog niemand heeft een vriend aangebracht.</p>`}</div>

  <div class="panel"><h2>Laatste aanmeldingen</h2>
  ${recent.length ? html`<div class="scroll-x"><table class="table tight klist"><thead><tr><th>Datum</th><th>Aanbrenger</th><th>Nieuw</th><th class="r">Besteed</th><th>Status</th></tr></thead><tbody>
    ${recent.map((x) => html`<tr><td>${kort(x.created_at)}</td><td class="nm"><a href="/admin/klanten/${x.referrer_customer_id}">${x.af} ${x.al}</a></td><td class="nm"><a href="/admin/klanten/${x.referred_customer_id}">${x.bf} ${x.bl}</a></td>
      <td class="r">${euro(x.referred_spend_cents)}</td><td>${nl(x.status)}${x.reject_reason ? html`<br><span class="small muted">${x.reject_reason}</span>` : ''}${x.source === 'manual' ? html` <span class="small muted">(handmatig)</span>` : ''}</td></tr>`)}
  </tbody></table></div>` : html`<p class="muted">Nog geen aanmeldingen.</p>`}</div>

  ${edit ? html`<div class="panel"><h2>Handmatig koppelen</h2><p class="small muted">Vriend vergat de code? Koppel binnen ${settings.get('manual_link_window_days')} dagen na de eerste bestelling.</p>
    <form class="filters" method="post" action="/admin/vrienden/koppelen">${csrf(req)}<input name="code" placeholder="Code aanbrenger" required><input name="order" placeholder="Bestelnr nieuwe klant" required><button class="btn small">Koppelen</button></form></div>` : ''}
  <p class="small muted">Goed = vriend heeft ${euro(thr)} besteld, Bezig = nog onder ${euro(thr)}, Bel. = beschikbare beloningen.</p>
  <p class="small"><a href="/admin/vrienden/export">Export uitbetalingen (CSV, per jaar)</a> · Instellingen: drempel ${euro(thr)}, uitbetalen ${euro(settings.get('reward_payout_cents'))} per beloning vanaf ${settings.get('payout_min_rewards')}.</p>
  ` }));
});

r.post('/vrienden/:id/goed', need('referral', 'aanpassen'), (req, res) => { R.decideFlagged(Number(req.params.id), true); log(req, 'referral goedgekeurd', 'referral', Number(req.params.id)); flash(req, 'Goedgekeurd.'); res.redirect('/admin/vrienden'); });
r.post('/vrienden/:id/af', need('referral', 'aanpassen'), (req, res) => { R.decideFlagged(Number(req.params.id), false); log(req, 'referral afgewezen', 'referral', Number(req.params.id)); flash(req, 'Afgewezen.'); res.redirect('/admin/vrienden'); });
r.post('/vrienden/uitbetaling/:id/:status', need('referral', 'aanpassen'), (req, res) => {
  const st = ['approved', 'paid', 'rejected'].includes(req.params.status) ? req.params.status : null;
  if (st) { R.payoutStatus(Number(req.params.id), st, String(req.body.reason || '').slice(0, 200) || null); log(req, `uitbetaling ${st}`, 'payout', Number(req.params.id)); flash(req, 'Opgeslagen.'); }
  res.redirect('/admin/vrienden');
});
r.post('/vrienden/koppelen', need('referral', 'aanpassen'), (req, res) => {
  try { const id = R.manualLink(req.body.code, req.body.order); log(req, 'referral handmatig gekoppeld', 'referral', id); flash(req, 'Gekoppeld.'); } catch (e) { flash(req, e.message, 'error'); }
  res.redirect('/admin/vrienden');
});
r.post('/vrienden/blokkeren/:customerId', need('referral', 'aanpassen'), (req, res) => {
  const on = req.body.on ? 1 : 0;
  db.prepare('UPDATE customers SET referral_blocked = ? WHERE id = ?').run(on, Number(req.params.customerId));
  log(req, on ? 'vriendencode geblokkeerd' : 'vriendencode vrijgegeven', 'customer', Number(req.params.customerId));
  flash(req, on ? 'Code geblokkeerd.' : 'Code weer actief.');
  res.redirect('/admin/klanten/' + req.params.customerId);
});
// Uitbetaalde bedragen per persoon per kalenderjaar (voor de boekhouder / melding aan de Belastingdienst).
r.get('/vrienden/export', need('referral'), (req, res) => {
  const rows = db.prepare(`SELECT substr(paid_at,1,4) jaar, full_name, date_of_birth, address, kvk_number, SUM(amount_cents) total FROM payouts WHERE status = 'paid'
    GROUP BY jaar, customer_id ORDER BY jaar, full_name`).all();
  csv(res, 'uitbetalingen-breng-een-vriend.csv', [['Jaar', 'Naam', 'Geboortedatum', 'Adres', 'KvK', 'Totaal'], ...rows.map((x) => [x.jaar, x.full_name, x.date_of_birth, x.address, x.kvk_number || '', (x.total / 100).toFixed(2).replace('.', ',')])]);
});

module.exports = r;

// Admin: inbox met klantmails, voorstel-antwoorden van Claude, standaardantwoorden en meldingen.
const fs = require('fs');
const express = require('express');
const db = require('../lib/db');
const T = require('../lib/time');
const settings = require('../lib/settings');
const inbox = require('../lib/inbox');
const ai = require('../lib/inbox-ai');
const push = require('../lib/push');
const worker = require('../lib/inbox-worker');
const smtpIn = require('../lib/smtp-in');
const voorbeeld = require('../lib/inbox-voorbeeld');
const kortingen = require('../lib/kortingen');
const wa = require('../lib/whatsapp');
const merken = require('../lib/merken');
// Elke admin heeft één merk (Frank 12 dec): gingergold.nl/admin is Ginger Gold,
// admin.fbbouwenonderhoud.nl/admin is de aparte FB Bouw-admin. Gesprekken van het andere merk zijn hier niet te zien.
const merkVan = (req) => (req.adminMerk === 'fbbouw' ? 'fbbouw' : 'gingergold');
const zelfdeMerk = (req, rij) => !!rij && (rij.merk || 'gingergold') === merkVan(req);
// Lege tekst met aanhef en handtekening, per merk.
const leeg = (merk, naam = '') => (merk === 'fbbouw' ? `Beste${naam ? ' ' + naam : ''},` : `Hoi${naam ? ' ' + naam : ''},`) + '\n\n\n\n' + merken.get(merk).handtekening();
const who = (t) => t.name || (wa.isWa(t) ? wa.nicePhone(t.email) : t.email);
const { log, can } = require('../lib/admin-auth');
const { html, raw } = require('../lib/html');
const { adminPage } = require('../views/admin-layout');
const { csrf, flash, need, ownerOnly } = require('./admin-common');

const r = express.Router();
const meta = (t) => { try { return t.draft_meta ? JSON.parse(t.draft_meta) : null; } catch (e) { return null; } };
const edit = need('inbox', 'aanpassen');
// Alleen cijfers zijn een gesprek-id; '/inbox/nieuw' en dergelijke gaan door naar hun eigen route.
// Een gesprek van het andere merk bestaat in deze admin niet.
r.param('id', (req, res, next, id) => {
  if (!/^\d+$/.test(id)) return next('route');
  const t = db.prepare('SELECT merk FROM inbox_threads WHERE id = ?').get(id);
  return !t || zelfdeMerk(req, t) ? next() : res.redirect('/admin/inbox');
});
r.param('mid', (req, res, next, id) => {
  if (!/^\d+$/.test(id)) return next('route');
  const t = db.prepare('SELECT t.merk FROM inbox_messages m JOIN inbox_threads t ON t.id = m.thread_id WHERE m.id = ?').get(id);
  return !t || zelfdeMerk(req, t) ? next() : res.status(404).send('Bijlage niet gevonden');
});

// Citaten van eerdere mails ("Op ... schreef ...", regels met >) inklappen.
function splitQuoted(text) {
  const lines = String(text || '').replace(/\r/g, '').split('\n');
  let cut = lines.findIndex((l, i) => /^(op .+ (schreef|wrote)|on .+ wrote|-{2,} ?(oorspronkelijk|original) bericht|van: .+|from: .+)/i.test(l.trim()) && i > 0);
  if (cut < 0) cut = lines.findIndex((l, i) => /^>/.test(l) && i > 0);
  if (cut < 0) return [String(text || '').trim(), ''];
  return [lines.slice(0, cut).join('\n').trim(), lines.slice(cut).join('\n').trim()];
}

function setupNotice(req) {
  const c = inbox.config();
  const missing = [];
  if (!inbox.sendReady()) missing.push('versturen (Mailservice)');
  if (!c.anthropicKey) missing.push('Claude (voor voorstel-antwoorden)');
  const errs = [worker.status().lastError, smtpIn.status().lastError].filter(Boolean);
  return html`${missing.length ? html`<div class="alert">Nog niet gekoppeld: ${missing.join(' en ')}.${req.admin.is_owner ? html` <a href="/admin/inbox/koppeling">Nu koppelen</a>` : ' Vraag de hoofdbeheerder om dit te koppelen.'}</div>` : ''}
  ${errs.length ? html`<div class="alert error">Probleem met de mail: ${errs.join(' · ')}${req.admin.is_owner ? html` · <a href="/admin/inbox/koppeling">Koppeling controleren</a>` : ''}</div>` : ''}`;
}

const pushBox = (req) => html`<div class="panel ib-push" data-push data-key="${push.publicKey()}" data-csrf="${req.session.csrf}" hidden>
  <p class="small" data-push-text>Wil je een melding op je telefoon als er een mail binnenkomt?</p>
  <button class="btn small" type="button" data-push-on>Meldingen aanzetten</button>
  <p class="small muted" data-push-ios hidden>Op een iPhone: tik eerst onderin op het deel-icoon en kies <b>Zet op beginscherm</b>. Open de admin daarna via het icoon en tik hier opnieuw.</p>
</div>`;

// Tijd zoals Gmail: vandaag alleen de tijd, anders de datum (dd-mm, of dd-mm-jj in een ander jaar).
function kortTijd(iso) {
  const full = T.numDateTime(iso); // dd-mm-jjjj uu:mm
  if (!full) return '';
  const [d, tijd] = full.split(' ');
  const vandaag = T.num(T.today());
  if (d === vandaag) return tijd;
  return d.slice(6) === vandaag.slice(6) ? d.slice(0, 5) : d.slice(0, 6) + d.slice(8);
}

// ---- Lijst ----
// Frank 10 dec: geen "Overig"/"Alles" meer, wel "Verzonden" (zoals Gmail). Zoeken doorzoekt alle mail.
const TABS = [['te-doen', 'Te doen'], ['beantwoord', 'Beantwoord'], ['verzonden', 'Verzonden']];
r.get('/inbox', need('inbox'), (req, res) => {
  const tab = TABS.some(([k]) => k === req.query.tab) ? req.query.tab : 'te-doen';
  const merk = merkVan(req);
  const q = String(req.query.q || '').trim();
  const where = q ? '1=1' : { 'te-doen': "kind = 'klant' AND status = 'open'", beantwoord: "kind = 'klant' AND status IN ('beantwoord','gearchiveerd')",
    verzonden: "EXISTS (SELECT 1 FROM inbox_messages m WHERE m.thread_id = t.id AND m.direction = 'uit')" }[tab];
  const sent = tab === 'verzonden' && !q;
  const args = [];
  let sql = `SELECT t.*, (SELECT body_text FROM inbox_messages m WHERE m.thread_id = t.id ORDER BY m.id DESC LIMIT 1) last_text,
    (SELECT auto FROM inbox_messages m WHERE m.thread_id = t.id AND m.direction = 'uit' ORDER BY m.id DESC LIMIT 1) last_auto,
    (SELECT COUNT(*) FROM inbox_messages m WHERE m.thread_id = t.id) n_msgs,
    (SELECT direction FROM inbox_messages m WHERE m.thread_id = t.id ORDER BY m.id DESC LIMIT 1) last_dir,
    (SELECT body_text FROM inbox_messages m WHERE m.thread_id = t.id AND m.direction = 'uit' ORDER BY m.id DESC LIMIT 1) sent_text,
    (SELECT created_at FROM inbox_messages m WHERE m.thread_id = t.id AND m.direction = 'uit' ORDER BY m.id DESC LIMIT 1) sent_at
    FROM inbox_threads t WHERE ${where}`;
  sql += ' AND t.merk = ?'; args.push(merk);
  if (q) { sql += ' AND (t.email LIKE ? OR t.name LIKE ? OR t.subject LIKE ? OR EXISTS (SELECT 1 FROM inbox_messages m WHERE m.thread_id = t.id AND m.body_text LIKE ?))'; args.push(...Array(4).fill(`%${q}%`)); }
  // Zoals Gmail: ongelezen bovenaan, daaronder de gelezen mails (allebei nieuwste eerst).
  // Verzonden: nieuwste verstuurde bovenaan, zonder ongelezen/gelezen-kopjes.
  sql += sent ? ' ORDER BY sent_at DESC LIMIT 200' : ' ORDER BY t.unread DESC, t.last_at DESC LIMIT 200';
  const rows = db.prepare(sql).all(...args);
  const n = inbox.counts(merk);
  res.send(adminPage(req, { title: 'Inbox', body: html`
  ${setupNotice(req)}
  <form class="zoekbox ib-zoek" method="get" action="/admin/inbox"><input type="hidden" name="tab" value="${tab}"><input type="search" name="q" value="${q}" placeholder="Zoeken in mail (naam, e-mail of tekst)"></form>
  <div class="ib-top">
    <div class="seg-tabs">${TABS.map(([k, l]) => html`<a class="${tab === k && !q ? 'on' : ''}" href="/admin/inbox?tab=${k}">${l}${k === 'te-doen' && n.open ? ` (${n.open})` : k === 'beantwoord' && n.beantwoord ? ` (${n.beantwoord})` : ''}</a>`)}</div>
    <div class="ib-actions">${can(req.admin, 'inbox', 'aanpassen') ? html`<a class="btn small ghost" href="/admin/inbox/nieuw">Nieuwe mail</a>` : ''} <a class="btn small ghost" href="/admin/inbox/antwoorden">Standaardantwoorden</a> <a class="btn small ghost" href="/admin/inbox/meldingen" title="Meldingen op je telefoon">🔔 Meldingen</a>${merk === 'fbbouw' && req.admin.is_owner ? html` <a class="btn small ghost" href="/admin/inbox/koppeling">Instellingen</a>` : ''}</div>
  </div>
  <div class="ib-list">
    ${rows.length ? rows.map((t, i) => {
      const m = meta(t);
      // Compact zoals Gmail: afzender + tijd, daaronder onderwerp met begin van de tekst (één regel), klein label.
      const tag = t.status === 'open'
        ? (t.draft_status === 'klaar' ? (m && m.needs_frank ? html`<span class="ib-tag warn">kijk mee</span>` : html`<span class="ib-tag ok">antwoord klaar</span>`) : t.draft_status === 'bezig' ? html`<span class="ib-tag">Claude schrijft…</span>` : '')
        : t.status === 'beantwoord' ? (t.last_auto ? html`<span class="ib-tag">automatisch</span>` : '')
        : html`<span class="ib-tag">${t.kind === 'klant' ? 'gearchiveerd' : t.kind}</span>`;
      const kop = !sent && rows.some((x) => x.unread) && rows.some((x) => !x.unread)
        ? (i === 0 && t.unread ? html`<h3 class="ib-kop">Ongelezen</h3>` : !t.unread && (i === 0 || rows[i - 1].unread) ? html`<h3 class="ib-kop">Gelezen</h3>` : '')
        : '';
      const snip = String(splitQuoted(sent ? t.sent_text : t.last_text)[0]).replace(/\s+/g, ' ').trim().slice(0, 160);
      return html`${kop}<a class="ib-row ${t.unread ? 'unread' : 'read'}" href="/admin/inbox/${t.id}">
        <span class="ib-from">${t.unread ? html`<i class="ib-dot" aria-label="ongelezen"></i>` : ''}<span class="ib-naam">${sent ? "Aan: " : ""}${who(t)}</span>${t.n_msgs > 1 ? html`<span class="ib-n" title="${t.n_msgs} berichten in dit gesprek">${t.n_msgs}</span>` : ''}${!sent && t.last_dir === 'uit' ? html`<span class="ib-re" title="Beantwoord">↩ beantwoord</span>` : ''}</span>
        <span class="ib-tekst"><span class="ib-sub">${t.subject}</span><span class="ib-snip"> – ${snip}</span></span>
        <span class="ib-tags">${t.source === 'contactformulier' ? html`<span class="ib-tag">formulier</span>` : t.source === 'whatsapp' ? html`<span class="ib-tag wa">WhatsApp</span>` : ''}${tag}</span>
        <span class="ib-tijd" title="${T.numDateTime(sent ? t.sent_at : t.last_at)}">${kortTijd(sent ? t.sent_at : t.last_at)}</span></a>`;
    }) : html`<p class="muted">${tab === 'te-doen' ? 'Niets te doen. Alle mails zijn beantwoord.' : sent ? 'Nog niets verzonden.' : 'Geen mails.'}</p>`}
  </div>` }));
});

// Meldingen op de telefoon aanzetten (eigen pagina, zodat de inbox zelf rustig blijft).
r.get('/inbox/meldingen', need('inbox'), (req, res) => {
  res.send(adminPage(req, { title: 'Meldingen', body: html`<p><a href="/admin/inbox">‹ Inbox</a></p>
  ${pushBox(req)}
  <p class="small muted">Staan meldingen al aan op dit toestel, dan zie je hierboven niets en krijg je vanzelf een melding bij een nieuwe klantmail.</p>` }));
});

// ---- Eén gesprek ----
r.get('/inbox/:id', need('inbox'), (req, res) => {
  const t = db.prepare('SELECT * FROM inbox_threads WHERE id = ?').get(req.params.id);
  if (!t) return res.redirect('/admin/inbox');
  if (t.unread) db.prepare('UPDATE inbox_threads SET unread = 0 WHERE id = ?').run(t.id);
  // Nog geen voorstel? Laat Claude er nu een maken (op de achtergrond).
  if (t.kind === 'klant' && t.status === 'open' && t.draft_status === 'geen' && ai.ready()) { t.draft_status = 'bezig'; ai.draft(t.id); }
  const msgs = db.prepare('SELECT * FROM inbox_messages WHERE thread_id = ? ORDER BY id').all(t.id);
  const m = meta(t);
  const gg = t.merk !== 'fbbouw';
  const c = !gg ? null : t.customer_id ? db.prepare('SELECT * FROM customers WHERE id = ?').get(t.customer_id) : db.prepare('SELECT * FROM customers WHERE email = ?').get(t.email);
  const orders = c ? db.prepare('SELECT * FROM orders WHERE customer_id = ? ORDER BY id DESC LIMIT 3').all(c.id) : [];
  const k = m && m.knowledge_id ? db.prepare('SELECT * FROM inbox_knowledge WHERE id = ?').get(m.knowledge_id) : null;
  const mayEdit = can(req.admin, 'inbox', 'aanpassen');
  const bezig = t.draft_status === 'bezig';
  const nodig = /\[VUL IN/i.test(t.draft || '') || !!(m && m.needs_frank);
  const kort = m && m.korting_id ? kortingen.get(m.korting_id) : null;
  const zegForm = ai.ready() ? html`<form method="post" action="/admin/inbox/${t.id}/voorstel" class="ib-zeg ${nodig ? 'nodig' : ''}">${csrf(req)}
      <label class="ib-zeg-kop" for="zeg-${t.id}">Zeg het tegen Claude</label>
      <textarea id="zeg-${t.id}" name="instruction" rows="6" placeholder="Bijv.: nee, cadeauverpakking doen we niet. Of: korter. Of: zeg dat het donderdag wordt."></textarea>
      <div class="ib-zeg-acties">
        <button type="button" class="btn small ghost" data-mic hidden>🎤 Inspreken</button>
        <label class="ib-zeg-onthoud" title="Claude onthoudt dit en weet het de volgende keer zelf"><input type="checkbox" name="onthoud" value="1" checked> Onthouden</label>
        <button class="btn small">Herschrijf het antwoord</button>
      </div></form>` : '';
  const isWa = wa.isWa(t);
  const text = t.draft || (t.draft_status === 'mislukt' || !ai.ready() ? (isWa ? 'Hoi' + (t.name ? ' ' + t.name.split(' ')[0] : '') + '! ' : leeg(t.merk, t.name ? t.name.split(' ')[0] : '')) : '');
  const waDicht = isWa && t.source !== 'voorbeeld' && !wa.windowOpen(t);
  res.send(adminPage(req, { title: t.subject, body: html`
  ${bezig ? raw('<meta http-equiv="refresh" content="4">') : ''}
  <p class="small"><a href="/admin/inbox">‹ Inbox</a></p>
  <div class="panel ib-who"><b>${who(t)}</b> <span class="small muted">${wa.isWa(t) ? html`WhatsApp ${wa.nicePhone(t.email)}` : t.email}</span>
    ${c ? html` · <a class="small" href="/admin/klanten/${c.id}">klantkaart</a>` : gg ? html` <span class="small muted">· geen klant</span>` : html` <span class="small muted">· aan ${merken.get(t.merk).adres()}</span>`}
    ${orders.map((o) => html`<div class="small"><a href="/admin/bestellingen/${o.id}">${o.number}</a> · ${o.status} · levering ${T.num(o.delivery_date)}</div>`)}
  </div>
  <div class="ib-thread">
    ${msgs.map((x) => {
      const [main, quoted] = splitQuoted(x.body_text);
      const att = x.attachments ? JSON.parse(x.attachments) : [];
      return html`<div class="ib-msg ${x.direction}">
        <div class="small muted"><b class="ib-lbl">${x.direction === 'in' ? 'Bericht:' : 'Antwoord:'}</b> ${x.direction === 'in' ? (x.from_name || x.from_email) : x.auto ? 'automatisch (Claude)' : merken.get(t.merk).naam} · ${T.numDateTime(x.created_at)}${x.status === 'mislukt' ? html` · <span class="badge warn">niet verstuurd</span> ${x.error}` : ''}</div>
        <div class="ib-body">${main}</div>
        ${quoted ? html`<details class="small muted"><summary>Eerdere tekst</summary><div class="ib-body">${quoted}</div></details>` : ''}
        ${att.length ? html`<div class="small">${att.map((a) => a.file ? html`<a class="badge" href="/admin/inbox/bijlage/${x.id}/${encodeURIComponent(a.file)}">📎 ${a.name}</a> ` : html`<span class="badge">${a.name} (te groot)</span> `)}</div>` : ''}
      </div>`;
    })}
  </div>
  ${mayEdit && t.kind === 'klant' ? html`
  <div class="panel ib-reply">
    <h2>Antwoord</h2>
    ${bezig ? html`<p class="muted">Claude schrijft een voorstel… (dit duurt een paar seconden)</p>` : ''}
    ${t.draft_status === 'mislukt' && m && m.error ? html`<div class="alert error small">Geen voorstel gelukt: ${m.error}</div>` : ''}
    ${m && m.reply ? html`<div class="ib-why small ${m.needs_frank ? 'warn' : ''}">
      ${m.needs_frank ? html`<b>Kijk even mee.</b> ` : ''}${m.reason}
      ${k ? html`<br>Gebaseerd op standaardantwoord <a href="/admin/inbox/antwoorden#k${k.id}">"${k.topic || k.question.slice(0, 40)}"</a>${m.match === 'zelfde' ? ' (zelfde vraag)' : ' (vergelijkbaar)'}.` : html`<br>Nieuwe vraag: nog geen standaardantwoord.`}
      ${/\[VUL IN/i.test(t.draft || '') ? html`<br><b>Claude weet iets niet.</b> Vertel het hieronder bij "Zeg het tegen Claude", dan schrijft Claude het antwoord opnieuw.` : ''}
    </div>` : ''}
    ${kort && !bezig ? html`<div class="ib-korting ${kort.status}"><b>🏷️ ${kortingen.describe(kort)}</b> voor ${kort.email}, code <b>${kort.code}</b>, ${kort.max_uses ? `${kort.max_uses} keer te gebruiken` : 'onbeperkt te gebruiken'}.<br>
      <span class="small">${kort.status === 'concept' ? 'Gaat aan zodra je dit antwoord verstuurt. De klant ziet hem dan in de winkelmand, bij afrekenen en in het account.' : kort.status === 'actief' ? 'Staat aan.' : 'Staat uit.'} <a href="/admin/kortingen">Alle kortingen</a></span></div>` : ''}
    ${nodig && !bezig ? zegForm : ''}
    ${!bezig ? html`<form method="post" action="/admin/inbox/${t.id}/versturen" class="form">${csrf(req)}
      ${waDicht ? html`<div class="alert error small">Het laatste bericht van deze klant is meer dan 24 uur oud. WhatsApp staat dan geen gewoon antwoord meer toe (regel van Meta). Bel of mail de klant, of wacht tot die opnieuw appt.</div>` : ''}
      <textarea name="text" rows="${isWa ? 6 : 14}" required>${text}</textarea>
      <label class="check"><input type="checkbox" name="remember" value="1" ${(!m || m.match !== 'zelfde') && !kort ? raw('checked') : ''}> <span>${m && m.match === 'zelfde' ? 'Vervang het standaardantwoord door deze tekst' : 'Onthoud dit antwoord, zodat Claude het de volgende keer weet'}</span></label>
      <label class="check"><input type="checkbox" name="auto_ok" value="1" ${k && k.auto_ok ? raw('checked') : ''}> <span>Bij dezelfde vraag mag dit antwoord voortaan automatisch</span></label>
      <div class="ib-btns"><button class="btn" ${waDicht ? raw('disabled') : ''}>${isWa ? 'Versturen via WhatsApp' : 'Versturen'}</button></div>
    </form>
    ${!nodig ? zegForm : ''}` : ''}
  </div>
  <div class="ib-btns">
    ${t.status !== 'gearchiveerd' ? html`<form method="post" action="/admin/inbox/${t.id}/status">${csrf(req)}<input type="hidden" name="status" value="gearchiveerd"><button class="btn small ghost">Archiveren (geen antwoord nodig)</button></form>`
      : html`<form method="post" action="/admin/inbox/${t.id}/status">${csrf(req)}<input type="hidden" name="status" value="open"><button class="btn small ghost">Terug naar Te doen</button></form>`}
    <form method="post" action="/admin/inbox/${t.id}/status">${csrf(req)}<input type="hidden" name="status" value="spam"><button class="btn small ghost" data-confirm="Zeker? Tik nog eens">Spam</button></form>
  </div>` : ''}
  ${mayEdit && t.kind !== 'klant' ? html`<form method="post" action="/admin/inbox/${t.id}/status">${csrf(req)}<input type="hidden" name="status" value="klant"><button class="btn small ghost">Dit is wél een klantmail</button></form>` : ''}
  <form method="post" action="/admin/inbox/${t.id}/ongelezen" class="ib-ongelezen">${csrf(req)}<button class="btn small ghost">Markeer als ongelezen</button></form>` }));
});

r.post('/inbox/:id/versturen', edit, async (req, res) => {
  const t = db.prepare('SELECT * FROM inbox_threads WHERE id = ?').get(req.params.id);
  if (!t) return res.redirect('/admin/inbox');
  const m = meta(t);
  const text = String(req.body.text || '').replace(/\r/g, '').trim();
  const autoOk = !!req.body.auto_ok;
  let knowledgeId = m && m.match === 'zelfde' ? m.knowledge_id : null;
  if (/\[VUL IN/i.test(text)) {
    flash(req, 'Er staat nog [VUL IN] in je antwoord. Vul dat eerst in.', 'error');
    db.prepare('UPDATE inbox_threads SET draft = ? WHERE id = ?').run(text, t.id);
    return res.redirect(`/admin/inbox/${t.id}`);
  }
  try {
    await inbox.reply(t.id, text, { adminUserId: req.admin.id, knowledgeId });
  } catch (e) {
    flash(req, 'Niet verstuurd: ' + e.message, 'error');
    db.prepare('UPDATE inbox_threads SET draft = ? WHERE id = ?').run(text, t.id);
    return res.redirect(`/admin/inbox/${t.id}`);
  }
  // Korting die Claude klaarzette gaat nu echt aan.
  let kortMsg = '';
  const kort = m && m.korting_id ? kortingen.get(m.korting_id) : null;
  if (kort && kort.status === 'concept') {
    kortingen.setStatus(kort.id, 'actief');
    log(req, `korting ${kort.code} aangezet (${kortingen.describe(kort)})`, 'kortingen', kort.id);
    kortMsg = ` Korting ${kort.code} (${kortingen.describe(kort)}) staat nu aan.`;
  }
  if (kort) req.body.remember = ''; // persoonlijke korting niet als standaardantwoord bewaren
  // Leren van dit antwoord.
  const lastIn = db.prepare("SELECT body_text FROM inbox_messages WHERE thread_id = ? AND direction = 'in' ORDER BY id DESC LIMIT 1").get(t.id);
  if (req.body.remember) {
    if (knowledgeId) db.prepare('UPDATE inbox_knowledge SET answer = ?, auto_ok = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?').run(text, autoOk ? 1 : 0, knowledgeId);
    else knowledgeId = inbox.remember({ question: (m && m.question_summary) || splitQuoted(lastIn && lastIn.body_text)[0].slice(0, 500), answer: text, topic: m && m.topic, threadId: t.id, by: req.admin.name, autoOk });
  } else if (knowledgeId) db.prepare('UPDATE inbox_knowledge SET auto_ok = ? WHERE id = ?').run(autoOk ? 1 : 0, knowledgeId);
  log(req, 'mail beantwoord', 'inbox_threads', t.id, { onthouden: !!req.body.remember, automatisch: autoOk });
  flash(req, `Verstuurd naar ${who(t)}.${kortMsg}${req.body.remember ? ' Claude onthoudt dit antwoord.' : ''}`);
  const next = db.prepare("SELECT id FROM inbox_threads WHERE kind = 'klant' AND status = 'open' AND id != ? AND merk = ? ORDER BY last_at LIMIT 1").get(t.id, t.merk || 'gingergold');
  res.redirect(next ? `/admin/inbox/${next.id}` : '/admin/inbox');
});

r.post('/inbox/:id/voorstel', edit, async (req, res) => {
  const instruction = String(req.body.instruction || '').trim().slice(0, 500);
  // Iets wat Claude moet weten (geen stijlwens als "korter") bewaren we, zodat het de volgende keer vanzelf goed gaat.
  const out = await ai.draft(Number(req.params.id), { instruction });
  // Een persoonlijke korting is geen algemeen feit: die bewaren we als korting (zie /admin/kortingen), niet als iets wat Claude onthoudt.
  if (instruction && req.body.onthoud && !(out && out.korting_id) && !/^(korter|langer|formeler|vriendelijker|anders|opnieuw)\.?$/i.test(instruction)) {
    inbox.addFeit(instruction, { threadId: Number(req.params.id), by: req.admin.name });
    log(req, 'inbox: Claude onthoudt "' + instruction.slice(0, 80) + '"', 'inbox_threads', Number(req.params.id));
  }
  res.redirect(`/admin/inbox/${req.params.id}`);
});

r.post('/inbox/voorbeeld-weg', edit, (req, res) => {
  const n = voorbeeld.verwijder();
  log(req, 'inbox voorbeeldmails verwijderd (' + n + ')', 'inbox_threads', null);
  res.redirect('/admin/inbox');
});

// Zoals in Gmail: terug naar ongelezen, dan staat hij weer bovenaan.
r.post('/inbox/:id/ongelezen', need('inbox'), (req, res) => {
  db.prepare('UPDATE inbox_threads SET unread = 1 WHERE id = ?').run(Number(req.params.id));
  res.redirect('/admin/inbox');
});

r.post('/inbox/:id/status', edit, (req, res) => {
  const id = Number(req.params.id);
  const s = req.body.status;
  if (s === 'spam') db.prepare("UPDATE inbox_threads SET kind = 'spam', status = 'gearchiveerd' WHERE id = ?").run(id);
  else if (s === 'klant') db.prepare("UPDATE inbox_threads SET kind = 'klant', status = 'open', draft_status = 'geen' WHERE id = ?").run(id);
  else if (s === 'open' || s === 'gearchiveerd') db.prepare('UPDATE inbox_threads SET status = ? WHERE id = ?').run(s, id);
  log(req, 'inbox status ' + s, 'inbox_threads', id);
  res.redirect(s === 'klant' || s === 'open' ? `/admin/inbox/${id}` : '/admin/inbox');
});

r.get('/inbox/bijlage/:mid/:file', need('inbox'), (req, res) => {
  const m = db.prepare('SELECT attachments FROM inbox_messages WHERE id = ?').get(req.params.mid);
  const a = m && m.attachments && JSON.parse(m.attachments).find((x) => x.file === req.params.file);
  const p = a && inbox.attachmentPath(req.params.mid, a.file);
  if (!p || !fs.existsSync(p)) return res.status(404).send('Bijlage niet gevonden');
  const image = /^image\/(png|jpe?g|gif|webp|heic)$/i.test(a.type);
  res.set('Content-Type', image ? a.type : 'application/octet-stream');
  res.set('Content-Disposition', `${image ? 'inline' : 'attachment'}; filename="${String(a.name).replace(/[^\w.\- ]+/g, '_')}"`);
  res.set('Content-Security-Policy', "default-src 'none'");
  res.sendFile(p);
});

// ---- Zelf een nieuwe mail sturen ----
r.get('/inbox/nieuw', edit, (req, res) => { const merk = merkVan(req); res.send(adminPage(req, { title: 'Nieuwe mail', body: html`<p class="small"><a href="/admin/inbox">‹ Inbox</a></p>
  <form class="panel form" method="post">${csrf(req)}
  <p class="small muted">Van: ${merken.get(merk).naam} (${merken.get(merk).adres()})</p>
  <label class="f">Aan (e-mailadres)<input type="email" name="to" value="${req.query.aan || ''}" required></label>
  <label class="f">Onderwerp<input name="subject" required></label>
  <label class="f">Bericht<textarea name="text" rows="12" required>${leeg(merk)}</textarea></label>
  <button class="btn">Versturen</button></form>` })); });
r.post('/inbox/nieuw', edit, async (req, res) => {
  const to = String(req.body.to || '').trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(to)) { flash(req, 'Dat e-mailadres klopt niet.', 'error'); return res.redirect('/admin/inbox/nieuw'); }
  const merk = merkVan(req);
  const c = merk === 'gingergold' ? db.prepare('SELECT id, first_name, last_name FROM customers WHERE email = ?').get(to) : null;
  const ins = db.prepare("INSERT INTO inbox_threads (email, name, subject, source, status, unread, customer_id, merk) VALUES (?, ?, ?, 'mail', 'beantwoord', 0, ?, ?)")
    .run(to, c ? [c.first_name, c.last_name].filter(Boolean).join(' ') || null : null, String(req.body.subject || '').slice(0, 300), c ? c.id : null, merk);
  const id = Number(ins.lastInsertRowid);
  // Een nieuw gesprek: geen "Re:" in het onderwerp.
  db.prepare('UPDATE inbox_threads SET subject = ? WHERE id = ?').run('Re: ' + String(req.body.subject || ''), id);
  try { await inbox.reply(id, req.body.text, { adminUserId: req.admin.id }); flash(req, `Verstuurd naar ${to}.`); }
  catch (e) { flash(req, 'Niet verstuurd: ' + e.message, 'error'); }
  db.prepare('UPDATE inbox_threads SET subject = ? WHERE id = ?').run(String(req.body.subject || ''), id);
  log(req, 'nieuwe mail', 'inbox_threads', id);
  res.redirect(`/admin/inbox/${id}`);
});

// ---- Standaardantwoorden (wat Claude geleerd heeft) ----
r.post('/inbox/feit/:fid/weg', edit, (req, res) => {
  const f = db.prepare('SELECT merk FROM inbox_feiten WHERE id = ?').get(Number(req.params.fid));
  if (zelfdeMerk(req, f)) db.prepare('UPDATE inbox_feiten SET active = 0 WHERE id = ?').run(Number(req.params.fid));
  res.redirect('/admin/inbox/antwoorden#feiten');
});

r.get('/inbox/antwoorden', need('inbox'), (req, res) => {
  const merk = merkVan(req);
  const ks = db.prepare('SELECT * FROM inbox_knowledge WHERE active = 1 AND merk = ? ORDER BY topic, id').all(merk);
  const fs = inbox.feiten(merk);
  const mayEdit = can(req.admin, 'inbox', 'aanpassen');
  const autoOn = settings.get(merken.get(merk).autoSetting);
  res.send(adminPage(req, { title: 'Standaardantwoorden', body: html`<p class="small"><a href="/admin/inbox">‹ Inbox</a></p>
  <div class="panel" id="feiten"><h2>Wat Claude van je weet</h2>
    <p class="small muted">Wat je bij een mail tegen Claude zegt (bijv. "nee, cadeauverpakking doen we niet") komt hier. Claude gebruikt het bij elk antwoord.</p>
    ${fs.length ? html`<ul class="ib-feiten">${fs.map((f) => html`<li><span>${f.text}</span> <span class="small muted">${T.numDateTime(f.created_at)}</span>${mayEdit ? html` <form method="post" action="/admin/inbox/feit/${f.id}/weg" style="display:inline">${csrf(req)}<button class="btn small ghost" data-confirm="Zeker? Tik nog eens">Weg</button></form>` : ''}</li>`)}</ul>` : html`<p class="muted small">Nog niets.</p>`}
  </div>
  <div class="panel"><h2>Automatisch beantwoorden</h2>
    <p class="small">Staat dit aan, dan verstuurt Claude zelf een antwoord als een klant precies dezelfde vraag stelt als een standaardantwoord met het vinkje <b>automatisch</b>. Nooit bij klachten, geld, kapotte flessen, gezondheid of opzeggen: die krijg je altijd zelf te zien. Per gesprek gaat er hooguit één automatisch antwoord uit.</p>
    ${mayEdit ? html`<form method="post" action="/admin/inbox/antwoorden/auto">${csrf(req)}<input type="hidden" name="on" value="${autoOn ? '' : '1'}">
      <button class="btn small ${autoOn ? 'ghost' : ''}">${autoOn ? 'Automatisch beantwoorden UITzetten' : 'Automatisch beantwoorden AANzetten'}</button> <span class="small muted">Nu: ${autoOn ? 'aan' : 'uit'}</span></form>` : html`<p>Nu: ${autoOn ? 'aan' : 'uit'}</p>`}
  </div>
  <p class="small muted">Elk antwoord dat je verstuurt met het vinkje "Onthoud dit antwoord" komt hier. Claude gebruikt ze als voorbeeld voor nieuwe mails. Je kunt ze hier aanpassen of weggooien.</p>
  ${ks.map((k) => html`<form class="panel form" id="k${k.id}" method="post" action="/admin/inbox/antwoorden/${k.id}">${csrf(req)}
    <label class="f">Onderwerp<input name="topic" value="${k.topic || ''}"></label>
    <label class="f">Vraag<textarea name="question" rows="2">${k.question}</textarea></label>
    <label class="f">Antwoord<textarea name="answer" rows="8">${k.answer}</textarea></label>
    <label class="check"><input type="checkbox" name="auto_ok" value="1" ${k.auto_ok ? raw('checked') : ''}> <span>Mag automatisch verstuurd worden</span></label>
    <p class="small muted">${k.times_used}× gebruikt · ${T.numDateTime(k.created_at)}${k.created_by ? ' · ' + k.created_by : ''}</p>
    ${mayEdit ? html`<div class="ib-btns"><button class="btn small">Opslaan</button> <button class="btn small ghost" name="delete" value="1" data-confirm="Zeker weggooien? Tik nog eens">Weggooien</button></div>` : ''}
  </form>`)}
  ${mayEdit ? html`<form class="panel form" method="post" action="/admin/inbox/antwoorden/nieuw">${csrf(req)}<h2>Zelf een standaardantwoord toevoegen</h2>
    <label class="f">Onderwerp<input name="topic" placeholder="bijv. houdbaarheid"></label>
    <label class="f">Vraag<textarea name="question" rows="2" required placeholder="Hoe lang is een fles houdbaar?"></textarea></label>
    <label class="f">Antwoord<textarea name="answer" rows="8" required>${leeg(merk)}</textarea></label>
    <label class="check"><input type="checkbox" name="auto_ok" value="1"> <span>Mag automatisch verstuurd worden</span></label>
    <button class="btn small">Toevoegen</button></form>` : ''}` }));
});
r.post('/inbox/antwoorden/auto', edit, (req, res) => {
  settings.set(merken.get(merkVan(req)).autoSetting, !!req.body.on); log(req, 'automatisch beantwoorden ' + (req.body.on ? 'aan' : 'uit') + ' (' + merken.get(merkVan(req)).kort + ')');
  flash(req, req.body.on ? 'Automatisch beantwoorden staat aan.' : 'Automatisch beantwoorden staat uit.'); res.redirect('/admin/inbox/antwoorden');
});
r.post('/inbox/antwoorden/nieuw', edit, (req, res) => {
  if (String(req.body.question || '').trim() && String(req.body.answer || '').trim()) inbox.remember({ question: req.body.question.trim(), answer: req.body.answer.replace(/\r/g, '').trim(), topic: req.body.topic, by: req.admin.name, autoOk: !!req.body.auto_ok, merk: merkVan(req) });
  res.redirect('/admin/inbox/antwoorden');
});
r.post('/inbox/antwoorden/:kid', edit, (req, res) => {
  const kid = Number(req.params.kid);
  if (!zelfdeMerk(req, db.prepare('SELECT merk FROM inbox_knowledge WHERE id = ?').get(kid))) return res.redirect('/admin/inbox/antwoorden');
  if (req.body.delete) db.prepare('UPDATE inbox_knowledge SET active = 0 WHERE id = ?').run(kid);
  else db.prepare('UPDATE inbox_knowledge SET topic = ?, question = ?, answer = ?, auto_ok = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?')
    .run(String(req.body.topic || '').trim() || null, String(req.body.question || '').trim(), String(req.body.answer || '').replace(/\r/g, '').trim(), req.body.auto_ok ? 1 : 0, kid);
  log(req, req.body.delete ? 'standaardantwoord weggegooid' : 'standaardantwoord aangepast', 'inbox_knowledge', kid);
  flash(req, req.body.delete ? 'Weggegooid.' : 'Opgeslagen.');
  res.redirect('/admin/inbox/antwoorden' + (req.body.delete ? '' : '#k' + kid));
});

// ---- Koppeling (alleen hoofdbeheerder): versturen (Mailservice), Claude-sleutel ----
// In de FB Bouw-admin: alleen het afzenderadres en de ondertekening van FB Bouw.
const fbKoppeling = (req, res) => res.send(adminPage(req, { title: 'Instellingen FB Bouw', body: html`<p class="small"><a href="/admin/inbox">‹ Inbox</a></p>
  <form class="panel form" method="post" autocomplete="off">${csrf(req)}
    <p class="small">Mail aan <b>@fbbouwenonderhoud.nl</b> en het contactformulier op de website komen in deze inbox. Antwoorden gaan uit vanaf dit adres, met deze ondertekening.</p>
    <label class="f">Afzender<input type="email" name="fbbouw_email" value="${merken.get('fbbouw').adres()}"></label>
    <label class="f">Onder elk antwoord<textarea name="fbbouw_signature" rows="5">${settings.get('fbbouw_signature')}</textarea></label>
    <div class="ib-btns"><button class="btn">Opslaan</button></div>
  </form>` }));
r.get('/inbox/koppeling', ownerOnly, (req, res) => {
  if (merkVan(req) === 'fbbouw') return fbKoppeling(req, res);
  const c = inbox.config();
  const st = smtpIn.status();
  const last = db.prepare("SELECT created_at, from_email FROM inbox_messages WHERE direction = 'in' ORDER BY id DESC LIMIT 1").get();
  const fromEnv = (k) => (process.env[k] ? html` <span class="small muted">(staat in .env op de server)</span>` : '');
  const kept = (v) => (v ? '•••••••• (ingevuld, laat leeg om te houden)' : '');
  res.send(adminPage(req, { title: 'Inbox koppelen', body: html`<p class="small"><a href="/admin/inbox">‹ Inbox</a></p>
  <div class="panel"><h2>Ontvangen</h2>
    <p class="small">Mail naar ${st.domains.map((d) => '…@' + d).join(', ')} komt rechtstreeks op de webshopserver binnen.</p>
    <dl class="kv"><dt>Server</dt><dd>${st.listening ? 'luistert' : 'staat uit'}</dd>
    <dt>Laatste mail</dt><dd>${last ? `${T.numDateTime(last.created_at)} van ${last.from_email}` : 'nog geen'}</dd></dl>
    <p class="small muted">Test: stuur vanaf je eigen mail een berichtje naar info@gingergold.nl. Binnen een minuut staat het in de inbox.</p>
  </div>
  <form class="panel form" method="post" autocomplete="off">${csrf(req)}
    <h2>1. Versturen (Mailservice van de VPS)</h2>
    <p class="small">Bij TransIP: <b>VPS › Mailservice</b> › tandwiel › <b>Gebruikersnaam en wachtwoord</b>. Neem die twee hier over.</p>
    <label class="f">Gebruikersnaam${fromEnv('MAILSERVICE_USER')}<input name="mailservice_user" value="${c.relayUser}" autocomplete="off"></label>
    <label class="f">Wachtwoord${fromEnv('MAILSERVICE_PASSWORD')}<input type="password" name="mailservice_password" placeholder="${kept(c.relayPassword)}" autocomplete="new-password"></label>
    <label class="f">Afzender<input type="email" name="inbox_email" value="${c.address}"></label>
    <h2>2. Claude</h2>
    <p class="small">Maak op <a href="https://console.anthropic.com/settings/keys" target="_blank" rel="noopener">console.anthropic.com</a> een sleutel (API key) aan en zet er wat tegoed op. Plak de sleutel hier.</p>
    <label class="f">Claude-sleutel${fromEnv('ANTHROPIC_API_KEY')}<input type="password" name="anthropic_api_key" placeholder="${c.anthropicKey ? kept(true) : 'sk-ant-…'}" autocomplete="new-password"></label>
    <label class="check"><input type="checkbox" name="inbox_ai_enabled" value="1" ${settings.get('inbox_ai_enabled') ? raw('checked') : ''}> <span>Claude stelt bij elke mail een antwoord voor</span></label>
    <h2>3. WhatsApp</h2>
    <p class="small">Uit Meta (developers.facebook.com › jouw app › WhatsApp › API-instellingen). Zet bij Meta als webhook:<br>
      Callback-URL: <b>https://gingergold.nl/whatsapp/webhook</b><br>Verificatietoken: <b>${wa.config().verifyToken}</b><br>en vink bij webhookvelden <b>messages</b> aan.</p>
    <label class="f">Telefoonnummer-ID${fromEnv('WA_PHONE_NUMBER_ID')}<input name="wa_phone_number_id" value="${wa.config().phoneNumberId}" inputmode="numeric" autocomplete="off"></label>
    <label class="f">Toegangssleutel (permanente token)${fromEnv('WA_TOKEN')}<input type="password" name="wa_token" placeholder="${kept(wa.config().token)}" autocomplete="new-password"></label>
    <label class="f">App-geheim (App Secret)${fromEnv('WA_APP_SECRET')}<input type="password" name="wa_app_secret" placeholder="${kept(wa.config().appSecret)}" autocomplete="new-password"></label>
    <h2>4. Ondertekening</h2>
    <label class="f">Onder elk antwoord (Ginger Gold)<textarea name="inbox_signature" rows="3">${settings.get('inbox_signature')}</textarea></label>
    <p class="small muted">De mail van FB Bouw en Onderhoud staat in een eigen admin: <a href="https://${merken.get('fbbouw').adminHost()}/admin/inbox" target="_blank" rel="noopener">${merken.get('fbbouw').adminHost()}</a>.</p>
    <details class="small"><summary>Toch een TransIP-mailbox gebruiken? (niet nodig)</summary>
      <label class="f">Wachtwoord van de mailbox${fromEnv('INBOX_PASSWORD')}<input type="password" name="inbox_password" placeholder="${kept(c.password)}" autocomplete="new-password"></label></details>
    <div class="ib-btns"><button class="btn">Opslaan</button> <button class="btn ghost" name="test" value="1">Opslaan en testen</button></div>
  </form>
  <p class="small muted">Wachtwoorden en sleutels worden alleen op de server bewaard en nooit meer getoond.</p>` }));
});
r.post('/inbox/koppeling', ownerOnly, async (req, res) => {
  if (merkVan(req) === 'fbbouw') {
    if (req.body.fbbouw_email) settings.set('fbbouw_email', String(req.body.fbbouw_email).trim().toLowerCase());
    if (req.body.fbbouw_signature) settings.set('fbbouw_signature', String(req.body.fbbouw_signature).replace(/\r/g, '').trim());
    log(req, 'instellingen FB Bouw gewijzigd'); flash(req, 'Opgeslagen.');
    return res.redirect('/admin/inbox/koppeling');
  }
  if (req.body.inbox_email) settings.set('inbox_email', String(req.body.inbox_email).trim().toLowerCase());
  if (req.body.mailservice_user !== undefined) settings.set('mailservice_user', String(req.body.mailservice_user).trim());
  if (req.body.mailservice_password) settings.set('mailservice_password', String(req.body.mailservice_password));
  if (req.body.inbox_password) settings.set('inbox_password', String(req.body.inbox_password));
  if (req.body.anthropic_api_key) settings.set('anthropic_api_key', String(req.body.anthropic_api_key).trim());
  if (req.body.wa_phone_number_id !== undefined) settings.set('wa_phone_number_id', String(req.body.wa_phone_number_id).replace(/\D/g, ''));
  if (req.body.wa_token) settings.set('wa_token', String(req.body.wa_token).trim());
  if (req.body.wa_app_secret) settings.set('wa_app_secret', String(req.body.wa_app_secret).trim());
  settings.set('inbox_ai_enabled', !!req.body.inbox_ai_enabled);
  if (req.body.inbox_signature) settings.set('inbox_signature', String(req.body.inbox_signature).replace(/\r/g, '').trim());
  log(req, 'inbox-koppeling gewijzigd');
  if (!req.body.test) { flash(req, 'Opgeslagen.'); return res.redirect('/admin/inbox/koppeling'); }
  const out = [];
  out.push(smtpIn.status().listening ? 'Ontvangen: server luistert.' : 'Ontvangen: lukt niet (server luistert niet).');
  if (inbox.config().password) { try { const n = await worker.fetchMail(); out.push(`Mailbox: verbonden (${n} opgehaald).`); } catch (e) { out.push('Mailbox: lukt niet (' + e.message + ').'); } }
  try { const tr = inbox.transport(); if (!tr) throw new Error('nog geen gegevens'); await tr.verify(); out.push('Versturen: werkt.'); } catch (e) { out.push('Versturen: lukt niet (' + e.message + ').'); }
  if (wa.ready()) { try { const n = await wa.check(); out.push(`WhatsApp: werkt (${n.display_phone_number || ''} ${n.verified_name || ''}).`.replace(' )', ')')); } catch (e) { out.push('WhatsApp: lukt niet (' + e.message + ').'); } }
  else if (wa.config().phoneNumberId || wa.config().token) out.push('WhatsApp: nog niet compleet (nummer-id en toegangssleutel nodig).');
  const key = inbox.config().anthropicKey;
  if (key) {
    try { const Anthropic = require('@anthropic-ai/sdk'); await new Anthropic({ apiKey: key }).models.retrieve(ai.MODEL); out.push('Claude: werkt.'); } catch (e) { out.push('Claude: lukt niet (' + e.message + ').'); }
  } else out.push('Claude: nog geen sleutel.');
  flash(req, out.join(' '), out.some((x) => x.includes('lukt niet')) ? 'error' : 'ok');
  res.redirect('/admin/inbox/koppeling');
});

// ---- Meldingen op de telefoon ----
r.post('/inbox/push', need('inbox'), (req, res) => {
  try { push.subscribe(req.admin.id, req.body.subscription, req.get('user-agent'), merkVan(req)); res.json({ ok: true }); }
  catch (e) { res.status(400).json({ ok: false, error: e.message }); }
});
r.post('/inbox/push/uit', need('inbox'), (req, res) => { push.unsubscribe(req.body.endpoint); res.json({ ok: true }); });
r.post('/inbox/push/test', need('inbox'), async (req, res) => {
  const n = await push.notify({ title: merken.get(merkVan(req)).naam, body: 'Meldingen werken! Zo zie je het als er een mail binnenkomt.', url: '/admin/inbox', tag: 'test', merk: merkVan(req) });
  res.json({ ok: n > 0, sent: n });
});

module.exports = r;

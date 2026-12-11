// Breng een vriend. Besluiten en regels: docs/referral-programma.md (versie 4, 6 dec 2026).
// Kort: elke nieuwe klant die via jouw code samen minimaal €24,95 (excl. verzendkosten) betaalt binnen 12 maanden,
// levert jou 1 beloning op. 1 beloning = 1 gratis fles bij een betaalde bestelling, of €5 uitbetaald vanaf 5 beloningen.
const db = require('./db');
const T = require('./time');
const settings = require('./settings');
const mail = require('./mail');
const { html, euro } = require('./html');

const S = (k) => settings.get(k);
const nowIso = () => new Date().toISOString().slice(0, 19).replace('T', ' ');
function addMonths(dateStr, n) {
  const d = new Date(String(dateStr).slice(0, 10) + 'T12:00:00Z');
  d.setUTCMonth(d.getUTCMonth() + n);
  return d.toISOString().slice(0, 10);
}

// ---- Codes ----
const ALPHA = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // zonder 0/O, 1/I/L
function makeCode(firstName) {
  const base = String(firstName || 'GG').normalize('NFD').replace(/[^A-Za-z]/g, '').toUpperCase().slice(0, 8) || 'GG';
  for (let i = 0; i < 50; i++) {
    let tail = ''; for (let j = 0; j < 3; j++) tail += ALPHA[Math.floor(Math.random() * ALPHA.length)];
    const code = `${base}-${tail}`;
    if (!db.prepare('SELECT 1 FROM customers WHERE referral_code = ? COLLATE NOCASE').get(code)) return code;
  }
  throw new Error('Kon geen unieke code maken');
}
function ensureCode(customer) {
  if (!customer) return null;
  if (customer.referral_code) return customer.referral_code;
  const code = makeCode(customer.first_name);
  db.prepare('UPDATE customers SET referral_code = ? WHERE id = ? AND referral_code IS NULL').run(code, customer.id);
  return db.prepare('SELECT referral_code FROM customers WHERE id = ?').get(customer.id).referral_code;
}
const cleanCode = (c) => String(c || '').trim().toUpperCase().replace(/\s+/g, '').slice(0, 20);
function referrerByCode(code) {
  const c = cleanCode(code);
  if (!c) return null;
  return db.prepare('SELECT * FROM customers WHERE referral_code = ? COLLATE NOCASE').get(c) || null;
}
// Controle bij het afrekenen (melding voor de klant, of null als het goed is).
function checkCodeForCheckout(code, { email, customer } = {}) {
  if (!cleanCode(code)) return { ok: false, error: null };
  const ref = referrerByCode(code);
  if (!ref || ref.referral_blocked) return { ok: false, error: 'Deze vriendencode bestaat niet (meer). Je kunt ook zonder code bestellen.' };
  if ((customer && customer.id === ref.id) || (email && String(email).toLowerCase() === String(ref.email).toLowerCase())) return { ok: false, error: 'Je kunt je eigen vriendencode niet gebruiken.' };
  const cust = customer || (email && db.prepare('SELECT * FROM customers WHERE email = ?').get(email));
  if (cust && hasPaidOrder(cust.id)) return { ok: false, error: 'Een vriendencode geldt alleen bij je eerste bestelling.' };
  return { ok: true, referrer: ref };
}
const hasPaidOrder = (customerId) => !!db.prepare("SELECT 1 FROM orders WHERE customer_id = ? AND status IN ('betaald','verzonden','terugbetaald')").get(customerId);

// ---- Adres-sleutel: postcode + huisnummer + toevoeging, genormaliseerd ----
function addressKey(postcode, houseNumber) {
  const pc = String(postcode || '').toUpperCase().replace(/\s+/g, '');
  const m = String(houseNumber || '').trim().match(/^(\d+)\s*[-\s]*\s*(.*)$/);
  if (!pc || !m) return null;
  const add = m[2].toLowerCase().replace(/[\s-]/g, '');
  return `${pc}|${Number(m[1])}|${add}`;
}

// ---- Besteed bedrag van de nieuwe klant (excl. verzendkosten, min terugbetalingen) ----
function spendOf(ref) {
  const r = db.prepare(`SELECT COALESCE(SUM(total_cents - COALESCE(shipping_cents,0) - COALESCE(refunded_cents,0)),0) v FROM orders
    WHERE customer_id = ? AND status IN ('betaald','verzonden','terugbetaald') AND id >= ? AND date(paid_at) <= ?`).get(ref.referred_customer_id, ref.first_order_id || 0, ref.qualify_deadline || '9999-12-31');
  return Math.max(0, r.v);
}

function rewardFor(ref) {
  const c = db.prepare('SELECT * FROM customers WHERE id = ?').get(ref.referrer_customer_id);
  if (!c) return;
  if (c.reward_debt > 0) { db.prepare('UPDATE customers SET reward_debt = reward_debt - 1 WHERE id = ?').run(c.id); return; }
  db.prepare('INSERT INTO rewards (customer_id, referral_id, expires_at) VALUES (?,?,?)').run(c.id, ref.id, addMonths(T.today(), S('reward_validity_months')));
  const n = available(c.id);
  const friend = db.prepare('SELECT first_name FROM customers WHERE id = ?').get(ref.referred_customer_id);
  mail.send({ to: c.email, kind: 'referral_beloning', customer_id: c.id, subject: 'Er heeft iemand via jou besteld!', title: 'Er heeft iemand via jou besteld!',
    body: html`<p>Hoi ${c.first_name}, ${friend && friend.first_name ? friend.first_name : 'een vriend'} heeft via jouw code besteld. Bedankt!</p><p>Je hebt nu <b>${n} ${n === 1 ? 'beloning' : 'beloningen'}</b>. Neem een gratis fles mee bij je volgende bestelling, of laat ze uitbetalen vanaf ${S('payout_min_rewards')} beloningen.</p><p><a href="/account/breng-een-vriend">Bekijk je beloningen</a></p>` });
}
function approve(ref) {
  db.prepare("UPDATE referrals SET status = 'approved', decided_at = ? WHERE id = ?").run(nowIso(), ref.id);
  rewardFor(ref);
}
// Bedrag bijwerken en zo nodig goedkeuren of intrekken.
function recompute(refId) {
  const ref = db.prepare('SELECT * FROM referrals WHERE id = ?').get(refId);
  if (!ref) return;
  const spend = spendOf(ref);
  db.prepare('UPDATE referrals SET referred_spend_cents = ? WHERE id = ?').run(spend, ref.id);
  const thr = S('referral_spend_threshold_cents');
  if (ref.status === 'qualifying') {
    if (spend >= thr) approve({ ...ref, referred_spend_cents: spend });
    else if (spend === 0 && db.prepare("SELECT status FROM orders WHERE id = ?").get(ref.first_order_id)?.status === 'terugbetaald') {
      db.prepare("UPDATE referrals SET status = 'revoked', reject_reason = 'Eerste bestelling terugbetaald', decided_at = ? WHERE id = ?").run(nowIso(), ref.id);
    }
  } else if (ref.status === 'approved' && spend < thr) {
    db.prepare("UPDATE referrals SET status = 'revoked', reject_reason = 'Terugbetaling: onder de drempel', decided_at = ? WHERE id = ?").run(nowIso(), ref.id);
    const rw = db.prepare('SELECT * FROM rewards WHERE referral_id = ?').get(ref.id);
    if (rw && rw.status === 'available') db.prepare("UPDATE rewards SET status = 'revoked' WHERE id = ?").run(rw.id);
    else db.prepare('UPDATE customers SET reward_debt = reward_debt + 1 WHERE id = ?').run(ref.referrer_customer_id);
  }
}

// ---- Checks bij de eerste betaalde bestelling ----
function checks(referrer, order) {
  if (!referrer || referrer.referral_blocked) return { status: 'rejected', reason: 'Code geblokkeerd' };
  if (referrer.id === order.customer_id) return { status: 'rejected', reason: 'Eigen code' };
  const key = addressKey(order.postcode, order.house_number);
  if (key) {
    const known = db.prepare('SELECT * FROM address_keys WHERE address_key = ?').get(key);
    if (known && known.first_customer_id !== order.customer_id) return { status: 'rejected', reason: 'Adres was al klant' };
    if (key === addressKey(referrer.postcode, referrer.house_number)) return { status: 'rejected', reason: 'Zelfde adres als aanbrenger' };
  }
  // Twijfel: zelfde IP-adres als de aanbrenger (laatste 30 dagen), of heel veel aanmeldingen in 24 uur.
  const ip = db.prepare('SELECT ip_address FROM order_ip_log WHERE order_id = ?').get(order.id);
  if (ip && ip.ip_address && db.prepare("SELECT 1 FROM order_ip_log WHERE customer_id = ? AND ip_address = ? AND created_at >= datetime('now','-30 days')").get(referrer.id, ip.ip_address)) {
    return { status: 'flagged', reason: 'Zelfde IP-adres als aanbrenger' };
  }
  const burst = db.prepare("SELECT COUNT(*) n FROM referrals WHERE referrer_customer_id = ? AND created_at >= datetime('now','-1 day')").get(referrer.id).n;
  if (burst > S('flag_burst_threshold')) return { status: 'flagged', reason: `Meer dan ${S('flag_burst_threshold')} aanmeldingen in 24 uur` };
  return { status: 'qualifying', reason: null };
}
function startReferral(referrer, order, source) {
  const c = checks(referrer, order);
  const deadline = addMonths(String(order.paid_at || order.created_at || T.today()).slice(0, 10), S('referral_qualify_window_months'));
  const id = db.prepare(`INSERT INTO referrals (referrer_customer_id, referred_customer_id, first_order_id, source, status, qualify_deadline, reject_reason, decided_at)
    VALUES (?,?,?,?,?,?,?,?)`).run(referrer.id, order.customer_id, order.id, source, c.status, deadline, c.reason, c.status === 'rejected' ? nowIso() : null).lastInsertRowid;
  if (c.status === 'qualifying') recompute(id);
  return id;
}

// Na elke betaalde bestelling (los of abonnement). Aanroepen nadat de status op betaald staat.
function onPaid(orderId) {
  const o = db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId);
  if (!o || !o.customer_id) return;
  db.transaction(() => {
    // 1. Eerste bestelling met een code: referral starten.
    const prior = db.prepare("SELECT COUNT(*) n FROM orders WHERE customer_id = ? AND id != ? AND status IN ('betaald','verzonden','terugbetaald')").get(o.customer_id, o.id).n;
    if (!prior && o.referral_code && !db.prepare('SELECT 1 FROM referrals WHERE referred_customer_id = ?').get(o.customer_id)) {
      const ref = referrerByCode(o.referral_code);
      if (ref) startReferral(ref, o, 'code');
    }
    // 2. Lopende referral van deze klant: bedrag bijwerken.
    for (const r of db.prepare("SELECT id FROM referrals WHERE referred_customer_id = ? AND status = 'qualifying'").all(o.customer_id)) recompute(r.id);
    // 3. Gereserveerde gratis flessen zijn nu echt gebruikt.
    db.prepare("UPDATE rewards SET status = 'redeemed_bottle' WHERE redeemed_order_id = ? AND status = 'reserved_order'").run(o.id);
    // 4. Adres onthouden (na de checks, zodat de eigen eerste bestelling niet tegen zichzelf telt).
    const key = addressKey(o.postcode, o.house_number);
    if (key) db.prepare('INSERT OR IGNORE INTO address_keys (address_key, first_customer_id, first_order_id) VALUES (?,?,?)').run(key, o.customer_id, o.id);
  })();
}
// Na een (gedeeltelijke) terugbetaling of annulering van een betaalde bestelling.
function onRefund(orderId) {
  const o = db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId);
  if (!o || !o.customer_id) return;
  for (const r of db.prepare("SELECT id FROM referrals WHERE referred_customer_id = ? AND status IN ('qualifying','approved')").all(o.customer_id)) recompute(r.id);
}
// Bestelling mislukt of geannuleerd voordat hij betaald is: gereserveerde flessen terug.
function releaseOrder(orderId) {
  db.prepare("UPDATE rewards SET status = CASE WHEN expires_at < date('now') THEN 'expired' ELSE 'available' END, redeemed_order_id = NULL WHERE redeemed_order_id = ? AND status = 'reserved_order'").run(orderId);
}
function logIp(orderId, customerId, ip) {
  if (ip) db.prepare('INSERT INTO order_ip_log (order_id, customer_id, ip_address) VALUES (?,?,?)').run(orderId, customerId || null, String(ip).slice(0, 64));
}

// ---- Beloningen ----
const available = (customerId) => db.prepare("SELECT COUNT(*) n FROM rewards WHERE customer_id = ? AND status = 'available' AND expires_at >= date('now')").get(customerId).n;
// Reserveer n gratis flessen voor een bestelling (oudste eerst).
function reserveForOrder(customerId, n, orderId) {
  const ids = db.prepare("SELECT id FROM rewards WHERE customer_id = ? AND status = 'available' AND expires_at >= date('now') ORDER BY expires_at, id LIMIT ?").all(customerId, n).map((r) => r.id);
  const up = db.prepare("UPDATE rewards SET status = 'reserved_order', redeemed_order_id = ? WHERE id = ?");
  ids.forEach((id) => up.run(orderId, id));
  return ids.length;
}

// ---- Uitbetaling ----
function validIban(iban) {
  const s = String(iban || '').toUpperCase().replace(/\s+/g, '');
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{10,30}$/.test(s)) return null;
  const r = (s.slice(4) + s.slice(0, 4)).replace(/[A-Z]/g, (ch) => String(ch.charCodeAt(0) - 55));
  let mod = 0; for (const ch of r) mod = (mod * 10 + Number(ch)) % 97;
  return mod === 1 ? s : null;
}
function ageOn(dob, today = T.today()) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dob || '')) return -1;
  let a = Number(today.slice(0, 4)) - Number(dob.slice(0, 4));
  if (today.slice(5) < dob.slice(5)) a--;
  return a;
}
function requestPayout(customerId, b) {
  const min = S('payout_min_rewards');
  const n = Math.floor(Number(b.count) || 0);
  const avail = available(customerId);
  if (avail < min) throw new Error(`Uitbetalen kan vanaf ${min} beloningen.`);
  if (n < min || n > avail) throw new Error(`Kies tussen ${min} en ${avail} beloningen.`);
  const name = String(b.full_name || '').trim().slice(0, 120);
  const address = String(b.address || '').trim().slice(0, 300);
  if (!name || !address) throw new Error('Vul je volledige naam en adres in.');
  if (ageOn(b.date_of_birth) < S('payout_min_age')) throw new Error(`Uitbetalen kan alleen als je ${S('payout_min_age')} jaar of ouder bent.`);
  const iban = validIban(b.iban);
  if (!iban) throw new Error('Dit IBAN klopt niet. Controleer het nummer.');
  if (!b.own_account) throw new Error('Bevestig dat de rekening op jouw naam staat.');
  return db.transaction(() => {
    const id = db.prepare('INSERT INTO payouts (customer_id, reward_count, amount_cents, full_name, date_of_birth, address, iban, kvk_number) VALUES (?,?,?,?,?,?,?,?)')
      .run(customerId, n, n * S('reward_payout_cents'), name, b.date_of_birth, address, iban, String(b.kvk_number || '').trim().slice(0, 20) || null).lastInsertRowid;
    const ids = db.prepare("SELECT id FROM rewards WHERE customer_id = ? AND status = 'available' AND expires_at >= date('now') ORDER BY expires_at, id LIMIT ?").all(customerId, n).map((r) => r.id);
    const up = db.prepare("UPDATE rewards SET status = 'reserved_payout', payout_id = ? WHERE id = ?");
    ids.forEach((r) => up.run(id, r));
    return id;
  })();
}
function payoutStatus(payoutId, status, reason = null) {
  const p = db.prepare('SELECT * FROM payouts WHERE id = ?').get(payoutId);
  if (!p) return;
  db.transaction(() => {
    if (status === 'approved') db.prepare("UPDATE payouts SET status = 'approved' WHERE id = ?").run(p.id);
    if (status === 'paid') {
      db.prepare("UPDATE payouts SET status = 'paid', paid_at = ? WHERE id = ?").run(nowIso(), p.id);
      db.prepare("UPDATE rewards SET status = 'paid_out' WHERE payout_id = ?").run(p.id);
    }
    if (status === 'rejected') {
      db.prepare("UPDATE payouts SET status = 'rejected', reject_reason = ? WHERE id = ?").run(reason, p.id);
      db.prepare("UPDATE rewards SET status = CASE WHEN expires_at < date('now') THEN 'expired' ELSE 'available' END, payout_id = NULL WHERE payout_id = ?").run(p.id);
    }
  })();
}

// ---- Admin: twijfelgeval beoordelen, handmatig koppelen, blokkeren ----
function decideFlagged(refId, ok) {
  const ref = db.prepare("SELECT * FROM referrals WHERE id = ? AND status = 'flagged'").get(refId);
  if (!ref) return;
  if (ok) { db.prepare("UPDATE referrals SET status = 'qualifying', reject_reason = NULL WHERE id = ?").run(ref.id); recompute(ref.id); }
  else db.prepare("UPDATE referrals SET status = 'rejected', reject_reason = COALESCE(reject_reason, 'Afgewezen na controle'), decided_at = ? WHERE id = ?").run(nowIso(), ref.id);
}
function manualLink(code, orderNumber) {
  const referrer = referrerByCode(code);
  if (!referrer) throw new Error('Onbekende code.');
  const o = db.prepare('SELECT * FROM orders WHERE number = ?').get(String(orderNumber || '').trim());
  if (!o || !o.customer_id) throw new Error('Onbekend bestelnummer.');
  const first = db.prepare("SELECT * FROM orders WHERE customer_id = ? AND status IN ('betaald','verzonden','terugbetaald') ORDER BY paid_at, id LIMIT 1").get(o.customer_id);
  if (!first || first.id !== o.id) throw new Error('Dit is niet de eerste betaalde bestelling van deze klant.');
  if (T.diffDays(String(o.paid_at).slice(0, 10), T.today()) > S('manual_link_window_days')) throw new Error(`Koppelen kan tot ${S('manual_link_window_days')} dagen na de eerste bestelling.`);
  if (db.prepare('SELECT 1 FROM referrals WHERE referred_customer_id = ?').get(o.customer_id)) throw new Error('Deze klant is al gekoppeld.');
  // Het adres van deze bestelling staat al in address_keys (van deze klant zelf): dat telt niet als 'al klant'.
  return startReferral(referrer, o, 'manual');
}

// ---- Dagelijks onderhoud ----
function daily() {
  const today = T.today();
  db.prepare("UPDATE referrals SET status = 'expired', decided_at = ? WHERE status = 'qualifying' AND qualify_deadline < ?").run(nowIso(), today);
  db.prepare("UPDATE rewards SET status = 'expired' WHERE status = 'available' AND expires_at < ?").run(today);
  // Gereserveerde flessen van bestellingen die niet betaald zijn: na 1 dag weer vrijgeven.
  for (const r of db.prepare(`SELECT DISTINCT w.redeemed_order_id id FROM rewards w JOIN orders o ON o.id = w.redeemed_order_id
    WHERE w.status = 'reserved_order' AND (o.status IN ('mislukt','geannuleerd') OR (o.status = 'open' AND o.created_at < datetime('now','-1 day')))`).all()) releaseOrder(r.id);
  // Herinnering 30 dagen voor het vervallen.
  const soon = T.addDays(today, 30);
  for (const c of db.prepare("SELECT customer_id, COUNT(*) n FROM rewards WHERE status = 'available' AND reminder_sent = 0 AND expires_at <= ? GROUP BY customer_id").all(soon)) {
    const cu = db.prepare('SELECT * FROM customers WHERE id = ?').get(c.customer_id);
    if (cu) mail.send({ to: cu.email, kind: 'referral_vervalt', customer_id: cu.id, subject: 'Je beloningen vervallen binnenkort', title: 'Je beloningen vervallen binnenkort',
      body: html`<p>Hoi ${cu.first_name}, je hebt ${c.n} ${c.n === 1 ? 'beloning' : 'beloningen'} die binnen 30 dagen vervallen. Neem ze mee als gratis fles bij je volgende bestelling.</p><p><a href="/account/breng-een-vriend">Bekijk je beloningen</a></p>` });
    db.prepare("UPDATE rewards SET reminder_sent = 1 WHERE customer_id = ? AND status = 'available' AND expires_at <= ?").run(c.customer_id, soon);
  }
  require('./iplog').cleanup();
  db.prepare(`DELETE FROM order_ip_log WHERE created_at < datetime('now', '-${Number(S('ip_retention_months')) || 6} months')`).run();
  // Privacyverklaring: bezoekcodes bij paginabezoeken en herkomst na 6 maanden losgekoppeld (alleen tellingen blijven).
  db.prepare("UPDATE pageviews SET visitor = NULL WHERE visitor IS NOT NULL AND day < date('now', '-6 months')").run();
  db.prepare("UPDATE touches SET visitor = NULL, referrer = NULL WHERE visitor IS NOT NULL AND created_at < datetime('now', '-6 months')").run();
  // Berichten (inbox, contactformulier) 2 jaar na laatste contact weg; wachtlijst na 1 jaar weg (privacyverklaring).
  db.prepare("DELETE FROM contact_messages WHERE created_at < datetime('now', '-2 years')").run();
  db.prepare("DELETE FROM waitlist WHERE created_at < datetime('now', '-1 year')").run();
  require('./inbox').cleanupOld();
}

// ---- Overzichten ----
function summaryFor(customerId) {
  const refs = db.prepare(`SELECT r.*, c.first_name FROM referrals r JOIN customers c ON c.id = r.referred_customer_id WHERE r.referrer_customer_id = ? ORDER BY r.id DESC`).all(customerId);
  const rewards = db.prepare('SELECT * FROM rewards WHERE customer_id = ? ORDER BY expires_at, id').all(customerId);
  const payouts = db.prepare('SELECT * FROM payouts WHERE customer_id = ? ORDER BY id DESC').all(customerId);
  return { refs, rewards, payouts, available: available(customerId), brought: refs.filter((r) => r.status === 'approved').length };
}
const STATUS_NL = { pending: 'wacht', qualifying: 'onderweg', approved: 'goed', rejected: 'afgewezen', flagged: 'controle', revoked: 'ingetrokken', expired: 'verlopen',
  available: 'beschikbaar', reserved_order: 'in bestelling', reserved_payout: 'wordt uitbetaald', redeemed_bottle: 'gratis fles', paid_out: 'uitbetaald',
  requested: 'aangevraagd', paid: 'betaald' };

module.exports = { ensureCode, makeCode, cleanCode, referrerByCode, checkCodeForCheckout, addressKey, onPaid, onRefund, releaseOrder, logIp,
  available, reserveForOrder, validIban, ageOn, requestPayout, payoutStatus, decideFlagged, manualLink, daily, summaryFor, recompute, addMonths, STATUS_NL, euro };

// Staafgrafiek op het dashboard: omzet, bestellingen of flessen, altijd één staaf per dag (Frank 10 dec), ook bij Jaar en Alles.
const db = require('../lib/db');
const T = require('../lib/time');
const { html, raw, euro } = require('../lib/html');

// Maximum van de as = 3 nette stappen (1, 2, 2.5, 5 × 10^n), bij aantallen altijd hele getallen.
function niceMax(v, integer) {
  const raw = Math.max(v, integer ? 3 : 1) / 3;
  const p = Math.pow(10, Math.floor(Math.log10(raw)));
  for (const m of [1, 2, 2.5, 5, 10]) { const st = m * p; if (st >= raw && (!integer || Number.isInteger(st))) return st * 3; }
  return Math.ceil(raw) * 3;
}

const firstOfNext = (ym) => new Date(Date.UTC(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)), 1)).toISOString().slice(0, 7);
const monthName = (ym) => { const m = T.MONTHS[Number(ym.slice(5, 7)) - 1]; return m[0].toUpperCase() + m.slice(1) + ' ' + ym.slice(0, 4); };

function chartPanel(query, keep) {
  const today = T.today(); const thisYm = today.slice(0, 7);
  const mode = ['3m', 'jaar', 'alles'].includes(query.g) ? query.g : 'maand';
  const what = ['omzet', 'best', 'fles'].includes(query.gw) ? query.gw : 'omzet';
  const perMonth = false; // altijd staven per dag
  const longRange = mode === 'jaar' || mode === 'alles';
  let from, to, back = null, fwd = null, label;
  if (mode === 'maand') {
    const ym = /^\d{4}-\d{2}$/.test(query.gm || '') && query.gm <= thisYm ? query.gm : thisYm;
    from = ym + '-01'; to = T.addDays(firstOfNext(ym) + '-01', -1);
    back = T.addDays(from, -1).slice(0, 7); fwd = firstOfNext(ym) <= thisYm ? firstOfNext(ym) : null;
    label = monthName(ym);
  } else if (mode === 'jaar') {
    const yr = /^\d{4}$/.test(query.gj || '') && query.gj <= today.slice(0, 4) ? query.gj : today.slice(0, 4);
    from = yr + '-01-01'; to = yr + '-12-31';
    back = String(Number(yr) - 1); fwd = Number(yr) < Number(today.slice(0, 4)) ? String(Number(yr) + 1) : null;
    label = yr;
  } else if (mode === 'alles') {
    const first = (db.prepare("SELECT MIN(date(paid_at)) d FROM orders WHERE test_mode = 0 AND status IN ('betaald','verzonden')").get().d || today).slice(0, 7);
    let ym = thisYm; for (let i = 0; i < 11; i++) ym = T.addDays(ym + '-01', -1).slice(0, 7); // minstens 12 maanden
    from = (first < ym ? first : ym) + '-01'; to = today;
    label = `Sinds ${monthName(first).toLowerCase()}`;
  } else {
    const end = /^\d{4}-\d{2}-\d{2}$/.test(query.ge || '') && query.ge <= today ? query.ge : today;
    to = end; from = T.addDays(end, -90);
    back = T.addDays(end, -91); fwd = end < today ? (T.addDays(end, 91) > today ? today : T.addDays(end, 91)) : null;
    label = `${T.num(from)} – ${T.num(to)}`;
  }
  // Staven: per dag, of per maand bij Jaar en Alles.
  const keyExpr = perMonth ? "strftime('%Y-%m', paid_at)" : 'date(paid_at)';
  const rev = Object.fromEntries(db.prepare(`SELECT ${keyExpr} d, COALESCE(SUM(ROUND((total_cents - COALESCE(shipping_cents,0)) / 1.09)),0) v, COUNT(*) n, SUM(is_first_order) nc FROM orders WHERE test_mode = 0 AND status IN ('betaald','verzonden') AND date(paid_at) BETWEEN ? AND ? GROUP BY d`).all(from, to).map((r) => [r.d, r]));
  const bot = Object.fromEntries(db.prepare(`SELECT ${keyExpr.replace('paid_at', 'o.paid_at')} d, SUM(CASE WHEN oi.kind='fles' THEN oi.qty ELSE 0 END) b FROM orders o JOIN order_items oi ON oi.order_id = o.id WHERE o.test_mode = 0 AND o.status IN ('betaald','verzonden') AND date(o.paid_at) BETWEEN ? AND ? GROUP BY d`).all(from, to).map((r) => [r.d, r.b]));
  const days = [];
  if (perMonth) { const endYm = mode === 'jaar' ? to.slice(0, 7) : thisYm; for (let m = from.slice(0, 7); m <= endYm; m = firstOfNext(m)) days.push(m); }
  else for (let d = from; d <= to; d = T.addDays(d, 1)) days.push(d);
  const val = (d) => (what === 'omzet' ? (rev[d] ? rev[d].v / 100 : 0) : what === 'best' ? (rev[d] ? rev[d].n : 0) : bot[d] || 0);
  const vals = days.map(val);
  const total = vals.reduce((a, b) => a + b, 0);
  const totRev = days.reduce((a, d) => a + (rev[d] ? rev[d].v : 0), 0);
  const totOrd = days.reduce((a, d) => a + (rev[d] ? rev[d].n : 0), 0);
  const totBot = days.reduce((a, d) => a + (bot[d] || 0), 0);
  const max = niceMax(Math.max(...vals), what !== 'omzet');
  const fmt = (v) => (what === 'omzet' ? (v >= 1000 ? `€${(v / 1000).toLocaleString('nl-NL', { maximumFractionDigits: 1 })}k` : `€${Math.round(v)}`) : String(Math.round(v * 10) / 10));
  const ticks = [0, max / 3, (2 * max) / 3, max];
  const tip = (d) => { const r = rev[d] || { v: 0, n: 0, nc: 0 }; const b = bot[d] || 0;
    return `${perMonth ? monthName(d) : T.num(d)}\nOmzet ${euro(r.v)}\n${r.n} ${r.n === 1 ? 'bestelling' : 'bestellingen'} · ${b} ${b === 1 ? 'fles' : 'flessen'}\n${r.nc || 0} ${r.nc === 1 ? 'nieuwe klant' : 'nieuwe klanten'}`; };
  // Twee versies: smal en hoog voor de telefoon, breed en laag voor de laptop (Frank 9 dec: op laptop veel te groot).
  const build = (W, H, cls) => {
  const R = 34, top = 10, bottom = 22, ph = H - top - bottom, pw = W - R;
  const bw = pw / days.length, gap = bw * (days.length > 120 ? 0.15 : days.length > 40 ? 0.3 : 0.4);
  const y = (v) => top + ph - (v / max) * ph;
  const bars = days.map((d, i) => {
    const v = vals[i]; const x = i * bw + gap / 2; const w = Math.max(1, bw - gap); const yy = y(v); const h = top + ph - yy;
    const r = Math.min(longRange ? 1 : 3, w / 2, h);
    const path = h > 0 ? `M${x},${top + ph} V${yy + r} Q${x},${yy} ${x + r},${yy} H${x + w - r} Q${x + w},${yy} ${x + w},${yy + r} V${top + ph} Z` : '';
    return `<a href="${perMonth ? `/admin?periode=maand&amp;dag=${d}-01` : `/admin?periode=dag&amp;dag=${d}`}" data-tip="${tip(d)}"><rect x="${i * bw}" y="${top}" width="${bw}" height="${ph}" fill="transparent"/>${path ? `<path d="${path}" class="${d === (perMonth ? thisYm : today) ? 'bar today' : 'bar'}"/>` : ''}</a>`;
  }).join('');
  const grid = ticks.map((t) => `<line x1="0" x2="${pw}" y1="${y(t)}" y2="${y(t)}" class="grid"/><text x="${W - 2}" y="${y(t) + 3.5}" class="ax" text-anchor="end">${fmt(t)}</text>`).join('');
  const step = perMonth ? Math.max(1, Math.ceil(days.length / 12)) : mode === '3m' ? (W > 400 ? 14 : 21) : 7;
  const mStep = Math.max(1, Math.ceil(days.length / 365 * (W > 400 ? 1 : 2)));
  const showX = (d, i) => (mode === 'maand' ? [7, 14, 21, 28].includes(Number(d.slice(8))) : longRange ? d.slice(8) === '01' && (Number(d.slice(5, 7)) - 1) % mStep === 0 : (days.length - 1 - i) % step === 0);
  const xText = (d) => (longRange ? (days.length > 366 ? d.slice(5, 7) + '-' + d.slice(2, 4) : T.MONTHS[Number(d.slice(5, 7)) - 1].slice(0, 3)) : perMonth ? (days.length > 12 ? d.slice(5, 7) + '-' + d.slice(2, 4) : T.MONTHS[Number(d.slice(5, 7)) - 1].slice(0, 3)) : mode === '3m' ? d.slice(8) + '-' + d.slice(5, 7) : Number(d.slice(8)));
  const xl = days.map((d, i) => (showX(d, i) ? `<text x="${longRange ? i * bw : i * bw + bw / 2}" y="${H - 6}" class="ax" text-anchor="${longRange ? 'start' : 'middle'}">${xText(d)}</text>` : '')).join('');
  return `<svg viewBox="0 0 ${W} ${H}" data-w="${W}" data-pw="${pw}" data-top="${top}" class="gg-chart ${cls}" role="img" aria-label="Staafgrafiek ${what} per ${perMonth ? 'maand' : 'dag'}, ${label}">${grid}${bars}${xl}</svg>`;
  };
  const svg = build(340, 190, 'narrow') + build(760, 170, 'wide');
  const qs = (o) => '/admin?' + new URLSearchParams(Object.entries({ ...keep, g: mode, gw: what, gm: query.gm, ge: query.ge, gj: query.gj, ...o }).filter(([, v]) => v != null && v !== '')) + '#grafiek';
  const nav = (dir) => (mode === 'maand' ? { gm: dir } : mode === 'jaar' ? { gj: dir } : { ge: dir });
  return html`<div class="panel" id="grafiek">
    <div class="chart-head">
      <div class="seg-tabs mini">${[['maand', 'Maand'], ['3m', '3 maanden'], ['jaar', 'Jaar'], ['alles', 'Alles']].map(([k, t]) => html`<a class="${mode === k ? 'on' : ''}" href="${qs({ g: k, gm: '', ge: '', gj: '' })}">${t}</a>`)}</div>
      <div class="chart-nav">${mode === 'alles' ? html`<b>${label}</b>` : html`${back ? html`<a class="btn small ghost" href="${qs(nav(back))}" aria-label="Eerder">←</a>` : html`<span class="btn small ghost disabled">←</span>`}<b>${label}</b>${fwd ? html`<a class="btn small ghost" href="${qs(nav(fwd))}" aria-label="Later">→</a>` : html`<span class="btn small ghost disabled">→</span>`}`}</div>
    </div>
    <dl class="chart-sum"><dt>Omzet excl. btw</dt><dd>${euro(totRev)}</dd><dt>Bestellingen</dt><dd>${totOrd}</dd><dt>Flessen</dt><dd>${totBot}</dd></dl>
    <div class="chart-wrap">${raw(svg)}<div class="chart-tip" hidden></div></div>
    <div class="seg-tabs mini" style="margin:8px 0 0">${[['omzet', 'Omzet'], ['best', 'Bestellingen'], ['fles', 'Flessen']].map(([k, t]) => html`<a class="${what === k ? 'on' : ''}" href="${qs({ gw: k })}">${t}</a>`)}</div>
    <p class="small muted" style="margin:6px 0 0">Omzet zonder btw en verzendkosten. Ga met je vinger of muis over de staven voor de details van elke ${perMonth ? 'maand' : 'dag'}.${total ? '' : ' Nog geen bestellingen in deze periode.'}</p>
  </div>`;
}
module.exports = { chartPanel };

// Staafgrafiek op het dashboard: per dag omzet, bestellingen of flessen (laatste 30 dagen of een maand).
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

function chartPanel(query, keep) {
  const today = T.today();
  const mode = query.g === 'maand' ? 'maand' : '30';
  const what = ['omzet', 'best', 'fles'].includes(query.gw) ? query.gw : 'omzet';
  let from, to, back, fwd, label;
  if (mode === 'maand') {
    const ym = /^\d{4}-\d{2}$/.test(query.gm || '') && query.gm <= today.slice(0, 7) ? query.gm : today.slice(0, 7);
    from = ym + '-01';
    const next = new Date(Date.UTC(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)), 1)).toISOString().slice(0, 10);
    to = T.addDays(next, -1);
    back = T.addDays(from, -1).slice(0, 7); fwd = next.slice(0, 7) <= today.slice(0, 7) ? next.slice(0, 7) : null;
    const m = T.MONTHS[Number(ym.slice(5, 7)) - 1]; label = m[0].toUpperCase() + m.slice(1) + ' ' + ym.slice(0, 4);
  } else {
    const end = /^\d{4}-\d{2}-\d{2}$/.test(query.ge || '') && query.ge <= today ? query.ge : today;
    to = end; from = T.addDays(end, -29);
    back = T.addDays(end, -30); fwd = end < today ? (T.addDays(end, 30) > today ? today : T.addDays(end, 30)) : null;
    label = `${T.nice(from, false)} – ${T.nice(to, false)}`;
  }
  const rev = Object.fromEntries(db.prepare(`SELECT date(paid_at) d, SUM(total_cents) v, SUM(vat_cents) vat, COUNT(*) n, SUM(is_first_order) nc FROM orders WHERE status IN ('betaald','verzonden') AND date(paid_at) BETWEEN ? AND ? GROUP BY d`).all(from, to).map((r) => [r.d, r]));
  const bot = Object.fromEntries(db.prepare(`SELECT date(o.paid_at) d, SUM(CASE WHEN oi.kind='fles' THEN oi.qty ELSE 0 END) b FROM orders o JOIN order_items oi ON oi.order_id = o.id WHERE o.status IN ('betaald','verzonden') AND date(o.paid_at) BETWEEN ? AND ? GROUP BY d`).all(from, to).map((r) => [r.d, r.b]));
  const days = []; for (let d = from; d <= to; d = T.addDays(d, 1)) days.push(d);
  const val = (d) => (what === 'omzet' ? (rev[d] ? rev[d].v / 100 : 0) : what === 'best' ? (rev[d] ? rev[d].n : 0) : bot[d] || 0);
  const vals = days.map(val);
  const total = vals.reduce((a, b) => a + b, 0);
  const totRev = days.reduce((a, d) => a + (rev[d] ? rev[d].v : 0), 0);
  const totEx = days.reduce((a, d) => a + (rev[d] ? rev[d].v - rev[d].vat : 0), 0);
  const totOrd = days.reduce((a, d) => a + (rev[d] ? rev[d].n : 0), 0);
  const totBot = days.reduce((a, d) => a + (bot[d] || 0), 0);
  const max = niceMax(Math.max(...vals), what !== 'omzet');
  const W = 340, H = 190, R = 34, top = 10, bottom = 22, ph = H - top - bottom, pw = W - R;
  const bw = pw / days.length, gap = Math.min(2, bw * 0.25);
  const y = (v) => top + ph - (v / max) * ph;
  const fmt = (v) => (what === 'omzet' ? (v >= 1000 ? `€${(v / 1000).toLocaleString('nl-NL', { maximumFractionDigits: 1 })}k` : `€${Math.round(v)}`) : String(Math.round(v * 10) / 10));
  const ticks = [0, max / 3, (2 * max) / 3, max];
  const tip = (d) => { const r = rev[d] || { v: 0, n: 0, nc: 0 }; const b = bot[d] || 0;
    return `${T.nice(d)}\nOmzet ${euro(r.v)} incl. btw\n${r.n} ${r.n === 1 ? 'bestelling' : 'bestellingen'} · ${b} ${b === 1 ? 'fles' : 'flessen'}\n${r.nc || 0} ${r.nc === 1 ? 'nieuwe klant' : 'nieuwe klanten'}`; };
  const bars = days.map((d, i) => {
    const v = vals[i]; const x = i * bw + gap / 2; const w = Math.max(1, bw - gap); const yy = y(v); const h = top + ph - yy;
    const r = Math.min(3, w / 2, h);
    const path = h > 0 ? `M${x},${top + ph} V${yy + r} Q${x},${yy} ${x + r},${yy} H${x + w - r} Q${x + w},${yy} ${x + w},${yy + r} V${top + ph} Z` : '';
    return `<a href="/admin?periode=dag&amp;dag=${d}" data-tip="${tip(d, i)}"><title>${tip(d, i)}</title><rect x="${i * bw}" y="${top}" width="${bw}" height="${ph}" fill="transparent"/>${path ? `<path d="${path}" class="${d === today ? 'bar today' : 'bar'}"/>` : ''}</a>`;
  }).join('');
  const grid = ticks.map((t) => `<line x1="0" x2="${pw}" y1="${y(t)}" y2="${y(t)}" class="grid"/><text x="${W - 2}" y="${y(t) + 3.5}" class="ax" text-anchor="end">${fmt(t)}</text>`).join('');
  const xl = days.map((d, i) => (mode === 'maand' ? [7, 14, 21, 28].includes(Number(d.slice(8))) : (days.length - 1 - i) % 7 === 0)
    ? `<text x="${i * bw + bw / 2}" y="${H - 6}" class="ax" text-anchor="middle">${Number(d.slice(8))}${mode === '30' ? ' ' + T.MONTHS[Number(d.slice(5, 7)) - 1].slice(0, 3) : ''}</text>` : '').join('');
  const svg = `<svg viewBox="0 0 ${W} ${H}" data-w="${W}" data-pw="${pw}" data-top="${top}" class="gg-chart" role="img" aria-label="Staafgrafiek ${what} per dag, ${label}">${grid}${bars}${xl}</svg>`;
  const qs = (o) => '/admin?' + new URLSearchParams(Object.entries({ ...keep, g: mode, gw: what, gm: query.gm, ge: query.ge, ...o }).filter(([, v]) => v != null && v !== '')) + '#grafiek';
  const nav = (dir) => (mode === 'maand' ? { gm: dir } : { ge: dir });
  return html`<div class="panel" id="grafiek">
    <div class="chart-head">
      <div class="seg-tabs mini"><a class="${mode === '30' ? 'on' : ''}" href="${qs({ g: '30', gm: '', ge: '' })}">30 dagen</a><a class="${mode === 'maand' ? 'on' : ''}" href="${qs({ g: 'maand', gm: '', ge: '' })}">Maand</a></div>
      <div class="chart-nav"><a class="btn small ghost" href="${qs(nav(back))}" aria-label="Eerder">←</a><b>${label}</b>${fwd ? html`<a class="btn small ghost" href="${qs(nav(fwd))}" aria-label="Later">→</a>` : html`<span class="btn small ghost disabled">→</span>`}</div>
    </div>
    <dl class="chart-sum"><dt>Omzet incl. btw</dt><dd>${euro(totRev)}</dd><dt>Omzet excl. btw</dt><dd>${euro(totEx)}</dd><dt>Bestellingen</dt><dd>${totOrd}</dd><dt>Flessen</dt><dd>${totBot}</dd></dl>
    <div class="chart-wrap">${raw(svg)}<div class="chart-tip" hidden></div></div>
    <div class="seg-tabs mini" style="margin:8px 0 0">${[['omzet', 'Omzet incl. btw'], ['best', 'Bestellingen'], ['fles', 'Flessen']].map(([k, t]) => html`<a class="${what === k ? 'on' : ''}" href="${qs({ gw: k })}">${t}</a>`)}</div>
    <p class="small muted" style="margin:6px 0 0">Schuif met je vinger over de staven voor de details van elke dag.${total ? '' : ' Nog geen bestellingen in deze periode.'}</p>
  </div>`;
}
module.exports = { chartPanel };

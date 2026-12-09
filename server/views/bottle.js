// Getekende fles in de echte vorm (300 ml siroopfles en 30 ml flesje met gouden PP28-dop),
// gevuld met goudgeel sap en met het donkergroene etiket. Placeholder tot er echte productfoto's zijn:
// dan in deze functie een <img> teruggeven.
const { raw } = require('../lib/html');
let n = 0;

const GOLD = (id) => `<linearGradient id="${id}g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#F6E3A1"/><stop offset=".35" stop-color="#D4AF5A"/><stop offset=".55" stop-color="#A9822F"/><stop offset=".75" stop-color="#E8C977"/><stop offset="1" stop-color="#B8903A"/></linearGradient>
  <linearGradient id="${id}cap" x1="0" x2="1"><stop offset="0" stop-color="#8a6a2a"/><stop offset=".18" stop-color="#e9d39a"/><stop offset=".4" stop-color="#c9a85c"/><stop offset=".7" stop-color="#a8853c"/><stop offset=".9" stop-color="#d9bd78"/><stop offset="1" stop-color="#7a5c22"/></linearGradient>
  <linearGradient id="${id}juice" x1="0" x2="1"><stop offset="0" stop-color="#9c6a0c"/><stop offset=".3" stop-color="#e0a92e"/><stop offset=".55" stop-color="#f2c54e"/><stop offset="1" stop-color="#8f600a"/></linearGradient>
  <linearGradient id="${id}glass" x1="0" x2="1"><stop offset="0" stop-color="#fff" stop-opacity=".25"/><stop offset=".12" stop-color="#fff" stop-opacity=".05"/><stop offset=".85" stop-color="#fff" stop-opacity=".02"/><stop offset="1" stop-color="#fff" stop-opacity=".2"/></linearGradient>
  <linearGradient id="${id}shine" x1="0" x2="1"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".5" stop-color="#fff" stop-opacity=".55"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>
  <linearGradient id="${id}round" x1="0" x2="1"><stop offset="0" stop-color="#000" stop-opacity=".45"/><stop offset=".25" stop-color="#000" stop-opacity="0"/><stop offset=".7" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".5"/></linearGradient>`;

function cap(id, x, y, w, h, ribs) {
  const lines = [];
  for (let i = 1; i < ribs; i++) { const xx = x + (w * i) / ribs; lines.push(`<line x1="${xx.toFixed(1)}" x2="${xx.toFixed(1)}" y1="${y + 1}" y2="${y + h * 0.42}"/>`); }
  return `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="2" fill="url(#${id}cap)"/>
  <g stroke="#6b4f1a" stroke-width=".5" opacity=".55">${lines.join('')}</g>
  <rect x="${x}" y="${y + h * 0.46}" width="${w}" height="1.2" fill="#6b4f1a" opacity=".45"/>
  <rect x="${x}" y="${y + h * 0.72}" width="${w}" height="1" fill="#6b4f1a" opacity=".35"/>
  <rect x="${x}" y="${y}" width="${w}" height="${h}" rx="2" fill="url(#${id}round)" opacity=".5"/>`;
}

function bottle(kind = 'fles', cls = '') {
  const id = 'b' + (++n);
  if (kind === 'shot') {
    const body = 'M21 40h38v4c0 2 15 4 15 14v52a8 8 0 0 1-8 8H14a8 8 0 0 1-8-8V58c0-10 15-12 15-14z';
    return raw(`<svg class="${cls}" viewBox="0 0 80 120" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Ginger Gold shot 30 ml">
  <defs>${GOLD(id)}<clipPath id="${id}c"><path d="${body}"/></clipPath></defs>
  <g clip-path="url(#${id}c)"><rect x="0" y="50" width="80" height="80" fill="url(#${id}juice)"/></g>
  <path d="${body}" fill="url(#${id}glass)" stroke="#fff" stroke-opacity=".25" stroke-width=".6"/>
  <rect x="6" y="64" width="68" height="40" fill="#123326"/>
  <rect x="6" y="64" width="68" height="40" fill="url(#${id}round)"/>
  <line x1="10" x2="70" y1="67" y2="67" stroke="url(#${id}g)" stroke-width=".5"/><line x1="10" x2="70" y1="101" y2="101" stroke="url(#${id}g)" stroke-width=".5"/>
  <text x="40" y="79" text-anchor="middle" font-family="Playfair Display, Georgia, serif" font-size="9.5" font-weight="600" fill="url(#${id}g)">Ginger Gold</text>
  <text x="40" y="88" text-anchor="middle" font-family="Montserrat, Arial" font-size="3.6" font-weight="600" letter-spacing=".8" fill="#d4af5a">MEGASTERK</text>
  <text x="40" y="97.5" text-anchor="middle" font-family="Playfair Display, Georgia, serif" font-size="6.5" fill="#f0d488">30 ml</text>
  <rect x="13" y="56" width="4" height="56" rx="2" fill="url(#${id}shine)" opacity=".7"/>
  ${cap(id, 17, 4, 46, 37, 22)}
</svg>`);
  }
  const body = 'M44 44h32v8c0 6 36 12 36 44v188a12 12 0 0 1-12 12H16a12 12 0 0 1-12-12V96c0-32 36-38 36-44z';
  return raw(`<svg class="${cls}" viewBox="0 0 120 300" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Ginger Gold fles 300 ml">
  <defs>${GOLD(id)}<clipPath id="${id}c"><path d="${body}"/></clipPath></defs>
  <g clip-path="url(#${id}c)"><rect x="0" y="66" width="120" height="240" fill="url(#${id}juice)"/><ellipse cx="60" cy="66" rx="60" ry="3" fill="#f6d77a" opacity=".6"/></g>
  <path d="${body}" fill="url(#${id}glass)" stroke="#fff" stroke-opacity=".25" stroke-width=".7"/>
  <rect x="4" y="132" width="112" height="120" fill="#123326"/>
  <rect x="4" y="132" width="112" height="120" fill="url(#${id}round)"/>
  <rect x="10" y="137" width="100" height="110" fill="none" stroke="url(#${id}g)" stroke-width=".8"/>
  <image href="/img/logo-label.svg" x="45" y="142" width="30" height="33"/>
  <text x="60" y="194" text-anchor="middle" font-family="Playfair Display, Georgia, serif" font-size="15" font-weight="600" fill="url(#${id}g)">Ginger Gold</text>
  <text x="60" y="207" text-anchor="middle" font-family="Montserrat, Arial" font-size="5" font-weight="600" letter-spacing="1" fill="#d4af5a">90% GEMBER · 10% CITROEN</text>
  <text x="60" y="221" text-anchor="middle" font-family="Playfair Display, Georgia, serif" font-style="italic" font-size="5.6" fill="#ece3cc">Puur. Alleen gember &amp; citroen.</text>
  <text x="60" y="238" text-anchor="middle" font-family="Montserrat, Arial" font-size="5.6" font-weight="600" letter-spacing="1.2" fill="#f0d488">300 ML · MEGASTERK</text>
  <rect x="16" y="96" width="6" height="186" rx="3" fill="url(#${id}shine)" opacity=".6"/>
  <rect x="96" y="100" width="3" height="170" rx="1.5" fill="url(#${id}shine)" opacity=".35"/>
  ${cap(id, 40, 4, 40, 42, 26)}
</svg>`);
}
module.exports = { bottle };

// Productbeeld: Franks echte flessen, digitaal gevuld en met etiket (zie scripts/productfoto/LEESMIJ.md).
// Echte foto's later? Vervang public/img/producten/fles-300ml.webp en shot-30ml.webp.
const { html } = require('../lib/html');
function bottle(kind = 'fles', cls = '') {
  const shot = kind === 'shot';
  return html`<img class="bottle-img ${cls}" src="/img/producten/${shot ? 'shot-30ml' : 'fles-300ml'}.webp?v=2" alt="Ginger Gold ${shot ? 'shot 30 ml' : 'fles 300 ml'}" width="${shot ? 569 : 495}" height="${shot ? 1067 : 1052}" loading="lazy" decoding="async">`;
}
module.exports = { bottle };

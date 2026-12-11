// Productbeeld: Franks echte flessen, digitaal gevuld en met etiket (zie scripts/productfoto/LEESMIJ.md).
// Echte foto's later? Vervang public/img/producten/fles-300ml.webp en shot-30ml.webp.
const { html } = require('../lib/html');
function bottle(kind = 'fles', cls = '') {
  const shot = kind === 'shot';
  return html`<img class="bottle-img ${cls}" src="/img/producten/${shot ? 'shot-30ml' : 'fles-300ml'}.webp?v=2" alt="Ginger Gold ${shot ? 'shot 30 ml' : 'fles 300 ml'}" width="${shot ? 569 : 495}" height="${shot ? 1067 : 1052}" loading="lazy" decoding="async">`;
}
// Productfoto's op groen (Frank 11 dec, AI-beeld): fles en shot los uitgesneden uit één foto.
function photo(kind = 'fles', cls = '') {
  const shot = kind === 'shot';
  return html`<img class="prod-photo ${cls}" src="/img/foto/${shot ? 'shot-30ml-groen' : 'fles-300ml-groen'}.webp?v=1" alt="Ginger Gold ${shot ? 'shot 30 ml' : 'fles 300 ml'}" width="${shot ? 360 : 440}" height="${shot ? 774 : 983}" loading="lazy" decoding="async">`;
}
function duo(cls = '') {
  return html`<img class="duo-photo ${cls}" src="/img/foto/duo-groen-700.webp?v=1" srcset="/img/foto/duo-groen-700.webp?v=1 700w, /img/foto/duo-groen-1200.webp?v=1 1200w" sizes="(max-width: 800px) 90vw, 420px" alt="Ginger Gold fles 300 ml en shot 30 ml" width="700" height="875" loading="lazy" decoding="async">`;
}
function heroPhoto() {
  return html`<img class="hero-photo" src="/img/foto/hero-gember-citroen-1000.webp?v=1" srcset="/img/foto/hero-gember-citroen-640.webp?v=1 640w, /img/foto/hero-gember-citroen-1000.webp?v=1 1000w, /img/foto/hero-gember-citroen-1600.webp?v=1 1600w" sizes="(max-width: 800px) 100vw, 50vw" alt="Ginger Gold fles en shot tussen verse gember en citroen" width="1000" height="563" fetchpriority="high" decoding="async">`;
}
module.exports = { bottle, photo, duo, heroPhoto };

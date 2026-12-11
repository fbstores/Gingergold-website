// Productbeeld: Franks AI-foto's (Nano Banana, 11 dec), vrijstaand op transparant. Originelen in docs/productfoto/nano-banana/.
// Echte foto's later? Vervang public/img/producten/fles-300ml.webp en shot-30ml.webp.
const { html } = require('../lib/html');
function bottle(kind = 'fles', cls = '') {
  const shot = kind === 'shot';
  return html`<img class="bottle-img ${cls}" src="/img/producten/${shot ? 'shot-30ml' : 'fles-300ml'}.webp?v=3" alt="Ginger Gold ${shot ? 'shot 30 ml' : 'fles 300 ml'}" width="${shot ? 529 : 449}" height="1100" loading="lazy" decoding="async">`;
}
function heroPhoto() {
  return html`<img class="hero-bg" src="/img/foto/hero-gember-citroen-1000.webp?v=1" srcset="/img/foto/hero-gember-citroen-640.webp?v=1 640w, /img/foto/hero-gember-citroen-1000.webp?v=1 1000w, /img/foto/hero-gember-citroen-1600.webp?v=1 1600w" sizes="100vw" alt="Ginger Gold fles en shot tussen verse gember en citroen" width="1000" height="563" fetchpriority="high" decoding="async">`;
}
// Frank 11 dec: flesjes op een rots bij een bergbeekje (Nano Banana), staand 4:5.
const naturePhoto = (cls = 'nature-photo') => html`<img class="${cls}" src="/img/foto/flesjes-beekje-700.webp?v=1" srcset="/img/foto/flesjes-beekje-700.webp?v=1 700w, /img/foto/flesjes-beekje-1200.webp?v=1 1200w" sizes="(min-width: 800px) 480px, 100vw" alt="Ginger Gold fles en shot op een rots bij een bergbeek, met verse gember en citroen" width="700" height="875" loading="lazy" decoding="async">`;

module.exports = { bottle, heroPhoto, naturePhoto };

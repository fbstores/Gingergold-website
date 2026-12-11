// Gemeenschappelijke opmaak voor alle klantpagina's.
const fs = require('fs');
const path = require('path');
const { html, raw } = require('../lib/html');
const T = require('../lib/time');
const settings = require('../lib/settings');
const delivery = require('../lib/delivery');
const payments = require('../lib/payments');

const logo = raw(fs.readFileSync(path.join(__dirname, '../../public/img/logo.svg'), 'utf8').replace(/<\?xml[^>]*>/, ''));

const NAV = [
  ['/bestellen', 'Bestellen'],
  ['/abonnement', 'Abonnement'],
  ['/ons-verhaal', 'Ons verhaal'],
  ['/wat-zit-erin', 'Wat zit erin'],
  ['/veelgestelde-vragen', 'Vragen'],
  ['/contact', 'Contact'],
];

function topbar() {
  const b = delivery.bannerInfo();
  const custom = settings.get('banner_text');
  if (custom) return html`<div class="topbar">${custom}</div>`;
  if (b.status === 'pauze') return html`<div class="topbar">We leveren weer vanaf <b>${T.nice(b.pauseUntil)}</b>. Bestellen kan al, voor die leverdag.</div>`;
  if (b.status === 'prelaunch' && !b.orderingOpen) return html`<div class="topbar">We starten en versturen op <b>${T.nice(b.firstDate)}</b>. <a href="/#wachtlijst">Zet je op de wachtlijst</a></div>`;
  if (!b.next.date) return html`<div class="topbar">Alle leverdagen zijn op dit moment vol. <a href="/#wachtlijst">Laat je e-mail achter</a></div>`;
  return html`<div class="topbar">Volgende verzenddag: <b>${T.nice(b.next.date)}</b> · bestel vóór ${b.next.cutoff}${b.showRemaining ? html` · nog ${Math.floor(b.remaining)} flessen` : ''}</div>`;
}

function cartCount(req) {
  const c = (req.session && req.session.cart) || {};
  return Object.values(c).reduce((s, n) => s + Number(n || 0), 0);
}

function page(req, { title, description, body, active = '', bare = false }) {
  const s = settings.all();
  const count = cartCount(req);
  const wa = s.whatsapp_number ? `https://wa.me/${s.whatsapp_number.replace(/\D/g, '')}` : '/contact';
  const fullTitle = title ? `${title} · Ginger Gold` : 'Ginger Gold · De sterkste gembersap van Nederland';
  return String(html`<!doctype html>
<html lang="nl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${fullTitle}</title>
<meta name="description" content="${description || 'Ginger Gold: puur gembersap, 90% gember en 10% citroen. Rauw geperst, niet verhit, supersterk. In glazen flessen met gouden dop.'}">
<meta name="theme-color" content="#0f2a20">
<link rel="icon" href="/img/logo.svg" type="image/svg+xml">
<link rel="preload" href="/fonts/PlayfairDisplay.ttf" as="font" type="font/ttf" crossorigin>
<link rel="stylesheet" href="/css/site.css?v=10">
<meta property="og:title" content="${fullTitle}">
<meta property="og:image" content="/img/logo.svg">
</head>
<body>
${payments.mode === 'demo' || payments.mode === 'test' ? require('../lib/testmode').on() ? html`<div class="testbar">Testmodus (alleen voor jou als beheerder) · bestellen kan, betalen ${payments.mode === 'demo' ? 'is nagebootst' : 'gaat via de testomgeving van ICEPAY'}</div>` : require('../lib/delivery').orderingOpen() ? html`<div class="testbar">Testversie · betalingen zijn ${payments.mode === 'demo' ? 'nagebootst' : 'in de testomgeving van ' + (payments.provider === 'stripe' ? 'Stripe' : 'ICEPAY')}, er wordt niets afgeschreven</div>` : '' : ''}
${topbar()}
<header class="header">
  <div class="wrap">
    <a class="brand" href="/" aria-label="Ginger Gold, naar de homepage">${logo}<span class="gold">Ginger Gold</span></a>
    <nav class="nav" id="nav">
      ${NAV.map(([href, label]) => html`<a href="${href}" class="${active === href ? 'active' : ''}">${label}</a>`)}
      <a href="/account">${req.customer ? 'Mijn account' : 'Inloggen'}</a>
    </nav>
    <a href="/winkelmand" class="nav-cart cart-link header-cart" style="color:var(--cream);text-decoration:none" aria-label="Winkelmand">
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M5 7h14l-1.5 12h-11z"/><path d="M9 7a3 3 0 0 1 6 0"/></svg>
      <span class="cart-count" ${count ? '' : raw('hidden')}>${count}</span>
    </a>
    <button class="menu-btn" aria-expanded="false" aria-controls="nav" onclick="var n=document.getElementById('nav');n.classList.toggle('open');this.setAttribute('aria-expanded',n.classList.contains('open'))">Menu</button>
  </div>
</header>
<main>
${body}
</main>
<footer class="footer">
  <div class="wrap">
    <div class="cols">
      <div>
        <div class="mark gold">Ginger Gold</div>
        <p class="muted" style="font-family:var(--serif);font-style:italic;font-size:1.05rem">Puur. Alleen gember &amp; citroen. Verder niets!</p>
        <p class="small muted">Vers geperst, op woensdag.<br>Vragen? Stuur ons een WhatsApp of mail naar <a style="display:inline" href="mailto:${s.contact_email}">${s.contact_email}</a>.</p>
      </div>
      <div>
        <p class="eyebrow">Winkel</p>
        <a href="/bestellen">Bestellen</a><a href="/abonnement">Abonnement</a><a href="/breng-een-vriend">Breng een vriend</a><a href="/challenge">#GingerGoldChallenge</a><a href="https://nl.trustpilot.com/review/gingergold.nl" target="_blank" rel="noopener">Reviews (Trustpilot)</a><a href="/account">Mijn account</a>
      </div>
      <div>
        <p class="eyebrow">Ginger Gold</p>
        <a href="/ons-verhaal">Ons verhaal</a><a href="/wat-zit-erin">Wat zit erin</a><a href="/veelgestelde-vragen">Veelgestelde vragen</a><a href="/contact">Contact</a>
        <a href="${s.instagram_url}" rel="noopener">Instagram</a><a href="${s.tiktok_url}" rel="noopener">TikTok</a>
      </div>
    </div>
    <div class="legal">
      ${s.company_line} · KvK ${s.kvk} · btw ${s.btw} · ${s.address}<br>
      <a style="display:inline" href="/algemene-voorwaarden">Algemene voorwaarden</a> · <a style="display:inline" href="/privacy">Privacyverklaring</a> · <a style="display:inline" href="/actievoorwaarden">Actievoorwaarden Breng een vriend</a>
    </div>
  </div>
</footer>
<a class="whatsapp" href="${wa}" aria-label="Stuur ons een WhatsApp-bericht" rel="noopener">
  <svg viewBox="0 0 32 32" fill="#0c0b09"><path d="M16 3C8.8 3 3 8.7 3 15.8c0 2.5.7 4.9 2 7L3 29l6.4-2c2 1.1 4.3 1.7 6.6 1.7 7.2 0 13-5.7 13-12.8S23.2 3 16 3zm0 23.4c-2.1 0-4.1-.6-5.9-1.7l-.4-.3-3.8 1.2 1.2-3.7-.3-.4c-1.2-1.8-1.9-3.9-1.9-6 0-5.9 4.9-10.7 11-10.7s11 4.8 11 10.7-4.9 10.9-10.9 10.9zm6-8c-.3-.2-1.9-1-2.2-1.1-.3-.1-.5-.2-.7.2-.2.3-.8 1-1 1.2-.2.2-.4.2-.7.1-.3-.2-1.4-.5-2.6-1.6-1-.9-1.6-1.9-1.8-2.2-.2-.3 0-.5.1-.7l.5-.6c.2-.2.2-.4.3-.6.1-.2.1-.4 0-.6l-1-2.4c-.3-.6-.5-.5-.7-.5h-.6c-.2 0-.6.1-.9.4-.3.3-1.2 1.1-1.2 2.8s1.2 3.2 1.4 3.5c.2.2 2.4 3.6 5.8 5 .8.3 1.4.5 1.9.7.8.3 1.5.2 2.1.1.6-.1 1.9-.8 2.2-1.5.3-.7.3-1.4.2-1.5-.1-.2-.4-.3-.7-.4z"/></svg>
</a>
<script src="/js/site.js?v=2" defer></script>
</body>
</html>`);
}

module.exports = { page, logo };

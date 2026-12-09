// Opmaak van de admin: werkt op telefoon en computer.
const { html, raw } = require('../lib/html');
const { can } = require('../lib/admin-auth');
const payments = require('../lib/payments');
const { logo } = require('./layout');

const MENU = [
  ['/admin', 'Dashboard', 'dashboard'],
  ['/admin/pakdag', 'Pakdag', 'pakdag'],
  ['/admin/bestellingen', 'Bestellingen', 'bestellingen'],
  ['/admin/klanten', 'Klanten', 'klanten'],
  ['/admin/abonnementen', 'Abonnementen', 'abonnementen'],
  ['/admin/batches', 'Batches', 'batches'],
  ['/admin/berichten', 'Berichten', 'berichten'],
  ['/admin/leveren', 'Leverkalender', 'instellingen'],
  ['/admin/producten', 'Producten & prijzen', 'instellingen'],
  ['/admin/facturen', 'Facturen', 'facturen'],
  ['/admin/rapportages', 'Rapportages', 'rapportages'],
  ['/admin/lijsten', 'Wachtlijst & berichten', 'lijsten'],
  ['/admin/emails', 'Verstuurde e-mails', 'klanten'],
  ['/admin/instellingen', 'Instellingen', 'instellingen'],
  ['/admin/gebruikers', 'Gebruikers', 'owner'],
  ['/admin/logboek', 'Logboek', 'owner'],
];

function adminPage(req, { title, body, wide = false }) {
  const u = req.admin;
  const items = u ? MENU.filter(([, , s]) => (s === 'owner' ? u.is_owner : can(u, s))) : [];
  const path = req.originalUrl.split('?')[0];
  const flash = req.session.flash; delete req.session.flash;
  return String(html`<!doctype html><html lang="nl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title} · Admin Ginger Gold</title><meta name="robots" content="noindex">
<link rel="icon" href="/img/logo.svg"><link rel="stylesheet" href="/css/site.css?v=3"><link rel="stylesheet" href="/css/admin.css?v=3"></head>
<body class="admin">
${payments.mode !== 'live' ? html`<div class="testbar">Testomgeving · betalingen ${payments.mode === 'uit' ? 'staan UIT (nog geen betaalprovider), bestellen is dicht' : payments.mode === 'demo' ? 'nagebootst (Stripe nog niet gekoppeld)' : 'in Stripe-testmodus'}</div>` : ''}
<div class="a-shell ${u ? '' : 'no-side'}">
  ${u ? html`<aside class="a-side">
    <a class="brand" href="/admin">${logo}<span class="gold">Admin</span></a>
    <nav class="a-nav">${items.map(([href, label]) => html`<a href="${href}" class="${(href === '/admin' ? path === '/admin' : path.startsWith(href)) ? 'on' : ''}">${label}</a>`)}</nav>
    <div class="a-user small muted">${u.name}${u.is_owner ? ' · hoofdbeheerder' : ''}<br><a href="/admin/wachtwoord">Wachtwoord</a> · <form method="post" action="/admin/uitloggen" style="display:inline"><input type="hidden" name="_csrf" value="${req.session.csrf}"><button class="linkbtn">Uitloggen</button></form> · <a href="/" target="_blank">Website</a></div>
  </aside>` : ''}
  <main class="a-main ${wide ? 'wide' : ''} ${u ? '' : 'a-login'}">
    ${u ? '' : html`<a class="a-login-logo" href="/" aria-label="Ginger Gold">${logo}<span class="gold">Ginger Gold</span></a>`}
    ${flash ? html`<div class="alert ${flash.type || 'ok'}">${flash.text}</div>` : ''}
    <h1 class="a-title">${title}</h1>
    ${body}
  </main>
</div>
<script src="/js/admin.js?v=1" defer></script>
</body></html>`);
}

module.exports = { adminPage, MENU };

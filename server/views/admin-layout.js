// Opmaak van de admin: werkt op telefoon en computer.
const { html, raw } = require('../lib/html');
const { can } = require('../lib/admin-auth');
const { logo } = require('./layout');

const MENU = [
  ['/admin', 'Dashboard', 'dashboard'],
  ['/admin/inbox', 'Inbox', 'inbox'],
  ['/admin/pakdag', 'Pakdag', 'pakdag'],
  ['/admin/bestellingen', 'Bestellingen', 'bestellingen'],
  ['/admin/klanten', 'Klanten', 'klanten'],
  ['/admin/abonnementen', 'Abonnementen', 'abonnementen'],
  ['/admin/kortingen', 'Kortingen', 'bestellingen'],
  ['/admin/vrienden', 'Breng een vriend', 'referral'],
  ['/admin/challenge', 'Challenge', 'challenge'],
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

// De aparte FB Bouw-admin (admin.fbbouwenonderhoud.nl) heeft alleen de inbox en een eigen naam en logo.
const FB = {
  naam: 'FB Bouw', titel: 'Admin FB Bouw', app: 'FB Admin', kleur: '#143a52', site: 'https://fbbouwenonderhoud.nl',
  logo: raw('<img src="/img/fbbouw-logo.svg" alt="FB Bouw en Onderhoud" class="fb-logo">'),
};

function adminPage(req, { title, body, wide = false }) {
  const u = req.admin;
  const fb = req.adminMerk === 'fbbouw';
  const merk = fb ? 'fbbouw' : 'gingergold';
  const items = !u ? [] : fb ? [['/admin/inbox', 'Inbox', 'inbox']].filter(() => can(u, 'inbox')) : MENU.filter(([, , s]) => (s === 'owner' ? u.is_owner : can(u, s)));
  const brand = fb ? FB.logo : logo;
  const path = req.originalUrl.split('?')[0];
  const flash = req.session.flash; delete req.session.flash;
  let inboxOpen = 0;
  if (u && can(u, 'inbox')) { try { inboxOpen = require('../lib/inbox').counts(merk).open || 0; } catch (e) { /* inbox nog niet klaar */ } }
  return String(html`<!doctype html><html lang="nl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title} · ${fb ? FB.titel : 'Admin Ginger Gold'}</title><meta name="robots" content="noindex">
<link rel="icon" href="${fb ? '/img/fbbouw-logo.svg' : '/img/logo.svg'}"><link rel="manifest" href="/admin/manifest.webmanifest"><meta name="theme-color" content="${fb ? FB.kleur : '#0f2a20'}">
<link rel="apple-touch-icon" href="${fb ? '/img/fbbouw-app-180.png' : '/img/admin-app-180.png'}"><meta name="apple-mobile-web-app-capable" content="yes"><meta name="mobile-web-app-capable" content="yes"><meta name="apple-mobile-web-app-title" content="${fb ? FB.app : 'GG Admin'}"><meta name="apple-mobile-web-app-status-bar-style" content="black-translucent"><link rel="stylesheet" href="/css/site.css?v=12"><link rel="stylesheet" href="/css/admin.css?v=47"></head>
<body class="admin${fb ? ' admin-fb' : ''}">
<div class="a-shell ${u ? '' : 'no-side'}">
  ${u ? html`<aside class="a-side">
    <a class="brand" href="${fb ? '/admin/inbox' : '/admin'}">${brand}<span class="gold">Admin</span></a>
    <nav class="a-nav">${items.map(([href, label]) => html`<a href="${href}" class="${(href === '/admin' ? path === '/admin' : path.startsWith(href)) ? 'on' : ''}">${label}${href === '/admin/inbox' ? ` (${inboxOpen})` : ''}</a>`)}</nav>
    <div class="a-user small muted">${u.name}${u.is_owner ? ' · hoofdbeheerder' : ''}<br><a href="/admin/wachtwoord">Wachtwoord</a> · <form method="post" action="/admin/uitloggen" style="display:inline"><input type="hidden" name="_csrf" value="${req.session.csrf}"><button class="linkbtn">Uitloggen</button></form> · <a href="${fb ? FB.site : '/'}" target="_blank">Website</a></div>
  </aside>` : ''}
  <main class="a-main ${wide ? 'wide' : ''} ${u ? '' : 'a-login'}">
    ${u ? '' : fb ? html`<a class="a-login-logo" href="${FB.site}" aria-label="FB Bouw en Onderhoud">${brand}<span class="gold">FB Bouw en Onderhoud</span></a>` : html`<a class="a-login-logo" href="/" aria-label="Ginger Gold">${logo}<span class="gold">Ginger Gold</span></a>`}
    ${flash ? html`<div class="alert ${flash.type || 'ok'}">${flash.text}</div>` : ''}
    <h1 class="a-title">${title}</h1>
    ${body}
  </main>
</div>
<script src="/js/admin.js?v=11" defer></script>
</body></html>`);
}

module.exports = { adminPage, MENU };

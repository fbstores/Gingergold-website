// Ginger Gold webshop – Express-app.
const path = require('path');
const express = require('express');
const db = require('./lib/db');
const session = require('./lib/session');
const T = require('./lib/time');
const settings = require('./lib/settings');

const app = express();
app.set('trust proxy', 1);
app.disable('x-powered-by');

// Stripe-webhook heeft de ruwe body nodig, dus vóór de body-parsers.
app.use('/stripe/webhook', express.raw({ type: 'application/json' }), require('./routes/webhook'));
app.use('/whatsapp/webhook', express.raw({ type: () => true, limit: '1mb' }), require('./routes/whatsapp-webhook'));
app.use('/icepay/webhook', express.raw({ type: () => true, limit: '200kb' }), require('./routes/icepay-webhook'));

app.use(express.urlencoded({ extended: false, limit: '200kb' }));
app.use(express.json({ limit: '200kb' }));

app.use((req, res, next) => {
  res.set('X-Content-Type-Options', 'nosniff');
  res.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.set('X-Frame-Options', 'SAMEORIGIN');
  next();
});

app.use(express.static(path.join(__dirname, '..', 'public'), { maxAge: '7d' }));

// Aparte FB Bouw-admin (Frank 12 dec): op admin.fbbouwenonderhoud.nl bestaat alleen de admin (inbox van FB Bouw).
// De webshop van Ginger Gold is daar niet te zien.
const merken = require('./lib/merken');
app.use((req, res, next) => {
  req.adminMerk = merken.vanAdminHost(req.hostname);
  if (req.adminMerk === 'gingergold' || /^\/(admin|fbbouw)(\/|$)/.test(req.path)) return next();
  res.redirect('/admin/inbox');
});

// Proefpagina (gymtest): het formulier post naar "/" met form-name=proeftest (net als bij Netlify).
const proefFile = path.join(__dirname, '..', 'site', 'proef', 'index.html');
app.get(['/proef', '/proef/'], (req, res) => res.sendFile(proefFile));
app.post('/', (req, res, next) => {
  if (req.body['form-name'] !== 'proeftest') return next();
  if (req.body['bot-field']) return res.status(200).send('ok');
  const data = { ...req.body }; delete data['form-name']; delete data['bot-field'];
  db.prepare('INSERT INTO proef_responses (data) VALUES (?)').run(JSON.stringify(data));
  res.status(200).send('ok');
});

// Contactformulier van fbbouwenonderhoud.nl (losse site, zelfde inbox). Vóór de sessie: geen cookie of CSRF nodig.
app.use('/fbbouw', require('./routes/fbbouw'));

app.use(session.middleware);
app.use(require('./lib/testmode').middleware);

// Klant inladen + herkomst (bron/utm) onthouden voor rapportages en marketingbureaus.
app.use((req, res, next) => {
  if (req.session.customerId) req.customer = db.prepare('SELECT * FROM customers WHERE id = ?').get(req.session.customerId) || null;
  if (req.method === 'GET') {
    const q = req.query;
    const source = q.bron || q.utm_source || q.ref || null;
    if (source || q.utm_campaign) {
      const touch = { source: String(source || '').slice(0, 80), utm_source: q.utm_source || null, utm_medium: q.utm_medium || null,
        utm_campaign: q.utm_campaign || null, utm_content: q.utm_content || null, landing: req.path, at: new Date().toISOString() };
      req.session.touches = [...(req.session.touches || []), touch].slice(-10);
      db.prepare('INSERT INTO touches (visitor, source, utm_source, utm_medium, utm_campaign, utm_content, referrer, landing) VALUES (?,?,?,?,?,?,?,?)')
        .run(req.sessionId, touch.source, touch.utm_source, touch.utm_medium, touch.utm_campaign, touch.utm_content, (req.get('referer') || '').slice(0, 200), req.path);
    }
    // Eenvoudige, cookieloze-achtige teller van bekeken pagina's (alleen paden, geen IP).
    if (!req.path.startsWith('/admin') && req.accepts('html')) {
      db.prepare('INSERT INTO pageviews (day, path, visitor) VALUES (?, ?, ?)').run(T.today(), req.path.slice(0, 120), req.sessionId.slice(0, 12));
    }
  }
  next();
});

app.use(session.csrfCheck);
app.use(require('./routes/challenge'));
app.use(require('./routes/shop'));
app.use(require('./routes/account'));
// Admin als app op het beginscherm van de telefoon (manifest + service worker voor meldingen).
app.get('/admin/manifest.webmanifest', (req, res) => {
  const fb = req.adminMerk === 'fbbouw';
  const ic = fb ? '/img/fbbouw-app' : '/img/admin-app';
  res.type('application/manifest+json').send(JSON.stringify({
    name: fb ? 'FB Bouw Admin' : 'Ginger Gold Admin', short_name: fb ? 'FB Admin' : 'GG Admin', start_url: '/admin/inbox', scope: '/admin/', display: 'standalone',
    background_color: fb ? '#143a52' : '#0f2a20', theme_color: fb ? '#143a52' : '#0f2a20',
    icons: [{ src: ic + '-192.png', sizes: '192x192', type: 'image/png' }, { src: ic + '-512.png', sizes: '512x512', type: 'image/png', purpose: 'any maskable' }],
  }));
});
app.get('/admin/sw.js', (req, res) => { res.set('Cache-Control', 'no-cache'); res.type('application/javascript').sendFile(path.join(__dirname, '..', 'public', 'js', 'admin-sw.js')); });
app.use('/admin', require('./routes/admin'));

app.use((req, res) => {
  const { page } = require('./views/layout');
  const { html } = require('./lib/html');
  res.status(404).send(page(req, { title: 'Niet gevonden', body: html`<section class="page-head"><div class="wrap narrow"><h1>Deze pagina bestaat niet</h1><p><a class="btn" href="/">Naar de homepage</a></p></div></section>` }));
});
app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).send('Er ging iets mis. Probeer het opnieuw of stuur ons een WhatsApp.');
});

module.exports = app;

# Ginger Gold – website en webshop

Website en webshop van **Ginger Gold** (gingergold.nl): puur gembersap, 90% gember en 10% citroen.

## Wat staat waar

| Map / bestand | Wat het is |
|---|---|
| `server/` | De webshop (Node.js + SQLite): pagina's, winkelmand, afrekenen, abonnementen, mijn account en de admin. |
| `server/lib/` | Rekenregels: prijzen en staffels, leverdagen en capaciteit, abonnementen, betalingen, e-mail. |
| `server/views/` | De opmaak van de pagina's. |
| `public/` | Stijl (css), lettertypes, logo en productbeelden. |
| `site/proef/` | De feedbackpagina voor de proeftest (QR-code op etiket en bordje). Werkt ook in de nieuwe webshop op `/proef`. |
| `docs/` | Het websiteplan en alle afspraken. `docs/installatie-vps.md` legt de installatie op de VPS uit. |
| `deploy/` | Bestanden voor de server (automatisch starten, https, back-up). |
| `scripts/` | Hoofdbeheerder aanmaken, demo-gegevens, productbeelden maken. |
| `test/` | Automatische tests (`npm test`). |

## Lokaal proberen

```
npm install
DATABASE_FILE=data/demo.sqlite npm run demo-data   # voorbeeldklanten en -bestellingen
DATABASE_FILE=data/demo.sqlite npm start            # open http://localhost:3000 en /admin
```

Demo-admin: `demo@gingergold.nl` / `demo-wachtwoord` (alleen in de demo-database).

## Let op

- Geen geheime sleutels (Stripe, Mailchimp) in deze repository: alleen in `.env` op de server (zie `.env.example`).
- Nergens "biologisch" tot er een Skal-certificaat is. Er is een instelling in de admin om het later aan te zetten.
- Zolang de VPS er nog niet is, publiceert Netlify nog de map `site/` (de huidige proefpagina).

# Ginger Gold – website

Website van **Ginger Gold** (gingergold.nl): puur gembersap, 90% gember en 10% citroen.
Gehost op Netlify, domein bij TransIP.

## Wat staat waar

| Map / bestand | Wat het is |
|---|---|
| `site/` | De website zoals hij live staat. Deze map gaat naar Netlify. |
| `site/proef/` | De feedbackpagina voor de proeftest (QR-code op etiket en bordje). |
| `site/_redirects` | Stuurt gingergold.nl voorlopig door naar /proef. |
| `src/` | Bronbestanden van de proefpagina (`body.html`, `logo.svg`) en `build.py` om `site/proef/index.html` opnieuw te maken. |
| `docs/` | Het websiteplan en alle afspraken (referral, kostprijs, etiketten, checklist). |
| `CLAUDE.md` | Werkafspraken voor Claude bij het bouwen. |
| `netlify.toml` | Vertelt Netlify dat de map `site/` gepubliceerd moet worden. |

## Proefpagina opnieuw bouwen

```
python3 src/build.py site/proef/index.html voorbeeld.html
```

## Let op

- Geen geheime sleutels (Stripe, Mailchimp, database) in deze repository: alleen via omgevingsvariabelen in Netlify.
- Nergens "biologisch" tot er een Skal-certificaat is (zie `CLAUDE.md`).

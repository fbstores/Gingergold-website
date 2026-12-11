# Ginger Gold – website

Dit is de website van **Ginger Gold** (gingergold.nl), een handelsnaam van FB Stores B.V. in Baarn. Eigenaar: Frank van den Bor. Frank is geen programmeur: leg keuzes kort en in gewone taal uit, in het Nederlands, en stel vragen één voor één.

## Lees eerst

Alle afspraken staan in de map `docs/`. Lees vóór je iets bouwt:

1. `docs/websiteplan.md` – het volledige plan: pagina's, bouwvolgorde, bestellen, abonnementen, admin, rapportages, facturen. **Leidend.**
2. `docs/referral-programma.md` – besluiten en technische opzet van "Breng een vriend".
3. `docs/referral-voorwaarden-en-faq.md` – de klantteksten voor het referral programma (precies zo gebruiken).
4. `docs/kostprijs-en-marge.md` – kostprijzen (startwaarden voor de margegrafieken) en capaciteit per leverdag.
5. `docs/checklist-frank.md` – wat Frank zelf nog regelt (accounts, boekhouder, enz.). Niet bouwen, wel weten wat er nog ontbreekt.
6. `docs/etiketten.md` – huisstijl van de etiketten en de eigen berekende voedingswaarden.

## Harde regels (kort, details in het websiteplan)

- **Merknaam altijd los: "Ginger Gold"** (Frank, 11 dec 2026; draait de regel van 9 dec terug), in teksten, logo, mails en admin. Alleen de hashtag blijft #GingerGoldChallenge.
- **Nergens "biologisch" of "bio"** tot er een Skal-certificaat is. Wel bouwen met een instelling om het later aan te zetten.
- **Geen gezondheids- of voedingsclaims**, geen concurrenten bij naam, geen aanbevolen hoeveelheden.
- Huisstijl: donkergroen met glanzend goud, Playfair Display voor koppen, zwart als accent.
- Bouwvolgorde: (1) live met wachtlijst, (2) bestellen en betalen, (3) abonnementen, (4) referral, rapportages, marketingbureaus. Doel: begin januari 2027 losse bestellingen leveren.
- Sla vanaf dag 1 alle gegevens op die de rapportages later nodig hebben.
- Geen geheime sleutels (Stripe, Mailchimp, database) in de code of in Git: alleen via omgevingsvariabelen.

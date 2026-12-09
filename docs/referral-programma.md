# Referral programma Ginger Gold – besluiten en technische opzet

**Versie 4 – 6 december 2026.**

Alle klantteksten (actievoorwaarden, regels voor delen, FAQ, privacytekst) staan in **`referral-voorwaarden-en-faq.md`**. Bouw de pagina's met precies die teksten. Zie ook `websiteplan.md` voor de rest van de website.

## Besluiten

- Elke aangebrachte nieuwe klant levert de aanbrenger **1 beloning** op (een soort spaarpunt), **zodra die nieuwe klant in totaal minimaal €24,95 heeft besteld en betaald** (exclusief verzendkosten, binnen 12 maanden na de eerste bestelling, cumulatief over meerdere bestellingen en abonnementsleveringen). Zo levert een proefpakket van 3 shots (€8,85) niet direct een fles van €24,95 op, maar telt het wel mee.
- De aanbrenger kiest pas bij het **inwisselen** wat hij ermee doet:
  - **1 beloning = 1 gratis fles van 300 ml**, alleen bij een betaalde bestelling (normale verzendkosten);
  - **uitbetalen tegen €5 per beloning**, vanaf minimaal 5 beloningen, alleen 18+, IBAN op eigen naam.
- Geen keuze vooraf, geen tegoed of korting in euro's in de webshop.
- **Geen maximum** aan het aantal aangebrachte klanten (ook bedoeld voor influencers).
- Een beloning is **12 maanden geldig** vanaf de dag dat hij is gekregen.
- Eén laag: geen beloning voor "klanten van klanten".
- Vaste regels: geen gezondheidsclaims, reclame altijd melden (#reclame / #ad), geen spam. Codes kunnen worden geblokkeerd.

Waarom geen maximum nodig is: om 1 beloning te krijgen moet iemand minimaal €24,95 besteden op een nieuw adres met een nieuw betaalmiddel. Nep-bestellingen kosten dus meer dan ze opleveren. **Let op:** geeft Ginger Gold de nieuwe klant later óók korting, dan moeten korting + €5 altijd ruim onder de bestelwaarde blijven.

---

## Technische opzet (voor Claude Code)

Context: de Ginger Gold-website wordt zelf gebouwd (geen Shopify), met klantaccounts en Stripe voor betalingen en abonnementen.

### Instellingen (config of settings-tabel)

`referral_spend_threshold_cents = 2495`, `referral_qualify_window_months = 12`, `reward_payout_cents = 500`, `payout_min_rewards = 5`, `reward_validity_months = 12`, `payout_min_age = 18`, `ip_retention_months = 6`, `manual_link_window_days = 14`, `flag_burst_threshold = 20` (referrals per 24 uur).

### Datamodel

- **customers**: bestaand. Uitbreiden met `referral_code` (uniek, kort en leesbaar, bijv. `FRANK-7K2`), `referral_blocked` (bool), `reward_debt` (int, aantal nog te verrekenen beloningen), `auto_add_free_bottles` (bool, voor abonnementen).
- **address_keys**: elke unieke adres-sleutel die ooit in een betaalde bestelling is voorgekomen (`address_key`, `first_customer_id`, `first_order_id`, `created_at`).
- **payment_fingerprints**: elke Stripe-fingerprint die ooit is gebruikt (`fingerprint`, `customer_id`, `first_seen_at`).
- **referrals**: `id`, `referrer_customer_id`, `referred_customer_id`, `first_order_id`, `source` (`code` / `link` / `manual`), `status` (`pending` / `qualifying` / `approved` / `rejected` / `flagged` / `revoked` / `expired`), `referred_spend_cents` (som van betaalde, niet-terugbetaalde orderbedragen excl. verzendkosten), `qualify_deadline` (= eerste bestelling + 12 maanden), `reject_reason`, `created_at`, `decided_at`.
- **rewards**: één rij per beloning. `id`, `customer_id`, `referral_id`, `status` (`available` / `reserved_payout` / `redeemed_bottle` / `paid_out` / `expired` / `revoked`), `redeemed_order_id`, `payout_id`, `earned_at`, `expires_at` (= earned_at + 12 maanden).
- **payouts**: `id`, `customer_id`, `reward_count`, `amount_cents` (= reward_count × 500), `full_name`, `date_of_birth`, `address`, `iban`, `kvk_number` (optioneel), `status` (`requested` / `approved` / `paid` / `rejected`), `requested_at`, `paid_at`, `reject_reason`.
- **order_ip_log**: `order_id`, `ip_address`, `created_at`. Automatisch verwijderen na 6 maanden (dagelijkse cronjob).

### Adres normaliseren

Sleutel = postcode + huisnummer + toevoeging, genormaliseerd:
- postcode: hoofdletters, spaties eruit (`1234 ab` → `1234AB`)
- huisnummer: alleen het getal
- toevoeging: kleine letters, spaties en streepjes eruit (`- A` → `a`, leeg als er geen is)
- `address_key = "1234AB|12|a"`

Straatnaam en plaats **niet** gebruiken voor de check. Bij voorkeur postcode + huisnummer laten aanvullen via een postcode-API.

### Betaal-fingerprint (Stripe)

- Kaart: `payment_method.card.fingerprint`
- SEPA-incasso (abonnementen): `payment_method.sepa_debit.fingerprint`
- iDEAL: geen directe fingerprint. Als iDEAL is opgezet voor herhaalde betalingen, de fingerprint van de daaruit gegenereerde SEPA-debit gebruiken. Anders `iban_last4` + `verified_name` als zwakker signaal.
- Controleer de exacte velden in de actuele Stripe-documentatie.

### Flow

1. **Code invoeren:** bij het afrekenen kan een referral code worden ingevuld, of die wordt automatisch gezet via de link (`?ref=CODE`, 30 dagen in cookie of sessie). Geblokkeerde codes worden niet geaccepteerd. Sla een `referral` op met status `pending`.
2. **Na betaling van de eerste bestelling** (Stripe-webhook `checkout.session.completed` / `payment_intent.succeeded`, bij abonnementen de eerste betaalde `invoice.paid`): voer de checks uit (zie hieronder).
   - Harde afwijzing: `rejected` met reden. Twijfel: `flagged` (na handmatige goedkeuring verder als `qualifying`).
   - Geslaagd: status `qualifying`, `qualify_deadline` zetten, `referred_spend_cents` = orderbedrag excl. verzendkosten. Ga direct door naar stap 3.
3. **Drempel bijhouden:** bij elke betaalde bestelling of abonnementslevering van de referred customer zolang de referral `qualifying` is en vóór `qualify_deadline`: `referred_spend_cents` ophogen. Zodra ≥ 2495:
   - referral `approved`;
   - heeft de referrer `reward_debt > 0`, verlaag die dan met 1 in plaats van een reward aan te maken; anders een reward `available` aanmaken;
   - e-mail aan de aanbrenger: "Er heeft iemand via jou besteld! Je hebt nu X beloningen."
   - Bij `qualifying` mag de aanbrenger in zijn account zien hoeveel de nieuwe klant al besteld heeft (alleen het bedrag t.o.v. de drempel, geen bestelinhoud), bijv. "Anna: €8,85 van €24,95".
4. **Verlopen drempel:** dagelijkse cronjob. `qualifying` referrals met `qualify_deadline` in het verleden worden `expired`.
5. **Flessen inwisselen bij afrekenen:** heeft de klant `available` rewards, toon dan "Je hebt X gratis flessen. Hoeveel wil je er nu meenemen?" (standaard: allemaal). Alleen als er minimaal één betaald product in de bestelling zit. Per reward één fles 300 ml voor €0 (regel "Gratis fles – bedankt voor het aanbrengen!"). Normale verzendkosten. Gebruik de oudste rewards eerst (FIFO op `expires_at`). Rewards worden `redeemed_bottle`, pas na geslaagde betaling (tot dan gereserveerd in de checkout-sessie).
6. **Abonnementen:** staat `auto_add_free_bottles` aan, voeg dan bij de volgende levering automatisch alle `available` rewards als gratis flessen toe.
7. **Uitbetaling aanvragen:** knop alleen zichtbaar bij ≥ 5 `available` rewards. Formulier: aantal (minimaal 5, maximaal het aantal beschikbare), volledige naam, geboortedatum (18+ controleren), adres, IBAN (valideren met checksum), vinkje "Deze rekening staat op mijn naam", optioneel KvK-nummer. De gekozen rewards (oudste eerst) worden `reserved_payout`, payout `requested`.
8. **Uitbetaling afhandelen (admin):** goedkeuren → `approved`, na handmatige overboeking → `paid` en rewards → `paid_out`. Afwijzen → rewards terug naar `available` (of `expired` als ze intussen verlopen zijn).
9. **Terugbetaling of annulering** (`charge.refunded`) van een bestelling van de referred customer: het bedrag aftrekken van `referred_spend_cents`.
   - Referral `qualifying`: alleen het bedrag aanpassen. Wordt de eerste bestelling volledig terugbetaald en is er verder niets besteld, dan referral `revoked`.
   - Referral `approved` en het bedrag zakt onder 2495: referral `revoked`. Is de bijbehorende reward nog `available`, dan wordt die `revoked`. Is hij al `redeemed_bottle`, `reserved_payout` of `paid_out`, dan `reward_debt + 1` bij de referrer (wordt verrekend met de volgende beloning, zie stap 3).
10. **Na elke betaalde bestelling:** `address_key` en fingerprint toevoegen aan `address_keys` / `payment_fingerprints`.
11. **Vervallen rewards:** dagelijkse cronjob. `available` rewards met `expires_at` in het verleden worden `expired`. Stuur 30 dagen van tevoren een herinneringsmail: "Je hebt X beloningen die binnenkort vervallen."
12. **Handmatig koppelen (admin):** als een klant meldt dat zijn vriend de code vergat, kan admin binnen 14 dagen na de eerste bestelling een referral met `source = manual` aanmaken. Daarna dezelfde checks als stap 2, en het al bestede bedrag meetellen.

### Checks (bij de eerste bestelling, in deze volgorde)

**Harde afwijzing (`rejected`):**
- de referrer is geblokkeerd
- de referred customer is dezelfde als de referrer
- de `address_key` van de bestelling komt al voor in `address_keys` (inclusief het adres van de referrer zelf)
- de fingerprint komt al voor in `payment_fingerprints` (bij de referrer of een andere klant)

**Twijfel (`flagged`, handmatig beoordelen):**
- het IP-adres van de bestelling is gelijk aan een IP-adres van de referrer in de afgelopen 30 dagen
- het account van de nieuwe klant is binnen 10 minuten na een login van de referrer aangemaakt vanaf hetzelfde IP-adres
- de referrer heeft binnen 24 uur meer dan 20 referrals gekregen (geen blokkade, alleen controleren: kan een influencer zijn die viraal gaat)
- IP-adres **nooit** gebruiken om een betaling te weigeren, alleen als signaal

Er is **geen maximum**.

### Klantaccount – pagina "Breng een vriend"

- Korte uitleg (deel 1 uit `referral-voorwaarden-en-faq.md`).
- Persoonlijke code en deellink, met kopieerknop en knop "Deel via WhatsApp" (opent WhatsApp met een voorgeschreven tekst, de klant verstuurt het zelf). **Geen** functie waarmee de website zelf e-mails naar vrienden stuurt.
- Teller: aantal aangebrachte klanten en aantal beschikbare beloningen, groot in beeld.
- Lijst "Onderweg": aangebrachte klanten die de €24,95 nog niet hebben bereikt, met voortgang (bijv. een balkje "€8,85 van €24,95") en tot wanneer het nog kan. Toon alleen de voornaam.
- Lijst met beloningen en hun vervaldatum.
- Knop "Laat uitbetalen" (vanaf 5 beloningen). Daaronder in klein: "Een fles is €24,95 waard, uitbetalen €5 per beloning."
- Schakelaar "Gratis flessen meesturen met mijn volgende levering" (alleen bij een actief abonnement).
- Geschiedenis van uitbetalingen en hun status.
- Korte samenvatting van de regels voor delen, met links naar de volledige voorwaarden en de FAQ.

### Publieke pagina's

- `/breng-een-vriend`: uitleg, regels voor delen, FAQ (met uitklapbare vragen).
- `/actievoorwaarden-breng-een-vriend`: volledige actievoorwaarden.
- Privacyverklaring aanvullen met de tekst uit deel 5.

### Beheer (admin)

- Lijst met `flagged` referrals, met knoppen goedkeuren / afwijzen.
- Handmatig een referral koppelen (stap 12).
- Lijst met uitbetalingsaanvragen (stap 8).
- Export (CSV) van uitbetalingen per kalenderjaar per persoon (naam, geboortedatum, adres, KvK-nummer, totaalbedrag) voor de boekhouder / melding uitbetaalde bedragen aan derden.
- Overzicht per referrer: aantal referrals (per status, incl. `qualifying`), aantal afgewezen, reden, beschikbare beloningen, totaal uitbetaald. Top-aanbrengers bovenaan.
- Knop om een referrer te blokkeren.
- Instellingen (zie boven).

### Tests

- zelfde adres met andere schrijfwijze (`1234ab 12-A` vs `1234 AB 12 a`) → herkend als hetzelfde adres
- zelfde kaart, ander account → afgewezen
- nieuwe klant bestelt 1 fles (€24,95) → direct `approved`, 1 reward `available`
- nieuwe klant bestelt 3 shots (€8,85) → `qualifying`, geen reward. Daarna 7 shots (€20,65) → totaal €29,50 → `approved`, reward `available`
- verzendkosten tellen niet mee voor de drempel
- abonnement met 1 fles (€22,45 per levering) → na de 2e levering `approved`
- `qualifying` langer dan 12 maanden → `expired`, geen reward
- 3 beloningen, bestelling met 1 betaalde fles → 3 gratis flessen toegevoegd, rewards `redeemed_bottle`
- alleen gratis flessen zonder betaald product → niet toegestaan
- betaling mislukt bij checkout met gratis flessen → rewards blijven `available`
- uitbetaling bij 4 beloningen → knop niet zichtbaar. Bij 5 met geboortedatum < 18 jaar → geweigerd. Ongeldig IBAN → geweigerd. 7 beschikbaar, 5 uitbetalen → 2 blijven `available`
- uitbetaling afgewezen → rewards terug naar `available`
- terugbetaling waardoor het totaal onder €24,95 zakt, vóór gebruik → reward `revoked`. Na gebruik → `reward_debt` +1, volgende goedgekeurde referral levert geen nieuwe reward op en zet `reward_debt` terug op 0
- abonnement met `auto_add_free_bottles` → gratis flessen in volgende levering
- 30 referrals op één dag → niet geblokkeerd, wel geflagd
- geblokkeerde code bij het afrekenen → niet geaccepteerd
- reward ouder dan 12 maanden → `expired`. Herinneringsmail 30 dagen van tevoren
- IP-log-records ouder dan 6 maanden → verwijderd

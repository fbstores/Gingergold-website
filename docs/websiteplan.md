# Websiteplan Ginger Gold

*Besproken met Frank op 6 december 2026. Voor Claude Code: lees ook `referral-programma.md`, `referral-voorwaarden-en-faq.md`, `kostprijs-en-marge.md` en `checklist-frank.md`.*

## Werkwijze

- De website wordt zelf gebouwd met Claude Code (geen Shopify, niet via de vaste programmeur).
- De code komt op GitHub, zodat Frank via claude.ai/code zowel op zijn laptop als op zijn telefoon verder kan werken.
- Domein: **gingergold.nl** (heeft Frank al).
- Betalingen en abonnementen via Stripe (account op naam van FB Stores B.V., op het bankafschrift van klanten "GINGER GOLD").
- Alle e-mails via **Mailchimp** (Frank werkt daar al mee).
- **Bedrijfsgegevens:** Ginger Gold is een handelsnaam van **FB Stores B.V.** Onderaan elke pagina, in de algemene voorwaarden en op elke factuur: "Ginger Gold is een handelsnaam van FB Stores B.V., gevestigd in Baarn · KvK [nummer] · btw [nummer]" plus adres. Verder overal gewoon "Ginger Gold".

## Bouwvolgorde

1. **Live met wachtlijst:** home, ons verhaal, wat zit erin, contact, wachtlijst. Herkomst-tracking (bronnen en marketingbureaus) vanaf dag 1.
2. **Bestellen en betalen:** flessen en shots, staffelprijzen, Stripe, leverdag woensdag met capaciteitsgrens, pakdag-overzicht met batches, facturen, e-mails, admin basis met gebruikers en rechten.
3. **Abonnementen** met alle zelfbediening.
4. **Referral programma**, rapportages, marketingbureau-pagina's en -portaal, en de rest van de admin.

Doel: begin januari losse bestellingen kunnen leveren; abonnementen en referral komen daarna stap voor stap. Sla vanaf dag 1 alle gegevens op die de rapportages nodig hebben (ook al worden de grafieken pas in stap 4 gebouwd).

## Lancering en leverdagen

- **Zo snel mogelijk live**, maar nog niet meteen leveren.
- **Eerste leverperiode:** vanaf begin januari (Frank is eind dit jaar terug van vakantie) tot eind januari. Daarna gaat Frank weer op vakantie en stopt de levering tijdelijk.
- **Eén pers- en leverdag per week: woensdag.** Op woensdag wordt geperst en verstuurd.
- Op de site eerlijk benoemen dat Ginger Gold net begonnen is, bijv.: "We zijn net begonnen. Daarom persen en versturen we voorlopig één keer per week, op woensdag. Zo is alles altijd vers."
- **Leverstatus instelbaar in de admin** (zonder code aan te passen):
  - **Open:** bestellen voor de eerstvolgende woensdag. Besteltermijn: tot maandag 12:00 (48 uur, in lijn met de wijzigingstermijn bij abonnementen; precieze tijd in te stellen).
  - **Pauze / vakantie:** banner "We leveren weer vanaf [datum]". Bestellingen kunnen wel geplaatst worden voor de eerste leverdag na de pauze. Abonnementen schuiven automatisch op en klanten krijgen daar een mail over.
  - **Nog niet gestart (pre-launch):** site is live, bestellen kan voor de eerste leverdag, of klanten kunnen zich op een **wachtlijst** zetten ("Laat me weten wanneer jullie leveren") met hun e-mailadres en expliciete toestemming.
- Leverdagen en uitzonderingen (vakanties, feestdagen) beheren via een kalender in de admin. Later meer leverdagen per week (tot dagelijks) toevoegen moet eenvoudig zijn.
- Abonnementsfrequenties rekenen in weken vanaf de leverdag.

**Maximale capaciteit per leverdag**
- Tot de Angel 140K er is (over 4–6 maanden) perst Frank met een **kleine Angel: ± 5 kg gember per uur ≈ 14 flessen van 300 ml per uur**. De productie is in het begin dus beperkt.
- In de admin per leverdag een **maximum** instellen, in liters sap of in flessen- en shot-equivalenten (1 fles = 300 ml, 1 shot = 30 ml). Abonnementsleveringen en gratis flessen tellen mee.
- Is een leverdag vol, dan: "Deze woensdag is uitverkocht. Bestel nu voor woensdag [volgende datum]." Bestellen voor de volgende leverdag blijft mogelijk.
- Optioneel op de bestelpagina tonen hoeveel er nog beschikbaar is ("Nog 12 flessen voor deze woensdag"), aan/uit te zetten.
- Nieuwe abonnementen alleen toelaten als er structureel ruimte is; anders een wachtlijst voor abonnementen.
- Zodra de Angel 140K er is (± 120–200 kg gember per uur ≈ 330–550 flessen per uur), verhoogt Frank het maximum in de admin.

## Pagina's

1. Home
2. Bestellen (flessen en shots)
3. Abonnement, met uitleg hoe flexibel het is
4. Ons verhaal
5. Wat zit erin
6. Breng een vriend
7. Veelgestelde vragen
8. Contact
9. Algemene voorwaarden, privacyverklaring en actievoorwaarden "Breng een vriend"

## Vormgeving

- Zelfde stijl als het etiket: **grotendeels donkergroen met glanzend gouden letters**, elegante serif (Playfair-achtig) voor koppen.
- **Hier en daar zwart als accent** (bijvoorbeeld de footer of een sectie met de shots, in lijn met de zwarte shot-etiketten met goud).
- Logo: de bestaande gouden gemberhand met spruit en citroenschijf, "Ginger Gold" in glanzend goud.
- E-mails in dezelfde stijl (groen/goud, logo).
- Productfoto's: eerst mockups (foto van de echte fles met het etiket er digitaal op), later echte foto's.

## Contact

- **WhatsApp Business** (apart zakelijk nummer via eSIM) en **e-mail**. **Geen telefoonnummer**, niet bellen.
- WhatsApp-knop rechtsonder op elke pagina.
- Contactpagina met contactformulier, e-mailadres en WhatsApp-link.
- Links naar Instagram en TikTok in de footer.
- Frank beantwoordt in het begin zelf alle vragen, later iemand anders.

## E-mail (Mailchimp)

Alle e-mails gaan via **Mailchimp**. Twee soorten, die verschillend behandeld moeten worden:

**1. Servicemails (transactioneel)** – automatisch vanuit de website, altijd versturen, geen toestemming nodig:
- orderbevestiging met factuur, verzendbevestiging met track-and-trace, herinneringsmail 3 dagen voor een abonnementslevering, wijzigingen in een bestelling of abonnement, mislukte betaling, pauze-/vakantiemelding, referral-mails (beloning ontvangen, beloning verloopt binnenkort), uitbetalingsbevestiging, wachtwoord vergeten, account aangemaakt, review-uitnodiging, terugroepbericht bij een batch.
- Via **Mailchimp Transactional** (voorheen Mandrill) of, als dat niet past, via een andere transactionele dienst; Claude Code controleert wat Mailchimp hiervoor nodig heeft (Mailchimp Transactional is een betaalde add-on) en adviseert Frank.
- Templates in de huisstijl, teksten bewerkbaar in de admin.

**2. Nieuwsbrief / marketing** – alleen naar mensen die daar **zelf toestemming** voor gaven:
- Wachtlijst, en een vinkje "Ja, ik wil nieuws van Ginger Gold" bij bestellen en account aanmaken (niet vooraf aangevinkt).
- Website synchroniseert deze contacten automatisch met een **Mailchimp-audience** (met tags zoals: wachtlijst, klant, abonnee, aanbrenger, marketingbureau). Afmelden in Mailchimp wordt teruggezet in de website.
- Frank stuurt nieuwsbrieven zelf vanuit Mailchimp (ongeveer maandelijks, geen kortingsacties, past bij het merk).

## Betaalmethodes

- **Update 11 dec 2026:** Stripe kan niet (zie projectgeschiedenis). Betaalprovider is nu **ICEPAY** (checkout.icepay.com, REST API). De klant kiest op de ICEPAY-betaalpagina; welke methodes daar staan, stel je in het ICEPAY Portal in (iDEAL in elk geval). Sleutels via `.env` of Admin › Instellingen › Betalen. Abonnementen pas als ICEPAY automatisch afschrijven (SEPA-incasso via de API) heeft aangezet; tot die tijd alleen losse bestellingen.
- (Oorspronkelijk plan:) iDEAL, creditcard, Apple Pay, Google Pay en **PayPal**, allemaal via Stripe.
- **Geen achteraf betalen.**
- Abonnementen: iDEAL eerste betaling, daarna automatische SEPA-incasso; creditcard doorlopend. Controleren of PayPal via Stripe ook voor terugkerende betalingen werkt; zo niet, PayPal alleen voor losse bestellingen.

## Reviews

- **Trustpilot** (één platform, niet daarnaast Kiyoh). Gratis starten.
- Reviews tonen op de site (sterren bij producten, een paar reviews op de homepage).
- Vermelden hoe reviews gecontroleerd worden, bijv. "Alleen klanten die echt besteld hebben, kunnen een review schrijven" (verplicht in de EU bij het tonen van reviews).
- Geen reviews met gezondheidsclaims uitlichten op de homepage of in reclame. Kies reviews over smaak en sterkte.
- Na levering automatisch een uitnodiging voor een review sturen.

## Belangrijk: nog geen bio-certificaat

- Ginger Gold heeft nog **geen Skal-certificaat**. Tot dat er is: **nergens** "biologisch", "bio" of "biologische ingrediënten" op de website, in reclame of op het etiket. Ook niet met een uitleg dat het certificaat nog komt, en ook niet in het persoonlijke verhaal van Frank (bijv. "biologische gember uit Peru").
- Het "Biologisch"-label en het "100% Bio"-zegel moeten van het etiket tot de certificering rond is. Het ontwerp bewaren.
- Wel gebruiken: "Puur. Alleen gember en citroen. Verder niets." en "De sterkste gembersap van Nederland".
- Bouw de site zo dat "biologisch"-teksten en het keurmerk later met één instelling aan te zetten zijn. Na certificering: aankondigen met iets als "Vanaf nu officieel biologisch".

## Algemene schrijfregels voor de hele site

- **Geen gezondheidsclaims**: niet "gezond", "goed voor je weerstand", "gezondheidsvoordelen", "je voelt je energieker", "vol goede stoffen" en dergelijke. Ook niet als persoonlijke ervaring van Frank of van klanten (reviews en testimonials tellen ook als reclame). Geldt ook voor e-mails, nieuwsbrieven, social media en campagnes van marketingbureaus.
- **Geen voedingsclaims** (zoals "bron van vitamine C") zonder laboratoriumtest die aantoont dat het product aan de wettelijke grens voldoet.
- Wel: smaak, geur, sterkte, kleur, puurheid, de eerste-slok-reactie, en neutraal wat er in de ingrediënten zit als het over smaak gaat (zoals de etherische oliën in de citroenschil).
- **Geen concurrenten bij naam noemen.**
- **Geen hoeveelheden aanraden** (Frank drinkt zelf veel, maar dat zetten we niet op de site).
- Toon: persoonlijk, eerlijk, met humor over hoe sterk het is. "Niet voor iedereen" is een kracht, geen zwakte.

## Homepage

- Bovenaan een **filmpje van mensen die schrikken van de eerste slok**.
- Eén krachtige zin, zoals **"De sterkste gembersap van Nederland"**.
- De fles goed in beeld, met een knop **"Bestel nu"**.
- Eerstvolgende leverdag duidelijk zichtbaar ("Volgende levering: woensdag [datum]. Bestel voor maandag 12:00."), of "uitverkocht – bestel voor [volgende datum]" als de capaciteit vol is.
- **Nog geen productieproces tonen** (geen pers, ozon of koeling). Dat komt later, als het nieuwe bedrijfspand en de Angel 140K er staan.

## Pagina: Ons verhaal

Over Frank en waarom Ginger Gold bestaat. Concept (Frank mag aanpassen):

> **Ons verhaal**
>
> Ik ben Frank, en ik hou van pittig. Echt pittig.
>
> Jaren geleden begon ik zelf gember te raspen. Later kocht ik gembersap van verschillende merken. Maar elke keer dacht ik hetzelfde: lekker, maar waar is de kracht? En dat voor zo'n klein flesje, voor zoveel geld.
>
> Dus kocht ik een tweedehands slow juicer en ging ik zelf persen, met Peruaanse gember. Het verschil was enorm. Veel sterker. Veel lekkerder. En die kleur: geen lichtgeel, maar diep goud. Zo kwam de naam Ginger Gold.
>
> Later ontdekte ik nog één geheim: de hele citroen meepersen, schil en al. In die schil zitten de etherische oliën die een citroen zijn heerlijke geur geven. Ze maken het sap voller en frisser, met een lichte bittere toets die perfect past bij het vuur van de gember. Sindsdien vind ik het nóg lekkerder.
>
> Inmiddels kan ik niet meer zonder. Mijn juicer gaat mee op wintersport, en op vakantie neem ik flessen mee. Vrienden die het proefden, schrokken eerst, en vroegen daarna om meer. Toen wist ik: dit moet ik delen.
>
> Ginger Gold is niet voor iedereen. Het is voor mensen die van écht pittig houden.
>
> Ben jij dat?
>
> — Frank

- **Na Skal-certificering:** "met Peruaanse gember" wordt "met biologische gember uit Peru" (Frank wil dit graag vermelden zodra het mag).
- Met een foto van Frank (bijvoorbeeld met de juicer of een fles).
- Later aanvullen met het productieproces.

## Pagina: Wat zit erin

- **Twee ingrediënten:** Peruaanse gember (90%) en hele citroenen met schil (10%). Verder niets.
- **Waarom de schil erbij zit:** de etherische oliën in de schil geven geur en een volle, frisse smaak met een lichte bittere toets.
- **Wat er níet in zit:** geen suiker, geen water, geen conserveringsmiddelen, geen andere toevoegingen. Niet gepasteuriseerd, niet verhit.
- **Voedingswaarden:** pas tonen na berekening of labtest. Niet overnemen van concurrenten: die liggen ver uit elkaar (44 kcal vs. 18,5 kcal per 100 ml bij dezelfde 90/10-verhouding) en Ginger Gold is anders geperst (hele citroen met schil, geconcentreerder).
- **Praktisch:** goed schudden voor gebruik, gekoeld bewaren, houdbaar tot 31 dagen na productie, bevat vruchtvlees.
- Na certificering: "biologisch" toevoegen.

## Pagina: Veelgestelde vragen

Frank krijgt nog geen vaste vragen; Claude stelt de algemene FAQ op met gangbare vragen, naast de referral-FAQ uit `referral-voorwaarden-en-faq.md`. Onderwerpen:
- Bewaren en houdbaarheid (gekoeld, tot 31 dagen na productie, na openen).
- Hoe drink je het (puur als shot, of gemengd met water, thee of in een smoothie). Geen hoeveelheden aanraden.
- Waarom er bezinksel in zit en waarom je moet schudden.
- Waarom het zo sterk is.
- Leverdag (woensdag), besteltermijn, waarom een leverdag soms uitverkocht is, verzendkosten, Trunkrs en PostNL, wat als je niet thuis bent.
- Abonnement: aanpassen, overslaan, pauzeren, opzeggen.
- Betaalmethodes.
- Retourneren: vers product, daarom geen herroepingsrecht na levering; wel een oplossing bij een beschadigde of verkeerde levering (foto via WhatsApp of e-mail). Laten controleren in de algemene voorwaarden.
- Is het biologisch? (Eerlijk antwoord: "We gebruiken alleen gember en citroen. Onze bio-certificering is nog niet rond", controleren of dit antwoord mag; anders weglaten tot certificering.)

## Assortiment en prijzen

Bij de start: flessen van 300 ml en shots van 30 ml. Klanten kiezen zelf het aantal. Staffelkorting geldt per bestelling, en bij abonnementen per levering. Prijzen zijn inclusief btw. Kostprijs en marges: zie `kostprijs-en-marge.md`.

**Flessen 300 ml**

| Aantal | Korting | Losse bestelling | Met abonnement (+10%) |
|---|---|---|---|
| 1–2 | – | €24,95 | €22,45 (10%) |
| 3–5 | 10% | €22,45 | €19,95 (20%) |
| 6–11 | 15% | €21,20 | €18,70 (25%) |
| 12+ | 20% | €19,95 | €17,45 (30%) |

**Shots 30 ml (minimaal 3, daarna elk aantal)**

| Aantal | Korting | Losse bestelling | Met abonnement (+10%) |
|---|---|---|---|
| 3–11 | – | €2,95 | €2,65 (10%) |
| 12–29 | 10% | €2,65 | €2,35 (20%) |
| 30+ | 15% | €2,50 | €2,20 (25%) |

- Abonnementskorting is 10% bovenop de staffelkorting, opgeteld (maximaal 30%). Frank 9 dec: geldt meteen vanaf de eerste levering.
- Bij grote aantallen tonen: "Houdbaar tot 31 dagen na productie. Drink je minder? Kies een abonnement, dan krijg je steeds vers."
- Geen andere kortingen, acties of kortingscodes. Alleen staffel- en abonnementskorting, plus de beloningen hieronder.

## Beloningen (geen andere lokkertjes)

- **Iemand aanbrengen:** zie het referral programma. 1 beloning (gratis fles, of €5 vanaf 5 beloningen) zodra de nieuwe klant in totaal minimaal €24,95 heeft besteld (excl. verzendkosten, mag verdeeld over meerdere bestellingen, binnen 12 maanden).
- **Account aanmaken:** een gratis shot bij de volgende bestelling. Eén per adres (zelfde adrescontrole als het referral programma).

## Bestellen

- **Gastbestelling mogelijk**, zo laagdrempelig mogelijk.
- **Na de bestelling** op de bedankpagina: "Maak met één klik je account aan en krijg een gratis shot bij je volgende bestelling." Gegevens zijn al bekend, alleen een wachtwoord kiezen. Daaronder het referral programma uitleggen.
- Voor een abonnement is een account verplicht.
- Bij het afrekenen altijd tonen voor welke leverdag de bestelling is.
- Optioneel bedrijfsnaam en btw-nummer invullen (voor zakelijke klanten, bijv. sportscholen en kantoren).
- Vinkje voor de nieuwsbrief (niet vooraf aangevinkt).
- Optionele vraag na de bestelling: "Hoe heb je ons gevonden?" (Instagram, TikTok, vriend, sportschool, winkel, Google, anders) – voor de rapportages.

## Verzending

**Fase 1 – Frank verstuurt zelf (zolang er één leverdag per week is)**
- Frank perst, pakt in en verstuurt zelf op woensdag.
- **Trunkrs** voor flessen en grotere bestellingen, **PostNL** (brievenbuspakje) voor kleine shotbestellingen.
- **De klant betaalt de verzendkosten.** Verzendverpakking (doosje, tempex, ijspack) kost Ginger Gold ± €1 per pakket.
- In de admin een **pakdag-overzicht** voor elke woensdag:
  - productielijst: hoeveel flessen en shots er geperst moeten worden (losse bestellingen + abonnementen + gratis flessen/shots uit beloningen samen), plus benodigde kilo's gember en citroen;
  - batch van die dag aanmaken (zie Batches);
  - paklijst per bestelling (inclusief gratis flessen en shots en het batchnummer), printbaar;
  - verzendlabels in één keer aanmaken en printen (via de API's van Trunkrs en PostNL, of via een verzendtool die beide ondersteunt; Claude Code zoekt uit wat het eenvoudigst is);
  - track-and-trace automatisch naar de klant mailen.

**Fase 2 – Fulfillment center (later)**
- Overstappen naar een fulfillment center, met **dagelijkse levering**.
- Bestellingen automatisch doorsturen naar het fulfillment center via hun systeem/API.
- De site zo bouwen dat de overstap alleen een andere koppeling is en dat extra leverdagen in de leverkalender aan te zetten zijn.

## Abonnement – alles zelf te regelen

Uitgangspunt: mensen nergens aan vastzetten. Geen mailtjes of telefoontjes nodig, de klant regelt alles zelf. Dit mag ook als verkoopargument op de site.

**Samenstellen**
- Elke mix van flessen en shots, in elk aantal (shots minimaal 3).
- Frequentie: elke week, of elke 2, 3 of 4 weken (Frank 9 dec: 6 en 8 weken weg, sap is max 4 weken houdbaar).
- Bezorgdag: voorlopig altijd woensdag; later kiezen uit meerdere dagen.

**Volgende levering**
- Overslaan met één klik.
- Verschuiven naar een andere leverdag via een kalender (alleen leverdagen met ruimte).
- Eenmalig iets extra toevoegen.
- Afleveradres per levering wijzigen.

**Vakantiestand**
- Pauze van datum tot datum, daarna gaat het abonnement vanzelf door.
- Of pauzeren zonder einddatum.

**Opzeggen**
- Eén knop, direct, kosteloos, zonder minimumtermijn.
- Optioneel één vraag waarom (vaste keuzes + vrij veld, voor de rapportages).

**Herinneringsmail**
- 3 dagen voor elke levering: "Je levering komt [dag]", met knoppen overslaan / verschuiven / aanpassen.

**Wijzigingstermijn**
- Wijzigen kan tot 48 uur voor de levering (vers geperst, productie moet gepland worden). Overal tonen: "Wijzigen kan tot [dag] [tijd]."

**Verder**
- Betaalmethode wijzigen.
- Schakelaar "Gratis flessen meesturen met mijn volgende levering" (referral).
- Overzicht van leveringen en facturen downloaden.
- Mislukte betaling: automatisch opnieuw proberen en de klant een mail sturen om de betaalmethode bij te werken.

## Admin (beheer) – alles inzien en alles aanpassen

Frank wil in de admin **alles kunnen inzien en alles kunnen aanpassen**, zonder in Stripe of de database te hoeven kijken. Alle wijzigingen worden gelogd (wie, wat, wanneer). Admin werkt ook goed op de telefoon.

**Gebruikers en rechten** (meteen bouwen)
- Frank is **hoofdbeheerder** en kan alles.
- Frank kan **medewerkers** toevoegen (naam, e-mail) en per medewerker **aanvinken welke onderdelen** ze mogen zien en/of aanpassen, bijv.:
  - Dashboard – zien
  - Pakdag-overzicht, paklijsten en verzendlabels – zien / aanpassen
  - Bestellingen – zien / aanpassen / terugbetalen (apart vinkje)
  - Klanten – zien / aanpassen (met optie om contactgegevens te verbergen)
  - Abonnementen – zien / aanpassen
  - Batches en terugroepen – zien / aanpassen
  - Berichten naar klanten sturen
  - Omzet en rapportages – zien
  - Facturen en kwartaal-export – zien / downloaden
  - Referral en uitbetalingen – zien / goedkeuren
  - Marketingbureaus – zien / beheren
  - Instellingen (prijzen, leverkalender, capaciteit, koppelingen) – aanpassen
  - Gebruikersbeheer – alleen Frank
- Kant-en-klare rollen om snel te kiezen (bijv. "Inpakker": alleen pakdag + bestellingen zien; "Klantenservice": klanten, bestellingen, abonnementen, berichten), daarna per vinkje aan te passen.
- Iedere gebruiker logt in met eigen account, bij voorkeur met tweestapsverificatie. Toegang direct in te trekken.
- In het logboek zichtbaar welke gebruiker wat heeft gedaan.
- Marketingbureaus zijn een **apart soort gebruiker** met een eigen, beperkt portaal (zie Marketingbureaus) en komen nooit in de gewone admin.

**Dashboard**
- Eerstvolgende leverdag: aantal bestellingen, flessen en shots, omzet, en hoe vol de leverdag is t.o.v. het maximum.
- Kerncijfers vandaag / deze week / deze maand met vergelijking t.o.v. vorige periode (pijltje omhoog/omlaag): omzet, bestellingen, nieuwe klanten, actieve abonnementen.
- Kleine grafiek omzet laatste 8 weken (nieuw / terugkerend / abonnement in kleuren).
- Openstaande zaken: mislukte betalingen, geflagde referrals, uitbetalingsaanvragen, niet-verstuurde Zenvoices-facturen, mislukte e-mails.

**Klanten**
- Lijst met alle klanten (ook gastbestellers), zoeken op naam, e-mail, postcode, ordernummer; filteren op bron en marketingbureau.
- Klantkaart met alles: gegevens, adressen, alle bestellingen (met batchnummers), abonnement(en), facturen, betalingen, beloningen en referrals, verstuurde e-mails, nieuwsbrief ja/nee, totaal besteed, aantal bestellingen, klant sinds, hoe gevonden, **aangebracht door (marketingbureau / campagne / referral-aanbrenger)**, notities van Frank.
- Alles aanpassen: gegevens en adres wijzigen, notitie toevoegen, herkomst handmatig corrigeren.

**Bestellingen**
- Lijst met alle bestellingen, filteren op leverdag, status, betaald/onbetaald, product, batch, bron/marketingbureau.
- Per bestelling: inhoud, bedragen, btw, betaalstatus, leverdag, batchnummer, verzendstatus en track-and-trace, factuur, herkomst.
- Aanpassen: **leverdag verzetten**, adres wijzigen, producten toevoegen of verwijderen, gratis fles of shot toevoegen als gebaar, annuleren, (gedeeltelijk) terugbetalen via Stripe. Bij wijzigingen automatisch een nieuwe of correctiefactuur en een mail naar de klant (met optie om de mail uit te zetten).
- Handmatig een bestelling aanmaken (bijv. voor iemand die via WhatsApp bestelt), met betaallink.

**Abonnementen**
- Alle abonnementen met status (actief, gepauzeerd, opgezegd), frequentie, volgende leverdag, inhoud.
- Alles wat de klant zelf kan, kan Frank ook voor de klant doen: overslaan, verschuiven, inhoud of frequentie wijzigen, pauzeren, opzeggen.

**Berichten naar klanten**
- Vanuit de admin een servicebericht sturen (via Mailchimp) naar:
  - één klant (vanaf de klantkaart of bestelling);
  - alle klanten van een leverdag (bijv. "Je levering van woensdag komt een dag later");
  - alle klanten van een batch (terugroepen, zie Batches);
  - alle actieve abonnees.
- Kant-en-klare sjablonen die Frank kan aanpassen (vertraging, leverdag verschoven, pauze/vakantie, terugroepen), plus vrij bericht.
- Voorbeeld bekijken vóór versturen; daarna in de klantkaart zichtbaar wat er is verstuurd.
- Optioneel ook een WhatsApp-tekst klaarzetten om te kopiëren.
- Let op: dit is voor service, niet voor reclame. Reclame/nieuws alleen via de nieuwsbrief in Mailchimp naar mensen met toestemming.

**Batches (traceerbaarheid)**
- Per persdag een **batch** aanmaken: batchnummer (bijv. `L260107` = L + JJMMDD van de persdatum), persdatum, houdbaarheidsdatum (persdatum + 31 dagen, aanpasbaar), aantallen flessen en shots, optioneel notities (bijv. herkomst/leverancier van de gember en citroenen, partijnummer van de inkoop).
- Elke bestelling die op een leverdag wordt verstuurd, wordt automatisch aan de batch van die dag gekoppeld (handmatig aan te passen als er uit twee batches wordt geleverd).
- Batchnummer en houdbaarheidsdatum op de paklijst, zodat Frank ze met de inkjet-handprinter op de flessen kan zetten.
- Per batch zien: welke klanten, welke bestellingen, hoeveel flessen en shots.
- **Terugroepknop:** met één klik alle klanten van een batch een e-mail (en eventueel WhatsApp-tekst om te kopiëren) sturen, met een vooraf ingevulde tekst die Frank kan aanpassen. Export van die klantenlijst.
- Batchgegevens niet verwijderen (bewaren voor traceerbaarheid).

**Leverkalender, leverstatus en capaciteit**
- Leverdagen, vakanties en pauzes beheren (zie Lancering en leverdagen).
- Maximum per leverdag instellen (zie Maximale capaciteit).
- Pakdag-overzicht (zie Verzending).

**Overige**
- Wachtlijst bekijken en exporteren.
- Referral- en uitbetalingsbeheer (zie `referral-programma.md`).
- Instellingen: prijzen en staffels, besteltermijn, capaciteit per leverdag, verzendkosten, teksten voor de banner, Zenvoices-adres, Mailchimp-koppeling, teksten van de servicemails, kostprijs per product (voor de margegrafieken; startwaarden uit `kostprijs-en-marge.md`).

## Marketingbureaus – herkomst en resultaten per bureau

Frank gaat met **meerdere marketingbureaus** werken en wil per bureau zien welke klanten en omzet ze binnenbrengen.

**Bureaus en campagnes beheren**
- In de admin bureaus toevoegen (naam, contactpersoon, e-mail, afspraken/notities, startdatum).
- Per bureau **campagnes** aanmaken (bijv. "Instagram januari", "TikTok influencers").
- Per bureau/campagne automatisch **unieke trackinglinks** (met UTM-codes en/of een eigen code, bijv. `gingergold.nl/?bron=bureauX-insta-jan`) en optioneel een **QR-code** om te downloaden voor flyers en posters.
- Optioneel per campagne een kortingsloze **campagnecode** die klanten bij het afrekenen kunnen invullen (handig voor podcasts, radio of print, waar geen link geklikt wordt). Geen korting: alleen herkenning.

**Hoe een klant aan een bureau wordt gekoppeld**
- Komt een bezoeker binnen via een link of QR-code van een bureau, dan onthoudt de site dat (standaard **30 dagen**, instelbaar). Bestelt de bezoeker in die periode voor het eerst, dan wordt de klant aan dat bureau en die campagne gekoppeld.
- Standaardregel: **de laatste bron vóór de eerste bestelling telt** (instelbaar naar "eerste bron"). Alle bronnen die de klant onderweg heeft gezien worden wel opgeslagen.
- Een campagnecode die de klant zelf invult, gaat vóór een link.
- Komt een klant zowel via een bureau als met een referral-code van een vriend binnen: beide opslaan en tonen; de referral-beloning werkt gewoon, en in de bureau-rapportage is te filteren op "met / zonder referral".
- Frank kan de herkomst van een klant handmatig aanpassen.
- Let op de cookieregels: het onthouden van de bron via een cookie of vergelijkbare techniek kan toestemming vereisen. Claude Code kiest een oplossing die binnen de regels blijft (bijv. alleen first-party, of via de cookiebanner) en legt de keuze uit.

**Pagina per marketingbureau (in Franks admin)**
- Kerncijfers per periode (dag/week/maand/kwartaal/jaar/eigen datums), met grafieken in de vaste kleuren:
  - bezoekers via hun links, aantal bestellingen, conversie (bezoek → bestelling);
  - **nieuwe klanten** die ze hebben aangebracht;
  - omzet van die klanten: eerste bestelling én alles wat ze daarna nog bestellen (herhaalomzet), incl. en excl. btw;
  - hoeveel van hun klanten terugkomen en hoeveel een abonnement nemen; klantwaarde (lifetime value) van hun klanten;
  - per campagne uitgesplitst.
- **Kosten en rendement:** Frank vult per bureau/campagne de kosten in (fee per maand, budget, per klant…). De pagina toont dan kosten per nieuwe klant, kosten per bestelling, en omzet en marge t.o.v. de kosten.
- **Lijst van aangebrachte klanten** met naam, datum eerste bestelling, campagne, aantal bestellingen, totaal besteed, abonnee ja/nee – klikbaar naar de klantkaart.
- **Vergelijkingspagina**: alle bureaus naast elkaar (nieuwe klanten, omzet, kosten per klant, herhaalaankopen), zodat Frank ziet welk bureau het meest oplevert.
- Export per bureau naar Excel.

**Portaal voor marketingbureaus (zelf inloggen)**
- Frank kan per bureau één of meer **logins** aanmaken (en direct intrekken). Bij voorkeur met tweestapsverificatie.
- Een bureau ziet **alleen de eigen resultaten**, nooit die van andere bureaus en nooit de rest van de admin.
- **Wat een bureau wél ziet:**
  - bezoekers via hun links, bestellingen en conversie;
  - aantal nieuwe klanten, terugkerende klanten en abonnees die zij hebben aangebracht;
  - **omzet** van hun klanten (eerste bestelling en herhaalomzet), per periode en per campagne, met grafieken;
  - een lijst van hun klanten met **alleen de voornaam**, plus datum eerste bestelling, campagne, aantal bestellingen en omzet per klant;
  - hun eigen trackinglinks, campagnecodes en QR-codes (om te downloaden).
- **Wat een bureau níet ziet:** achternaam, e-mail, telefoon, adres, postcode, betaalgegevens, notities, en ook niet Franks kosten, marges of de vergelijking met andere bureaus.
- Bureaus kunnen zelf geen klantgegevens exporteren (alleen hun cijfers en grafieken).
- Ook de voornaam is een persoonsgegeven: in de privacyverklaring vermelden dat beperkte gegevens (voornaam en bestelbedragen) met marketingpartners worden gedeeld om hun resultaten te meten, en met elk bureau afspraken maken over geheimhouding/gegevensgebruik.

## Rapportages en grafieken – zo uitgebreid mogelijk

Een aparte rapportagepagina in de admin met **interactieve grafieken** (hover voor exacte cijfers, aan/uit klikken van reeksen). Frank wil hier zo veel mogelijk kunnen zien.

**Algemeen voor alle grafieken**
- Periode kiezen: **per dag, per week, per maand**, per kwartaal, per jaar, of eigen datums.
- Vergelijken met de vorige periode en met dezelfde periode vorig jaar (als stippellijn).
- **Vaste kleuren in de hele admin**, zodat Frank in één oogopslag ziet wie wat doet, bijv.:
  - **nieuwe klanten** – goud
  - **terugkerende klanten** (losse bestellingen) – lichtgroen
  - **abonnees** – donkergroen
  - **via referral** – apart accent (bijv. koper/oranje)
  - flessen vs. shots – twee tinten
  - marketingbureaus elk een eigen vaste kleur
  - Kleuren uitgewerkt in de huisstijl, goed leesbaar op telefoon, licht en donker.
- Bij elke grafiek ook de tabel met cijfers eronder, en export naar Excel.
- Alle bedragen te tonen incl. en excl. btw (schakelaar).

**Omzet**
- Omzet per dag/week/maand als gestapelde staafgrafiek: nieuw / terugkerend / abonnement / via referral.
- Omzet per product (flessen, shots) en per staffel.
- Aantal bestellingen en gemiddelde orderwaarde.
- Cumulatieve omzet dit jaar vs. vorig jaar.
- Verzendkosten-omzet apart, en totaal aan gegeven korting (staffel, abonnement) en gratis producten (beloningen, account-shot).

**Klanten**
- Nieuwe klanten per periode, en hoeveel daarvan terugkomen.
- **Herhaalaankopen:** % klanten met 2e, 3e, 4e+ bestelling; gemiddelde tijd tot de 2e bestelling.
- **Cohortgrafiek:** van de klanten die in maand X begonnen, hoeveel bestellen er in maand 1, 2, 3… nog.
- Klantwaarde: gemiddeld totaal besteed per klant (customer lifetime value), top 20 klanten.
- **Proefpakket → fles:** hoeveel klanten die met 3 shots begonnen later een fles of abonnement kochten.
- Gastbestellers vs. accounts; hoeveel gasten een account aanmaakten (account-shot).
- Zakelijke vs. particuliere klanten.

**Abonnementen**
- Actieve abonnementen door de tijd (lijn), met nieuw / gepauzeerd / opgezegd per periode.
- **Terugkerende omzet per maand (MRR)** uit abonnementen.
- Opzeggingspercentage (churn) per maand.
- **Redenen van opzeggen** (taartdiagram) en de vrije teksten in een lijst.
- Populairste frequenties en samenstellingen; hoe vaak leveringen worden overgeslagen of verschoven.
- Gemiddelde duur van een abonnement.

**Producten en productie**
- Verkochte flessen en shots per leverdag/week/maand (staafgrafiek), inclusief gratis exemplaren.
- Bezetting per leverdag t.o.v. het maximum; hoe vaak een leverdag uitverkocht was.
- Productie per batch: geperst, verstuurd, gratis meegegeven.
- Verwachte productie komende 4 weken (op basis van abonnementen en al geplaatste bestellingen), met benodigde kilo's gember en citroen – handig voor de inkoop.

**Marge** (op basis van de kostprijs per product in de instellingen)
- Brutomarge per periode en per product, na staffel- en abonnementskorting en gratis producten.
- Marge per klantgroep (nieuw / terugkerend / abonnee) en per marketingbureau.

**Herkomst en marketing**
- **Hoe gevonden** (antwoorden op de vraag na de bestelling) per periode.
- Bestellingen per bron via UTM-codes in links (Instagram, TikTok, nieuwsbrief, sportschool-flyer met QR-code, marketingbureaus, enz.).
- **Referral:** aangebrachte klanten per periode, top aanbrengers, uitgegeven/ingewisselde/uitbetaalde beloningen en wat dat kost, omzet uit aangebrachte klanten.
- Wachtlijst: groei en hoeveel van de wachtlijst uiteindelijk bestelde.
- **Kaart van Nederland** met klanten per provincie/regio (op postcode), en een lijst met de beste postcodegebieden.

**Website**
- Bezoekers, bekeken pagina's en conversie (bezoek → bestelling) per periode, en waar bezoekers afhaken in het bestelproces.
- Bij voorkeur met **privacyvriendelijke statistieken zonder cookiebanner** (bijv. Plausible of een vergelijkbaar alternatief); als er toch tracking-cookies nodig zijn, dan een nette cookiebanner. Claude Code adviseert.

**Reviews**
- Aantal Trustpilot-reviews en gemiddelde score door de tijd (als de Trustpilot-koppeling dat toelaat).

## Facturen en boekhouding

**Een factuur per bestelling, automatisch naar Zenvoices, én een Excel-export per kwartaal.**

**Facturen**
- Bij elke betaalde bestelling en abonnementslevering automatisch een **pdf-factuur** met doorlopend factuurnummer, mailen naar de klant en downloadbaar in het klantaccount en in de admin.
- Op de factuur: "Ginger Gold, handelsnaam van FB Stores B.V." met adres, KvK en btw-nummer, factuurnummer, factuurdatum, klantgegevens (bij zakelijke klant ook bedrijfsnaam en btw-nummer), producten met aantallen en prijzen, korting, verzendkosten, bedrag excl. btw, btw per tarief, totaal incl. btw, "Betaald via [betaalmethode]". Geen bankrekeningnummer nodig.
- **Btw:** sap valt naar verwachting onder het lage tarief (9%); verzendkosten volgen in principe het tarief van het product. Btw-tarieven instelbaar maken en laten bevestigen door de boekhouder.
- Gratis flessen en shots uit beloningen op de factuur als regel van €0.
- Bij terugbetaling of wijziging een **creditfactuur** (nooit een bestaande factuur aanpassen).

**Zenvoices (automatisch)**
- Frank levert alle facturen aan in **Zenvoices**.
- Elke factuur en creditfactuur wordt automatisch als pdf (bij voorkeur ook als UBL-bestand) gemaild naar het **Zenvoices-aanleveradres voor verkoopfacturen** (eindigt op `@to-zenvoices.com` en bevat de code van het verkoopdagboek, bijv. `bedrijf.70.7@to-zenvoices.com`). Het adres is instelbaar in de admin.
- In de admin per factuur zien of hij naar Zenvoices is verstuurd, met een knop om opnieuw te versturen. Mislukte verzendingen tonen op het dashboard.
- Zenvoices heeft ook een REST API; alleen gebruiken als de e-mailroute niet voldoet.
- Automatisch versturen moet met één schakelaar aan/uit kunnen (Frank checkt bij zijn boekhouder of elke losse factuur in Zenvoices moet).

**Excel-export voor de accountant – alleen per kwartaal**
- In de admin één knop per kwartaal (Q1, Q2, Q3, Q4, per jaar te kiezen): **Excel-bestand (.xlsx)**, **één regel per factuur**, zoals Frank dat nu ook voor zijn startpagina-bedrijf doet. Geen andere periodes.
- Kolommen:
  - factuurdatum, factuurnummer, ordernummer, leverdatum
  - klantnaam, bedrijfsnaam (indien van toepassing), adres, postcode, plaats, land, e-mail, btw-nummer klant
  - omzet producten excl. btw, verzendkosten excl. btw, korting
  - btw-bedrag per tarief (9% / 21%)
  - totaal incl. btw
  - betaalmethode, Stripe-betaalreferentie, betaaldatum
  - type (bestelling / abonnement / creditfactuur)
- Onderaan een totaalregel, en een tweede tabblad met een samenvatting per btw-tarief (handig voor de btw-aangifte).
- Optioneel alle pdf-facturen van het kwartaal als zip downloaden.

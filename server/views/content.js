// Tekstpagina's. Geen gezondheidsclaims, geen "biologisch" (zie docs/websiteplan.md).
const fs = require('fs');
const path = require('path');
const { html, raw, euro } = require('../lib/html');
const settings = require('../lib/settings');
const { md, section } = require('../lib/markdown');
const { bottle } = require('./bottle');

const referralDoc = () => fs.readFileSync(path.join(__dirname, '../../docs/referral-voorwaarden-en-faq.md'), 'utf8');
const head = (eyebrow, title, sub) => html`<section class="page-head"><div class="wrap narrow"><p class="eyebrow">${eyebrow}</p><h1>${title}</h1>${sub ? html`<p class="muted">${sub}</p>` : ''}</div></section>`;

function story() {
  const organic = settings.get('organic_enabled');
  return html`${head('Ons verhaal', raw('Ik hou van pittig. <span class="gold">Echt pittig.</span>'))}
<section class="section tight"><div class="wrap narrow story prose">
  <div class="video-ph" style="aspect-ratio:4/3;margin-bottom:32px"><div><span class="placeholder-note">Plek voor foto</span><br>Foto van Frank met de juicer of een fles</div></div>
  <p>Ik ben Frank, en ik hou van pittig. Echt pittig.</p>
  <p>Jaren geleden begon ik zelf gember te raspen. Later kocht ik gembersap van verschillende merken. Maar elke keer dacht ik hetzelfde: lekker, maar waar is de kracht? En dat voor zo'n klein flesje, voor zoveel geld.</p>
  <p>Dus kocht ik een tweedehands slow juicer en ging ik zelf persen, ${organic ? 'met biologische gember uit Peru' : 'met Peruaanse gember'}. Het verschil was enorm. Veel sterker. Veel lekkerder. En die kleur: geen lichtgeel, maar diep goud. Zo kwam de naam Ginger Gold.</p>
  <p>Later ontdekte ik nog één geheim: de hele citroen meepersen, schil en al. In die schil zitten de etherische oliën die een citroen zijn heerlijke geur geven. Ze maken het sap voller en frisser, met een lichte bittere toets die perfect past bij het vuur van de gember. Sindsdien vind ik het nóg lekkerder.</p>
  <p>Inmiddels kan ik niet meer zonder. Mijn juicer gaat mee op wintersport, en op vakantie neem ik flessen mee. Vrienden die het proefden, schrokken eerst, en vroegen daarna om meer. Toen wist ik: dit moet ik delen.</p>
  <p>Ginger Gold is niet voor iedereen. Het is voor mensen die van écht pittig houden.</p>
  <p><b>Ben jij dat?</b></p>
  <p class="sign">— Frank</p>
  <p style="margin-top:32px"><a class="btn" href="/bestellen">Proef het zelf</a></p>
</div></section>`;
}

function ingredients() {
  const organic = settings.get('organic_enabled');
  return html`${head('Wat zit erin', raw('Twee ingrediënten. <span class="gold">Verder niets.</span>'))}
<section class="section tight"><div class="wrap grid2" style="align-items:start">
  <div class="prose">
    <h2 style="margin-top:0">Gember (90%)</h2>
    <p>${organic ? 'Biologische gember uit Peru' : 'Peruaanse gember'}, rauw geperst. Daar komt het vuur vandaan, en die diepe gouden kleur.</p>
    <h2>Hele citroenen, met schil (10%)</h2>
    <p>We persen de hele citroen mee, schil en al. In de schil zitten de etherische oliën die een citroen zijn geur geven. Dat maakt het sap voller en frisser, met een lichte bittere toets die past bij de scherpte van de gember.</p>
    <h2>Wat er níet in zit</h2>
    <ul><li>Geen suiker</li><li>Geen water</li><li>Geen conserveringsmiddelen</li><li>Geen andere toevoegingen</li><li>Niet gepasteuriseerd, niet verhit</li></ul>
    <h2>Praktisch</h2>
    <ul><li>Goed schudden voor gebruik: er zit vruchtvlees en zetmeel van de gember in, dat zakt naar de bodem</li><li>Gekoeld bewaren</li><li>De houdbaarheidsdatum staat op de fles</li></ul>
    <h2>Voedingswaarden</h2>
    <p class="muted">Staan op het etiket. We laten ze nog in een laboratorium controleren; daarna zetten we ze ook hier.</p>
  </div>
  <div class="card black center" style="position:sticky;top:90px">
    <div class="pair">${bottle('fles')}${bottle('shot')}</div>
    <div class="ratio" style="margin:24px auto 0"><div class="ratio-bar"><span></span><span></span></div><div class="ratio-legend"><span>90% gember</span><span>10% citroen</span></div></div>
  </div>
</div></section>`;
}

const FAQ = [
  ['Bestellen en leveren', [
    ['Wanneer wordt er geleverd?', 'We zijn net begonnen. Daarom persen en versturen we voorlopig één keer per week, op woensdag. Met PostNL heb je je pakket meestal de dag erna in huis. Zo is alles altijd vers. Bovenaan de site zie je de eerstvolgende leverdag en tot wanneer je daarvoor kunt bestellen.'],
    ['Tot wanneer kan ik bestellen?', 'Voor de levering van woensdag kun je bestellen tot {cutoff}. Daarna gaat je bestelling mee met de woensdag erna.'],
    ['Waarom is een leverdag soms uitverkocht?', 'We persen alles zelf, vers op de dag van verzending. Op één dag kunnen we maar een bepaald aantal flessen maken. Is een woensdag vol, dan bestel je gewoon voor de woensdag erna.'],
    ['Wat zijn de verzendkosten?', 'De verzendkosten zie je in je winkelmand voordat je betaalt. Flessen versturen we met {carrier}, kleine bestellingen met alleen shots met PostNL als brievenbuspakje.'],
    ['Wat als ik niet thuis ben?', 'Je krijgt een track-and-trace-code, zodat je ziet wanneer je pakket komt. De bezorger probeert het bij de buren of maakt een nieuwe afspraak. Zet je pakket daarna zo snel mogelijk in de koelkast.'],
    ['Welke betaalmethodes zijn er?', 'iDEAL, creditcard, Apple Pay, Google Pay en PayPal. Achteraf betalen kan niet.'],
  ]],
  ['Het sap', [
    ['Hoe drink je Ginger Gold?', 'Niet in één teug achterover: schenk een klein glaasje in en neem er rustig de tijd voor, zoals bij een goede whisky. Je kunt het ook mengen met water, door je thee of in een smoothie.'],
    ['Waarom zit er bezinksel in?', 'Omdat het rauw geperst is en niet gefilterd, zit er vruchtvlees en zetmeel van de gember in. Dat zakt naar de bodem. Goed schudden voor gebruik, en alles zit weer door elkaar.'],
    ['Waarom is het zo sterk?', 'Omdat er geen water, appelsap of suiker bij zit. Het is 90% gember en 10% citroen, en verder niets. Daarom schrikken mensen bij de eerste slok. Onze gember uit Peru is gewoon heel sterk, en ook diep geel van binnen.'],
    ['Hoe bewaar ik het?', 'Altijd in de koelkast. De houdbaarheidsdatum staat op de fles. Na openen bewaar je de fles goed dicht in de koelkast.'],
  ]],
  ['Abonnement', [
    ['Kan ik mijn abonnement aanpassen?', 'Ja, alles regel je zelf in je account: de inhoud, hoe vaak je levering komt, een levering overslaan of verschuiven, of eenmalig iets extra. Wijzigen kan tot 48 uur voor de levering.'],
    ['Kan ik pauzeren als ik op vakantie ga?', 'Ja. Zet de vakantiestand aan van datum tot datum. Daarna gaat je abonnement vanzelf weer door. Je kunt ook pauzeren zonder einddatum.'],
    ['Hoe zeg ik op?', 'Met één knop in je account. Direct, kosteloos en zonder minimale looptijd.'],
  ]],
  ['Retour en klachten', [
    ['Kan ik mijn bestelling retourneren?', 'Omdat Ginger Gold een vers product is, kun je het na levering niet retourneren. Is er iets mis met je levering, bijvoorbeeld een kapotte of verkeerde fles? Stuur ons een foto via WhatsApp of e-mail, dan lossen we het op.'],
  ]],
];

function faq() {
  const doc = referralDoc();
  return html`${head('Veelgestelde vragen', raw('Vragen? <span class="gold">Antwoorden.</span>'), 'Staat je vraag er niet bij? Stuur ons een WhatsApp of mail.')}
<section class="section tight"><div class="wrap narrow">
  ${FAQ.map(([group, qs]) => html`<h2 style="margin-top:40px;font-size:1.5rem;color:var(--gold-hi)">${group}</h2>
    ${qs.map(([q, a]) => html`<details class="faq"><summary>${q}</summary><div>${a.replace('{cutoff}', require('../lib/delivery').cutoffRule()).replace('{carrier}', settings.get('carrier_bottles') || 'PostNL')}</div></details>`)}`)}
  <h2 style="margin-top:40px;font-size:1.5rem;color:var(--gold-hi)">Breng een vriend</h2>
  ${faqFromDoc(section(doc, '4. Veelgestelde vragen'))}
</div></section>`;
}
// Zet "**Vraag?**\nAntwoord" om in uitklapblokken.
function faqFromDoc(text) {
  const items = [];
  const re = /\*\*(.+?)\*\*\n([\s\S]*?)(?=\n\*\*|\n###|$)/g;
  let m;
  while ((m = re.exec(text))) items.push(html`<details class="faq"><summary>${m[1]}</summary><div>${raw(md(m[2].trim()))}</div></details>`);
  return items;
}

function referral() {
  const doc = referralDoc();
  return html`${head('Breng een vriend', raw('Breng een vriend, <span class="gold">krijg een fles</span>'))}
<section class="section tight"><div class="wrap narrow prose">
  <div class="alert">Binnenkort beschikbaar. Zodra het programma start, vind je je persoonlijke code in je account.</div>
  ${raw(md(section(doc, '1. Zo werkt het (korte uitleg voor bovenaan de pagina)').replace(/^\*\*Breng een vriend, krijg een fles\*\*\n/m, '')))}
  <h2>Regels voor delen</h2>
  ${raw(md(section(doc, '3. Regels voor delen')))}
  <p><a href="/actievoorwaarden">Lees de actievoorwaarden</a></p>
</div></section>`;
}

function referralTerms() {
  const s = settings.all();
  const text = section(referralDoc(), '2. Actievoorwaarden').replace('[adres]', s.address).replace('KvK-nummer [nummer]', 'KvK-nummer ' + s.kvk);
  return html`${head('Breng een vriend', 'Actievoorwaarden')}<section class="section tight"><div class="wrap narrow prose">${raw(md(text))}</div></section>`;
}

const PRIVACY_REFERRAL = `<h2>Breng een vriend</h2>
    <p>Voor ons referral programma gebruiken we je afleveradres, een versleutelde kenmerk-code van je betaalmiddel (die we van onze betaalprovider krijgen) en het IP-adres van je bestelling. Dat doen we om misbruik van het programma te voorkomen (gerechtvaardigd belang). IP-adressen bewaren we maximaal 6 maanden. Vraag je uitbetaling van beloningen aan, dan gebruiken we je naam, geboortedatum, adres, IBAN en eventueel KvK-nummer om je uit te betalen en, als dat wettelijk verplicht is, om dit door te geven aan de Belastingdienst. Adres-, bestel- en uitbetalingsgegevens bewaren we zolang dat wettelijk verplicht is voor onze administratie.</p>
    <h2>Inloggen en beveiliging</h2>
    <p>Als je een account aanmaakt, inlogt of bestelt, slaan we het IP-adres op waarmee je dat doet. Dat doen we om je account te beveiligen en om misbruik (bijvoorbeeld van Breng een vriend) te voorkomen (gerechtvaardigd belang). Deze IP-adressen bewaren we maximaal 6 maanden; daarna worden ze automatisch verwijderd.</p>`;

// Algemene voorwaarden (Frank 11 dec: geen retouren, altijd een foto bij schade).
function terms() {
  const s = settings.all();
  const rule = require('../lib/delivery').cutoffRule();
  const carrier = s.carrier_bottles || 'PostNL';
  const mail = s.contact_email;
  const wa = s.whatsapp_number ? `WhatsApp (${s.whatsapp_number}) of ` : 'WhatsApp of ';
  return html`${head('Juridisch', 'Algemene voorwaarden', 'Versie 11 december 2026')}<section class="section tight"><div class="wrap narrow prose">
    <h2>1. Wie wij zijn</h2>
    <p>${s.company_line}. Adres: ${s.address}. KvK ${s.kvk}, btw ${s.btw}. E-mail: <a href="mailto:${mail}">${mail}</a>. In deze voorwaarden heten wij "Ginger Gold" of "wij" en heet jij "de klant" of "jij".</p>

    <h2>2. Wanneer gelden deze voorwaarden</h2>
    <p>Deze voorwaarden gelden voor elk aanbod van Ginger Gold en voor elke bestelling en elk abonnement via gingergold.nl. Door te bestellen ga je ermee akkoord. Afspraken die afwijken gelden alleen als we ze schriftelijk (ook per e-mail) met je hebben gemaakt.</p>

    <h2>3. Aanbod en prijzen</h2>
    <p>Alle prijzen zijn in euro's en inclusief btw. Verzendkosten staan apart vermeld voordat je bestelt: ${euro(s.shipping_cents)} voor een pakket met flessen en ${euro(s.shipping_shots_cents)} voor een brievenbuspakje met alleen shots (tot ${s.shipping_shots_max} stuks), tenzij op de website anders staat. Kortingen (staffelkorting, abonnementskorting, kortingscodes) zie je in je winkelmand. Een duidelijke vergissing in een prijs of omschrijving (bijvoorbeeld een typfout) bindt ons niet.</p>

    <h2>4. Bestellen</h2>
    <p>De overeenkomst komt tot stand zodra je bestelling is betaald. Je krijgt dan een bevestiging per e-mail. We mogen een bestelling weigeren of annuleren, bijvoorbeeld als een verzenddag vol is, bij vermoeden van misbruik of als we niet kunnen leveren. Heb je dan al betaald, dan krijg je het volledige bedrag terug.</p>

    <h2>5. Betalen</h2>
    <p>Je betaalt vooraf, via onze betaalprovider ICEPAY (bijvoorbeeld met iDEAL | Wero of een creditcard). We bewaren zelf geen bank- of kaartgegevens. Bij een abonnement geef je toestemming om elke levering automatisch af te schrijven via het betaalmiddel dat je bij de eerste bestelling hebt gekozen.</p>

    <h2>6. Verzending en levering</h2>
    <p>We persen vers en versturen op vaste verzenddagen. Bij je bestelling zie je op welke verzenddag je bestelling meegaat. Bestellingen die binnen zijn vóór ${rule} gaan mee met de eerstvolgende verzenddag. We versturen met ${carrier}, alleen binnen Nederland. De bezorgtijd van ${carrier} is meestal 1 werkdag, maar daar hebben we geen invloed op.</p>
    <p>Zorg dat je adres klopt en dat er iemand is om het pakket aan te nemen, of dat het in de brievenbus past (shots). Komt een pakket niet aan doordat het adres onjuist is, of wordt het niet opgehaald en gaat het terug, dan kunnen we het geld niet terugbetalen: het sap is dan niet meer goed.</p>

    <h2>7. Geen herroepingsrecht en geen retouren</h2>
    <p>Ginger Gold is een vers, rauw product dat snel bederft. Daarom geldt het wettelijke herroepingsrecht (de bedenktijd van 14 dagen) niet (artikel 6:230p onder f van het Burgerlijk Wetboek). We nemen geen retouren aan. Twijfel je? Begin dan met een klein flesje of een shot.</p>

    <h2>8. Schade of iets mis met je bestelling</h2>
    <p>Controleer je pakket zodra je het ontvangt. Is er iets kapot, lek, of klopt de bestelling niet? Meld het binnen 48 uur na ontvangst via ${wa}e-mail (<a href="mailto:${mail}">${mail}</a>), met je bestelnummer en <strong>altijd een foto</strong> van de schade of van wat je hebt ontvangen. Zonder foto kunnen we een melding niet afhandelen. Terugsturen is niet nodig.</p>
    <p>Klopt je melding, dan sturen we met de eerstvolgende verzenddag kosteloos een nieuwe fles of shot, of krijg je het bedrag van dat product terug. Jij mag kiezen.</p>

    <h2>9. Bewaren en houdbaarheid</h2>
    <p>Bewaar Ginger Gold gekoeld (2 tot 7 °C), ook direct na ontvangst, en dicht na openen. Op het etiket staat tot wanneer het houdbaar is (maximaal 31 dagen na productie). Het is een natuurproduct: kleur, smaak en bezinksel kunnen per batch iets verschillen; schud voor gebruik. Voor problemen door verkeerd bewaren zijn we niet verantwoordelijk.</p>

    <h2>10. Abonnementen</h2>
    <ul>
      <li>Met een abonnement krijg je elke 1, 2, 3 of 4 weken een levering op een vaste verzenddag. De korting die bij het abonnement hoort, zie je bij het afsluiten.</li>
      <li>In je account kun je zelf een levering overslaan of verschuiven, je abonnement aanpassen, pauzeren of opzeggen. Wat je vóór ${rule} (de besteltermijn van een verzenddag) wijzigt, geldt al voor die verzenddag.</li>
      <li>Na de besteltermijn wordt de levering voor die verzenddag klaargezet en afgeschreven. Die levering kun je dan niet meer wijzigen of annuleren.</li>
      <li>Opzeggen kan altijd, zonder opzegtermijn en zonder kosten. Er volgen daarna geen nieuwe leveringen en afschrijvingen.</li>
      <li>Lukt een afschrijving niet, dan sturen we die levering niet en krijg je een e-mail. Na een paar mislukte pogingen kunnen we het abonnement stoppen.</li>
      <li>Veranderen de prijzen van je abonnement, dan laten we je dat minimaal 30 dagen van tevoren per e-mail weten. Je kunt dan kosteloos opzeggen.</li>
    </ul>

    <h2>11. Acties en Breng een vriend</h2>
    <p>Voor Breng een vriend gelden de <a href="/actievoorwaarden">actievoorwaarden Breng een vriend</a> en voor de #GingerGoldChallenge de <a href="/challenge/voorwaarden">actievoorwaarden van de challenge</a>. Kortingscodes zijn eenmalig te gebruiken tenzij anders vermeld, niet in te wisselen voor geld en niet te combineren met andere acties, tenzij anders vermeld.</p>

    <h2>12. Aansprakelijkheid</h2>
    <p>Onze aansprakelijkheid is beperkt tot het bedrag dat je voor de betreffende bestelling hebt betaald. Dit geldt niet als de schade het gevolg is van opzet of grove schuld van Ginger Gold. Ginger Gold bevat gember en citroen; lees bij een allergie of als je twijfelt het etiket en raadpleeg je arts.</p>

    <h2>13. Privacy</h2>
    <p>Hoe we met je gegevens omgaan, lees je in onze <a href="/privacy">privacyverklaring</a>.</p>

    <h2>14. Klachten</h2>
    <p>Heb je een klacht? Stuur ons een bericht via ${wa}e-mail. We reageren binnen 3 werkdagen en zoeken samen met je naar een oplossing. Komen we er samen niet uit, dan kun je naar de bevoegde rechter in Nederland.</p>

    <h2>15. Toepasselijk recht en wijzigingen</h2>
    <p>Op deze voorwaarden en alle bestellingen is Nederlands recht van toepassing. We mogen deze voorwaarden aanpassen. Voor een bestelling geldt de versie die op de website stond op het moment dat je bestelde. Voor lopende abonnementen laten we belangrijke wijzigingen minimaal 30 dagen van tevoren weten.</p>
  </div></section>`;
}

// Privacyverklaring (11 dec). Cookies: alleen de functionele sessiecookie, daarom geen cookiemelding nodig.
function privacy() {
  const s = settings.all();
  const mail = s.contact_email;
  return html`${head('Juridisch', 'Privacyverklaring', 'Versie 11 december 2026')}<section class="section tight"><div class="wrap narrow prose">
    <p>We gaan zorgvuldig om met je gegevens en verzamelen niet meer dan nodig. Hieronder lees je welke gegevens we gebruiken, waarvoor en hoe lang.</p>

    <h2>Wie is verantwoordelijk</h2>
    <p>${s.company_line}. Adres: ${s.address}. KvK ${s.kvk}. Vragen over privacy? Mail naar <a href="mailto:${mail}">${mail}</a>.</p>

    <h2>Bestellen en je account</h2>
    <p>Als je bestelt, gebruiken we je naam, adres, e-mailadres, telefoonnummer (als je dat invult), je bestelling en betaalstatus en, bij een zakelijke bestelling, je bedrijfsnaam en btw-nummer. Dat hebben we nodig om je bestelling te maken, te versturen, te factureren en je op de hoogte te houden (uitvoering van de overeenkomst). Maak je een account aan, dan bewaren we ook je wachtwoord, versleuteld zodat zelfs wij het niet kunnen lezen. We vragen soms hoe je ons hebt gevonden; dat is vrijwillig.</p>

    <h2>Abonnementen</h2>
    <p>Bij een abonnement bewaren we je frequentie, je verzenddagen en elke wijziging die jij of wij maken (zoals overslaan of pauzeren), zodat we precies weten wat we wanneer moeten sturen. Afschrijven gaat via onze betaalprovider; wij krijgen nooit je volledige rekening- of kaartnummer.</p>

    <h2>Betalen</h2>
    <p>Betalingen lopen via ICEPAY. ICEPAY verwerkt je betaalgegevens zelf, volgens haar eigen privacyverklaring. Wij krijgen van ICEPAY alleen te horen of en hoe je hebt betaald.</p>

    <h2>Verzenden</h2>
    <p>Voor de bezorging geven we je naam, adres en eventueel e-mailadres (voor track &amp; trace) aan ${s.carrier_bottles || 'PostNL'}.</p>

    <h2>E-mail, WhatsApp en contact</h2>
    <p>Je krijgt van ons e-mails over je bestelling en abonnement (bevestiging, verzending, factuur, wijzigingen). Die zijn nodig en kun je niet uitzetten zolang je klant bent. Stuur je ons een bericht via het contactformulier, e-mail of WhatsApp, dan gebruiken we dat om je te helpen.</p>
    <p>Om sneller te antwoorden laten we voor e-mails een conceptantwoord voorstellen door een AI-dienst (Claude van Anthropic). Daarvoor wordt de tekst van je e-mail naar Anthropic gestuurd. Anthropic gebruikt die niet om haar AI te trainen. Anthropic zit in de Verenigde Staten; de doorgifte is beschermd met de standaardcontractbepalingen van de Europese Commissie. We lezen de antwoorden zelf na. Alleen standaardvragen die we eerder zelf hebben beantwoord, kunnen automatisch een antwoord krijgen.</p>

    <h2>Nieuwsbrief en wachtlijst</h2>
    <p>Heb je bij ons besteld, dan sturen we je af en toe (ongeveer eens per maand) nieuws en aanbiedingen over onze eigen producten, tenzij je bij het afrekenen hebt aangevinkt dat je dat niet wilt. Dat mag volgens de wet bij klanten (gerechtvaardigd belang). Ben je geen klant, dan krijg je de nieuwsbrief alleen als je daar zelf voor kiest. Afmelden kan altijd: met één klik onderaan elke nieuwsbrief, in je account of met een mailtje. De nieuwsbrief versturen we via Mailchimp; daarvoor krijgt Mailchimp je naam en e-mailadres. Mailchimp zit in de Verenigde Staten en is aangesloten bij het EU-VS-gegevensprivacykader.</p>
    <p>Zet je je op de wachtlijst, dan mailen we je zodra je kunt bestellen.</p>

    <h2>Reviews (Trustpilot)</h2>
    <p>Na verzending kan Trustpilot je namens ons een uitnodiging sturen om een review te schrijven. Daarvoor krijgt Trustpilot je naam, e-mailadres en bestelnummer. Dat doen we omdat eerlijke reviews belangrijk zijn voor ons en andere klanten (gerechtvaardigd belang). Wil je dat niet, mail ons dan, dan zetten we het voor je uit. Het schrijven van een review is altijd vrijwillig.</p>

    ${raw(PRIVACY_REFERRAL)}
    ${raw(require('./challenge').PRIVACY)}

    <h2>Cookies en statistieken</h2>
    <p>We gebruiken maar één cookie: <code>gg_sid</code>. Die is nodig om je winkelmand te onthouden, je ingelogd te houden en formulieren te beveiligen. Hij is van onszelf, verloopt na 30 dagen en wordt nergens anders gebruikt. Met diezelfde cookie tellen we hoeveel mensen welke pagina's bekijken en via welke link ze binnenkwamen. Die cijfers blijven bij ons en we delen ze met niemand. Na 6 maanden worden ze losgekoppeld van de bezoekcode.</p>
    <p>We gebruiken geen advertentie- of trackingcookies en geen Google Analytics, Facebook-pixel of vergelijkbare diensten. Daarom zie je bij ons geen cookiemelding. Klik je op een link naar WhatsApp, Instagram, TikTok of Trustpilot, dan gelden vanaf dat moment de regels van die dienst.</p>

    <h2>Waar staan je gegevens</h2>
    <p>Onze website en database draaien op een eigen server van TransIP in Nederland. Ook onze e-mail loopt via TransIP. We maken elke nacht een back-up op dezelfde server. Alleen wij hebben toegang tot je gegevens. Met de partijen die gegevens voor ons verwerken, hebben we afspraken over beveiliging en geheimhouding. We verkopen je gegevens nooit.</p>

    <h2>Hoe lang bewaren we je gegevens</h2>
    <ul>
      <li>Bestellingen en facturen: 7 jaar, omdat de wet (Belastingdienst) dat verplicht.</li>
      <li>Je account: tot je het laat verwijderen. Daarna houden we alleen wat we voor de administratie moeten bewaren.</li>
      <li>Berichten aan ons (e-mail, contactformulier): tot 2 jaar na het laatste contact.</li>
      <li>IP-adressen: maximaal 6 maanden.</li>
      <li>Wachtlijst: maximaal 1 jaar, of korter als je je afmeldt.</li>
      <li>Statistieken van paginabezoeken: na 6 maanden losgekoppeld van de bezoekcode.</li>
    </ul>

    <h2>Jouw rechten</h2>
    <p>Je mag altijd vragen welke gegevens we van je hebben, en ze laten verbeteren, verwijderen of aan je laten sturen. Je kunt ook bezwaar maken tegen gebruik op basis van gerechtvaardigd belang of je toestemming intrekken. Mail daarvoor naar <a href="mailto:${mail}">${mail}</a>. We reageren binnen een maand. Ben je niet tevreden over hoe we met je gegevens omgaan, dan kun je een klacht indienen bij de <a href="https://www.autoriteitpersoonsgegevens.nl" target="_blank" rel="noopener">Autoriteit Persoonsgegevens</a>.</p>

    <h2>Wijzigingen</h2>
    <p>Als we deze privacyverklaring aanpassen, zie je dat aan de datum bovenaan. Bij belangrijke wijzigingen laten we het klanten per e-mail weten.</p>
  </div></section>`;
}

function contact(req, { sent }) {
  const s = settings.all();
  const wa = s.whatsapp_number ? `https://wa.me/${s.whatsapp_number.replace(/\D/g, '')}` : null;
  return html`${head('Contact', raw('Stuur ons <span class="gold">een berichtje</span>'), 'We zijn niet telefonisch bereikbaar, maar reageren snel via WhatsApp en e-mail.')}
<section class="section tight"><div class="wrap grid2" style="align-items:start">
  <div class="stack">
    <div class="card black"><h3>WhatsApp</h3><p class="muted">Het snelst. Ook voor een foto van een beschadigde levering.</p>${wa ? html`<a class="btn" href="${wa}">Open WhatsApp</a>` : html`<p class="small"><span class="placeholder-note">Nummer volgt</span></p>`}</div>
    <div class="card black"><h3>E-mail</h3><p><a href="mailto:${s.contact_email}">${s.contact_email}</a></p></div>
    <div class="card black"><h3>Volg ons</h3><p><a href="${s.instagram_url}">Instagram</a> · <a href="${s.tiktok_url}">TikTok</a></p></div>
  </div>
  <form class="form card" method="post" action="/contact">
    <input type="hidden" name="_csrf" value="${req.session.csrf}">
    <div class="sr"><label>Laat dit leeg <input name="website" tabindex="-1" autocomplete="off"></label></div>
    ${sent ? html`<div class="alert ok">Dank je! We hebben je bericht ontvangen en reageren zo snel mogelijk.</div>` : ''}
    <label class="f">Naam<input type="text" name="name" autocomplete="name"></label>
    <label class="f">E-mailadres<input type="email" name="email" required autocomplete="email"></label>
    <label class="f">Bericht<textarea name="message" required></textarea></label>
    <button class="btn" type="submit">Versturen</button>
  </form>
</div></section>`;
}

module.exports = { FAQ, story, ingredients, faq, referral, referralTerms, contact, terms, privacy };

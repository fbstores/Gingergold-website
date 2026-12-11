// Tekstpagina's. Geen gezondheidsclaims, geen "biologisch" (zie docs/websiteplan.md).
const fs = require('fs');
const path = require('path');
const { html, raw } = require('../lib/html');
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

function legal(title, extra = '') {
  return () => html`${head('Juridisch', title)}<section class="section tight"><div class="wrap narrow prose">
    <div class="alert">Deze tekst wordt nog opgesteld en nagekeken. Tot die tijd: vragen kun je altijd stellen via WhatsApp of e-mail.</div>
    ${raw(extra)}
    <p>${settings.get('company_line')} · KvK ${settings.get('kvk')} · btw ${settings.get('btw')} · ${settings.get('address')}</p>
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

module.exports = { FAQ, story, ingredients, faq, referral, referralTerms, contact, terms: legal('Algemene voorwaarden'), privacy: legal('Privacyverklaring', PRIVACY_REFERRAL + require('./challenge').PRIVACY) };

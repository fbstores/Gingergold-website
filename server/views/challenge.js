// #GingerGoldChallenge: actiepagina met uploadformulier, bedankpagina en actievoorwaarden.
// Let op: altijd "een slokje" (Frank: net als whisky), nooit aansporen om alles tegelijk op te drinken. Geen gezondheidsclaims.
const { html, raw } = require('../lib/html');
const settings = require('../lib/settings');
const CH = require('../lib/challenge');

const head = (eyebrow, title, sub) => html`<section class="page-head"><div class="wrap narrow"><p class="eyebrow">${eyebrow}</p><h1>${title}</h1>${sub ? html`<p class="muted">${sub}</p>` : ''}</div></section>`;

// Het uitgelichte filmpje (of een link) voor de homepage en de actiepagina.
function featuredBlock(e, { cls = '' } = {}) {
  if (!e) return '';
  const who = e.handle ? e.handle : e.name.split(' ')[0];
  if (e.file) return html`<figure class="ch-video ${cls}"><video src="/challenge/video/${e.id}#t=0.1" controls playsinline preload="metadata"></video><figcaption class="small muted">Filmpje van ${who}. Durf jij het?</figcaption></figure>`;
  return html`<div class="ch-video ch-link ${cls}"><p class="gold" style="font-family:var(--serif);font-size:1.3rem">Filmpje van ${who}</p><a class="btn ghost" href="${e.link}" target="_blank" rel="noopener nofollow">Bekijk het filmpje</a></div>`;
}

function page(req, { values = {}, error = null } = {}) {
  const s = settings.all();
  const n = s.challenge_winners_per_month;
  const open = s.challenge_open;
  const v = (k) => values[k] || '';
  const f = CH.featured();
  return html`${head('#GingerGoldChallenge', raw('Durf jij het? <span class="gold">Laat iemand proeven en film de reactie.</span>'), 'Geef een vriend, collega of je partner een slokje Ginger Gold, film wat er gebeurt en stuur het filmpje in. Elke maand winnen de ' + n + ' leukste filmpjes een fles.')}
<section class="section tight"><div class="wrap grid2" style="align-items:start">
  <div class="stack">
    <div class="card black">
      <h3>Zo doe je mee</h3>
      <ol class="ch-steps">
        <li>Pak een flesje Ginger Gold en zoek iemand die het nog nooit geproefd heeft.</li>
        <li>Laat diegene een slokje nemen en film de reactie. Een klein slokje is genoeg, het is sterk spul.</li>
        <li>Upload je filmpje hieronder, of plaats het op Instagram of TikTok met <b class="gold">#GingerGoldChallenge</b> en plak de link.</li>
      </ol>
      <p class="small muted">Elke maand kiezen wij de ${n} leukste filmpjes. Geen loting: we letten op de reactie, originaliteit en of Ginger Gold goed in beeld is. Winnaars krijgen een fles Ginger Gold (300 ml) en het allerleukste filmpje komt op onze homepage.</p>
    </div>
    ${f ? featuredBlock(f) : ''}
  </div>
  ${open ? html`<form class="form card" method="post" action="/challenge?_csrf=${req.session.csrf}" enctype="multipart/form-data" id="ch-form">
    ${error ? html`<div class="alert">${error}</div>` : ''}
    <div class="sr"><label>Laat dit leeg <input name="website" tabindex="-1" autocomplete="off"></label></div>
    <div class="two">
      <label class="f">Naam<input type="text" name="name" required autocomplete="name" value="${v('name')}"></label>
      <label class="f">E-mailadres<input type="email" name="email" required autocomplete="email" value="${v('email')}"></label>
    </div>
    <label class="f">Instagram of TikTok <span class="opt">(niet verplicht, bijv. @jouwnaam)</span><input type="text" name="handle" value="${v('handle')}" maxlength="60"></label>
    <label class="f">Je filmpje <span class="opt">(mp4 of mov, maximaal ${s.challenge_max_mb} MB)</span><input type="file" name="video" accept="video/mp4,video/quicktime,video/webm,.mp4,.mov,.m4v,.webm"></label>
    <label class="f">Of plak een link <span class="opt">(Instagram, TikTok, YouTube)</span><input type="url" name="link" placeholder="https://" value="${v('link')}" inputmode="url"></label>
    <label class="f">Iets erbij vertellen? <span class="opt">(niet verplicht)</span><textarea name="message" maxlength="500" rows="2">${v('message')}</textarea></label>
    <label class="check"><input type="checkbox" name="age16" value="1" required> <span>Ik ben 16 jaar of ouder.</span></label>
    <label class="check"><input type="checkbox" name="consent_people" value="1" required> <span>Iedereen die in het filmpje te zien is, is 16 jaar of ouder en vindt het goed dat ik het instuur.</span></label>
    <label class="check"><input type="checkbox" name="consent_use" value="1" required> <span>Ginger Gold mag mijn filmpje met mijn voornaam of account laten zien op de website en social media.</span></label>
    <label class="check"><input type="checkbox" name="terms" value="1" required> <span>Ik ga akkoord met de <a href="/challenge/voorwaarden" target="_blank">actievoorwaarden</a>.</span></label>
    <button class="btn" type="submit" id="ch-send">Filmpje insturen</button>
    <p class="small muted" id="ch-busy" hidden>Bezig met uploaden… laat deze pagina open. Een groot filmpje kan een paar minuten duren.</p>
  </form>
  <script>document.getElementById('ch-form').addEventListener('submit',function(e){var f=this.video.files[0];if(!f&&!this.link.value.trim()){e.preventDefault();alert('Kies een filmpje of plak een link.');return}if(f&&f.size>${s.challenge_max_mb}*1048576){e.preventDefault();alert('Je filmpje is te groot (maximaal ${s.challenge_max_mb} MB). Plak anders een link.');return}document.getElementById('ch-send').disabled=true;document.getElementById('ch-busy').hidden=false;});</script>`
  : html`<div class="card"><h3>Even gesloten</h3><p class="muted">De challenge is op dit moment gesloten. Volg ons op Instagram of TikTok om te zien wanneer hij weer begint.</p></div>`}
</div></section>`;
}

function thanks() {
  return html`${head('#GingerGoldChallenge', raw('Bedankt, <span class="gold">je doet mee!</span>'))}
<section class="section tight"><div class="wrap narrow">
  <div class="card black"><p>We hebben je filmpje ontvangen. Je krijgt ook een bevestiging per mail.</p>
  <p class="muted">Na afloop van de maand kiezen we de ${settings.get('challenge_winners_per_month')} leukste filmpjes. Win je? Dan mailen we je binnen 14 dagen.</p>
  <p><a class="btn ghost" href="/">Naar de homepage</a></p></div>
</div></section>`;
}

function terms() {
  const s = settings.all();
  const n = s.challenge_winners_per_month;
  return html`${head('#GingerGoldChallenge', 'Actievoorwaarden')}
<section class="section tight"><div class="wrap narrow prose">
<p>Deze voorwaarden gelden voor de #GingerGoldChallenge van Ginger Gold, een handelsnaam van ${s.company_line || 'FB Stores B.V.'} (KvK ${s.kvk}), ${s.address}.</p>
<ol>
<li><b>Wie mag meedoen.</b> Iedereen van 16 jaar of ouder die in Nederland of België woont. Medewerkers van Ginger Gold en hun gezin doen niet mee voor een prijs.</li>
<li><b>Hoe doe je mee.</b> Film de reactie van iemand die een slokje Ginger Gold neemt (zelf proeven mag ook) en stuur het filmpje in via <a href="/challenge">gingergold.nl/challenge</a>: als bestand of als link naar een openbaar bericht op Instagram, TikTok of YouTube. Je mag per kalendermaand maximaal 3 filmpjes insturen. Meedoen is gratis; je hoeft niets te kopen.</li>
<li><b>Wat mag niet.</b> Geen gevaarlijke stunts, geen grote hoeveelheden tegelijk drinken, geen kinderen jonger dan 16 in beeld, niets wat kwetsend, onfatsoenlijk of in strijd met de wet is, en geen muziek of beelden waar je de rechten niet van hebt. Ook geen beweringen over gezondheid. Zulke filmpjes doen niet mee en we mogen ze verwijderen.</li>
<li><b>Mensen in beeld.</b> Je zorgt dat iedereen die in je filmpje te zien of te horen is 16 jaar of ouder is en toestemming geeft om mee te doen.</li>
<li><b>Winnaars.</b> Elke kalendermaand kiest een jury van Ginger Gold de ${n} leukste filmpjes. Er is geen loting. We letten op de reactie, originaliteit en hoe goed Ginger Gold in beeld is. Over de keuze kunnen we niet corresponderen. Zijn er in een maand minder geschikte filmpjes, dan kunnen er ook minder winnaars zijn.</li>
<li><b>Prijs.</b> Elke winnaar krijgt één fles Ginger Gold (300 ml). De prijs is niet in te wisselen voor geld of iets anders. We sturen hem gratis op naar een adres in Nederland of België.</li>
<li><b>Bericht aan winnaars.</b> Winnaars krijgen binnen 14 dagen na het einde van de maand een mail. Stuur ons binnen 14 dagen je afleveradres; reageer je niet, dan vervalt de prijs.</li>
<li><b>Gebruik van je filmpje.</b> Je blijft eigenaar van je filmpje. Door mee te doen geef je Ginger Gold gratis toestemming om het filmpje (ook ingekort) te tonen op gingergold.nl en op onze social media, met je voornaam of accountnaam erbij. Het leukste filmpje kan op de homepage komen. Wil je dat we het niet meer gebruiken? Mail ons, dan halen we het binnen 14 dagen weg en gebruiken we het niet opnieuw. Advertenties met je filmpje maken we alleen als je daar apart toestemming voor geeft.</li>
<li><b>Jouw gegevens.</b> We gebruiken je naam, e-mailadres en accountnaam alleen voor deze challenge. Filmpjes en gegevens van inzendingen die niet winnen, verwijderen we ${s.challenge_keep_months} maanden na de maand van inzending. Van winnaars bewaren we ze zolang we het filmpje laten zien. Meer staat in onze <a href="/privacy">privacyverklaring</a>.</li>
<li><b>Overig.</b> We mogen de challenge aanpassen of stoppen als dat nodig is; dat melden we op deze pagina. Bij misbruik of fraude kunnen we een deelnemer uitsluiten. Vragen? Mail naar <a href="mailto:${s.contact_email}">${s.contact_email}</a>.</li>
</ol>
</div></section>`;
}

const PRIVACY = `<h2>#GingerGoldChallenge</h2>
    <p>Doe je mee aan de challenge, dan gebruiken we je naam, e-mailadres, eventueel je Instagram- of TikTok-naam en je filmpje om de winnaars te kiezen, ze te mailen en (met jouw toestemming) het filmpje te laten zien. Filmpjes en gegevens van inzendingen die niet winnen, verwijderen we 3 maanden na de maand van inzending. Je kunt je toestemming altijd intrekken via e-mail.</p>`;

module.exports = { page, thanks, terms, featuredBlock, PRIVACY };

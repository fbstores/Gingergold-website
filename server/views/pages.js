// Klantpagina's (inhoud). Teksten volgen docs/websiteplan.md: geen gezondheidsclaims, geen "biologisch".
const { html, raw, euro } = require('../lib/html');
const T = require('../lib/time');
const settings = require('../lib/settings');
const delivery = require('../lib/delivery');
const pricing = require('../lib/pricing');
const { bottle, heroPhoto, naturePhoto } = require('./bottle');
const CH = require('../lib/challenge');
const { featuredBlock } = require('./challenge');

function nextDeliveryBox() {
  const b = delivery.bannerInfo();
  if (b.status === 'prelaunch' && !b.orderingOpen) return html`<div class="next-delivery"><span class="dot"></span><span>We starten op <b>${T.nice(b.firstDate)}</b> en versturen dan meteen de eerste flessen. Zet je op de wachtlijst, dan hoor je het als eerste.</span></div>`;
  if (!b.next.date) return html`<div class="next-delivery"><span class="dot"></span><span>Op dit moment zijn alle leverdagen vol.</span></div>`;
  return html`<div class="next-delivery"><span class="dot"></span><span>${b.next.soldOut ? html`${T.nice(b.next.soldOut)} is uitverkocht. ` : ''}Volgende verzenddag: <b>${T.nice(b.next.date)}</b>.<br>Bestel vóór ${b.next.cutoff}.</span></div>`;
}

function fromPrice(kind) {
  const p = pricing.products().find((x) => x.kind === kind);
  return p ? p.tiers[0].price : 0;
}

function waitlistForm(req, { title = 'Laat me weten wanneer jullie leveren', kind = 'levering' } = {}) {
  return html`<form class="form" method="post" action="/wachtlijst" style="max-width:520px;margin:0 auto">
    <input type="hidden" name="_csrf" value="${req.session.csrf}"><input type="hidden" name="kind" value="${kind}">
    <h3 class="center">${title}</h3>
    <div class="two">
      <label class="f">Voornaam <span class="opt">(mag leeg)</span><input type="text" name="first_name" autocomplete="given-name"></label>
      <label class="f">E-mailadres<input type="email" name="email" required autocomplete="email"></label>
    </div>
    <label class="check"><input type="checkbox" name="consent" value="1" required> <span>Ja, mail me wanneer Ginger Gold levert. Je kunt je altijd weer afmelden.</span></label>
    <button class="btn" type="submit">Zet me op de lijst</button>
  </form>`;
}

// Trustpilot (Frank 9 dec): eigen blok in de huisstijl, zonder script van buiten (sneller, geen cookies).
function trustpilotSection() {
  const d = settings.get('trustpilot_domain') || 'gingergold.nl';
  const star = (fill) => raw(`<svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true"><rect width="24" height="24" rx="2" fill="${fill}"/><path d="M12 4.5l2.2 5.1 5.5.4-4.2 3.6 1.3 5.4L12 16.1 7.2 19l1.3-5.4L4.3 10l5.5-.4z" fill="#fff"/></svg>`);
  return html`<section class="section black">
  <div class="wrap narrow center">
    <p class="eyebrow">Reviews</p>
    <h2>Wat vind jij van <span class="gold">Ginger Gold?</span></h2>
    <p class="tp-stars" aria-hidden="true">${[1, 2, 3, 4, 5].map(() => star('#00b67a'))}</p>
    <p class="muted">We zijn net begonnen en verzamelen onze eerste reviews op Trustpilot. Heb je Ginger Gold geproefd? Laat weten wat je ervan vindt. Na elke bestelling krijg je ook een uitnodiging per mail.</p>
    <div class="actions" style="justify-content:center">
      <a class="btn" href="https://nl.trustpilot.com/evaluate/${d}" target="_blank" rel="noopener">Schrijf een review</a>
      <a class="btn ghost" href="https://nl.trustpilot.com/review/${d}" target="_blank" rel="noopener">Bekijk reviews op Trustpilot</a>
    </div>
  </div>
</section>`;
}

function home(req) {
  const b = delivery.bannerInfo();
  return html`
<section class="hero hero-full">
  ${heroPhoto()}<div class="hero-shade" aria-hidden="true"></div>
  <div class="wrap hero-inner">
    <div>
      <p class="eyebrow">Ginger Gold · gembersap met citroen</p>
      <h1>De <span class="gold">sterkste</span> gembersap van Nederland</h1>
      <p class="tagline">Puur. Alleen gember &amp; citroen. Verder niets!</p>
      <div class="actions">
        ${b.orderingOpen ? html`<a class="btn" href="/bestellen">Bestel nu</a>` : html`<a class="btn" href="#wachtlijst">Zet me op de wachtlijst</a>`}
        <a class="btn ghost" href="/abonnement">Abonnement</a>
      </div>
    </div>
  </div>
</section>
<section class="hero-strip">
  <div class="wrap hero-strip-in">
    <div class="ratio" aria-label="90 procent gember, 10 procent citroen">
      <div class="ratio-bar" aria-hidden="true"><span></span><span></span></div>
      <div class="ratio-legend" aria-hidden="true"><span>90% gember</span><span>10% citroen</span></div>
    </div>
    <ul class="facts"><li>Rauw geperst</li><li>Niet verhit</li><li>Megasterk</li><li>In glas</li></ul>
    ${nextDeliveryBox()}
  </div>
</section>

<section class="section black">
  <div class="wrap grid2">
    <div>
      <p class="eyebrow">De eerste slok</p>
      <h2>Je bent gewaarschuwd.</h2>
      <p>Geen water, geen suiker, geen appelsap om het zachter te maken. Alleen vers geperste gember en hele citroenen, schil en al. Dat proef je meteen.</p>
      <p class="muted">Ginger Gold is niet voor iedereen. Het is voor mensen die van écht pittig houden.</p>
      ${settings.get('challenge_open') ? html`<p><a class="btn ghost" href="/challenge">Durf jij het? Doe mee aan de #GingerGoldChallenge</a></p>` : ''}
    </div>
    ${CH.featured() ? featuredBlock(CH.featured()) : html`<div class="video-ph" role="img" aria-label="Plek voor het filmpje">
      <div><span class="placeholder-note">Plek voor filmpje</span><br>Hier komt het filmpje van mensen<br>die schrikken van de eerste slok.</div>
    </div>`}
  </div>
</section>

<section class="section">
  <div class="wrap">
    <p class="eyebrow center">Zo drink je Ginger Gold</p>
    <h2 class="center" style="max-width:20em;margin:0 auto 40px">Niet achteroverslaan. <span class="gold">Nippen, zoals een goede whisky.</span></h2>
    <div class="grid3">
      <div class="feature"><div class="num gold">01</div><h3>Goed schudden</h3><p class="muted">Er zit vruchtvlees en zetmeel van de gember in, en dat zakt naar de bodem. Dat hoort zo. Even schudden en alles zit weer door elkaar.</p></div>
      <div class="feature"><div class="num gold">02</div><h3>Klein glaasje</h3><p class="muted">Schenk een bodempje in. Puur, of met wat water, in je thee of door een smoothie.</p></div>
      <div class="feature"><div class="num gold">03</div><h3>Rustig nippen</h3><p class="muted">Neem de tijd. Eerst de citroen, dan komt het vuur van de gember. Proost.</p></div>
    </div>
  </div>
</section>

<hr class="rule">

<section class="section deep" id="producten">
  <div class="wrap">
    <p class="eyebrow center">Assortiment</p>
    <h2 class="center">Fles of shot</h2>
    <p class="center muted" style="max-width:36em;margin:0 auto 40px">Glazen flessen met een gouden dop. Hoe meer je bestelt, hoe lager de prijs per stuk. Met een abonnement krijg je er nog eens 10% korting bij.</p>
    <div class="products">
      <div class="product">
        <div class="pic">${bottle('fles')}</div>
        <div>
          <h3>Fles 300 ml</h3>
          <p class="price">${euro(fromPrice('fles'))} <small>per fles, vanaf 3 stuks goedkoper</small></p>
          <p class="muted">Voor thuis, in de koelkast. Om rustig van te nippen.</p>
          <a class="btn small" href="/bestellen">Bestellen</a>
        </div>
      </div>
      <div class="product">
        <div class="pic">${bottle('shot')}</div>
        <div>
          <h3>Shot 30 ml</h3>
          <p class="price">${euro(fromPrice('shot'))} <small>per shot, vanaf 3 stuks</small></p>
          <p class="muted">Klein flesje voor in je tas, op kantoor of in de sportschool.</p>
          <a class="btn small" href="/bestellen">Bestellen</a>
        </div>
      </div>
    </div>
  </div>
</section>

<section class="section patterned">
  <div class="wrap grid2">
    <div>
      <p class="eyebrow">Abonnement</p>
      <h2>Altijd vers in huis. <span class="gold">Nergens aan vast.</span></h2>
      <p>Kies je flessen en shots, kies hoe vaak (elke week tot elke 4 weken) en je krijgt 10% extra korting. Overslaan, verschuiven, pauzeren of opzeggen doe je zelf, met één klik. Geen mailtjes, geen telefoontjes, geen minimale looptijd.</p>
      <a class="btn" href="/abonnement">Stel je abonnement samen</a>
    </div>
    <div class="card black">
      <ul style="margin:0;padding-left:20px;line-height:2.1">
        <li>10% extra korting op elke levering</li>
        <li>Elke 1, 2, 3 of 4 weken</li>
        <li>Levering overslaan met één klik</li>
        <li>Vakantiestand: pauzeren van datum tot datum</li>
        <li>Direct en kosteloos opzeggen</li>
      </ul>
    </div>
  </div>
</section>

<section class="section green2">
  <div class="wrap grid2 story-photo">
    <div>${naturePhoto()}</div>
    <div>
      <p class="eyebrow">Ons verhaal</p>
      <h2>"Lekker, maar waar is de kracht?"</h2>
      <p>Dat dacht Frank elke keer als hij gembersap kocht. Dus ging hij zelf persen. Veel sterker, veel lekkerder, en een kleur als goud. Zo kwam de naam Ginger Gold.</p>
      <p class="muted">Alleen gember en citroen. Verder niets.</p>
      <a class="btn ghost" href="/ons-verhaal">Lees het hele verhaal</a>
    </div>
  </div>
</section>

${settings.get('trustpilot_site') ? trustpilotSection() : ''}

<section class="section" id="wachtlijst">
  <div class="wrap">
    ${waitlistForm(req, { title: b.status === 'open' ? 'Blijf op de hoogte' : 'Laat me weten wanneer jullie leveren' })}
  </div>
</section>`;
}

module.exports = { home, nextDeliveryBox, waitlistForm };

// 20 voorbeeldmails in de inbox, zodat Frank kan zien hoe het werkt (9 dec 2026).
// Afzenders zijn @example.com en source = 'voorbeeld': antwoorden worden nooit echt verstuurd.
// Wegdoen: knop "Voorbeeldmails verwijderen" in de inbox (of verwijder()).
const db = require('./db');
const settings = require('./settings');
require('./inbox'); // tabellen

const MAILS = [
  // [naam, onderwerp, tekst, minuten geleden, status: o=open ongelezen, g=open gelezen, b=beantwoord, antwoord]
  ['Anna de Vries', 'Hoe lang is een fles houdbaar?', 'Hoi, ik wil graag een paar flessen bestellen maar hoe lang kan ik ze bewaren in de koelkast?\n\nGroetjes, Anna', 12, 'o'],
  ['Piet Jansen', 'Bezorgen jullie ook in Amersfoort?', 'Goedemiddag,\n\nIk woon in Amersfoort. Kunnen jullie daar ook bezorgen en op welke dag?\n\nMvg Piet Jansen', 25, 'o'],
  ['Sanne Bakker', 'Abonnement een maand pauzeren', 'Hallo,\n\nIk ga in januari op vakantie. Kan ik mijn abonnement een maand op pauze zetten?\n\nSanne', 41, 'o'],
  ['Kees Visser', 'Cadeauverpakking mogelijk?', 'Hoi! Ik wil een fles cadeau geven aan mijn zus. Kunnen jullie hem als cadeau inpakken met een kaartje?\n\nKees', 58, 'o'],
  ['Fatima El Amrani', 'Is er suiker toegevoegd?', 'Beste Ginger Gold,\n\nZit er suiker of iets anders in het gembersap? Ik let erg op wat ik eet.\n\nGroet, Fatima', 75, 'o'],
  ['Joost Mulder', 'Fles kapot aangekomen', 'Hallo,\n\nVandaag kwam mijn pakket binnen maar een van de flessen was gebroken. Alles is nat. Wat nu?\n\nJoost Mulder', 96, 'o'],
  ['Lisa van Dijk', 'Kan ik 30 ml flesjes los kopen?', 'Hi, verkopen jullie de kleine flesjes ook los? Ik wil het eerst proberen voordat ik een grote fles neem.\n\nLisa', 130, 'g'],
  ['Mark de Boer', 'Zakelijke bestelling voor kantoor', 'Goedendag,\n\nWij willen voor ons kantoor (25 personen) elke week gembersap. Hebben jullie een zakelijk tarief?\n\nMet vriendelijke groet,\nMark de Boer\nDe Boer Advies', 180, 'g'],
  ['Eva Smit', 'Te sterk?', 'Hoi, ik las dat het supersterk is. Hoe drink ik het het lekkerst? Kan ik het aanlengen met water?\n\nEva', 240, 'g'],
  ['Tom Hendriks', 'Factuur nodig', 'Hallo,\n\nKan ik een factuur krijgen van mijn bestelling van vorige week? Ik wil hem declareren.\n\nTom', 320, 'g'],
  ['Nina Vos', 'Leverdag wijzigen', 'Hoi, mijn abonnement wordt op dinsdag geleverd maar dan ben ik niet thuis. Kan het ook op donderdag?\n\nNina', 410, 'g'],
  ['Ruben Peters', 'Samenwerking sportschool', 'Hallo Frank,\n\nIk heb een sportschool in Hilversum. Zou je gembersap bij ons willen verkopen? Lijkt me een mooie samenwerking.\n\nRuben Peters', 600, 'g'],
  ['Ilse Kok', 'Retourneren', 'Hallo, ik heb per ongeluk twee keer besteld. Kan ik een bestelling terugsturen?\n\nIlse', 760, 'g'],
  ['Daan Willems', 'Wanneer weer op voorraad?', 'Hoi, ik zag dat de grote fles niet te bestellen is. Wanneer kan dat weer?\n\nDaan', 900, 'g'],
  ['Sophie Jacobs', 'Glazen flesjes inleveren?', 'Goedemiddag, kan ik de lege glazen flesjes bij jullie inleveren of hergebruiken jullie die niet?\n\nSophie', 1500, 'g'],
  ['Bram de Groot', 'Openingstijden afhalen', 'Hoi, kan ik ook ergens afhalen in Baarn? Zo ja, wanneer?\n\nBram', 1800, 'b', 'Hoi Bram,\n\nBedankt voor je bericht! Afhalen in Baarn kan, op afspraak. Laat even weten welke dag je wilt komen, dan spreken we een tijd af.'],
  ['Mila Hoekstra', 'Bedankt!', 'Hoi Frank, gisteren mijn eerste fles gekregen. Echt heerlijk, ik drink hem met kleine slokjes zoals jij zei. Top!\n\nMila', 2600, 'b', 'Hoi Mila,\n\nWat leuk om te horen, dank je wel! Geniet ervan.'],
  ['Thijs Bos', 'Betaalmethoden', 'Hallo, kan ik ook met iDEAL betalen?\n\nThijs', 3200, 'b', 'Hoi Thijs,\n\nJa, je kunt straks gewoon met iDEAL betalen. We starten op 6 januari; via de wachtlijst hoor je het als eerste.'],
  ['Emma Meijer', 'Adres wijzigen', 'Hoi, ik ben verhuisd. Kunnen jullie mijn adres aanpassen voor mijn abonnement?\n\nEmma\nNieuw adres: Voorbeeldstraat 1, Baarn', 4300, 'b', 'Hoi Emma,\n\nGefeliciteerd met je nieuwe huis! Ik heb je adres aangepast, je volgende levering komt naar Voorbeeldstraat 1 in Baarn.'],
  ['Lucas van Leeuwen', 'Wachtlijst', 'Hoi, ik heb me op de wachtlijst gezet. Krijg ik een mail als ik kan bestellen?\n\nLucas', 5800, 'b', 'Hoi Lucas,\n\nJa, zodra je kunt bestellen krijg je van ons een mail. Bedankt voor je geduld!'],
];

function run() {
  // Eenmalig (9 dec): oude voorstellen bij voorbeeldmails weggooien, die gingen over "geen echte klant".
  if (!settings.get('inbox_voorbeeld_herdraft')) {
    db.prepare("UPDATE inbox_threads SET draft = NULL, draft_meta = NULL, draft_status = 'geen' WHERE source = 'voorbeeld' AND status = 'open'").run();
    settings.set('inbox_voorbeeld_herdraft', new Date().toISOString());
  }
  if (settings.get('inbox_voorbeeld_gedaan')) return 0;
  const sig = settings.get('inbox_signature') || '';
  const insT = db.prepare(`INSERT INTO inbox_threads (email, name, subject, source, kind, status, unread, last_in_at, last_at, created_at)
    VALUES (?, ?, ?, 'voorbeeld', 'klant', ?, ?, datetime('now', ?), datetime('now', ?), datetime('now', ?))`);
  const insM = db.prepare(`INSERT INTO inbox_messages (thread_id, direction, from_email, from_name, to_email, subject, body_text, message_id, status, created_at, sent_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now', ?), ?)`);
  const tx = db.transaction(() => {
    MAILS.forEach(([name, subject, text, min, st, answer], i) => {
      const email = name.toLowerCase().normalize('NFD').replace(/[^a-z ]/g, '').trim().replace(/\s+/g, '.') + '@example.com';
      const inAt = `-${min} minutes`;
      const lastAt = st === 'b' ? `-${min - 30} minutes` : inAt;
      const t = Number(insT.run(email, name, subject, st === 'b' ? 'beantwoord' : 'open', st === 'o' ? 1 : 0, inAt, lastAt, inAt).lastInsertRowid);
      insM.run(t, 'in', email, name, 'info@gingergold.nl', subject, text, `<voorbeeld-${i}@example.com>`, 'ontvangen', inAt, null);
      if (st === 'b') {
        insM.run(t, 'uit', 'info@gingergold.nl', 'Ginger Gold', email, 'Re: ' + subject, answer + '\n\n' + sig, null, 'verstuurd', lastAt, null);
        db.prepare("UPDATE inbox_messages SET sent_at = created_at WHERE thread_id = ? AND direction = 'uit'").run(t);
      }
    });
    settings.set('inbox_voorbeeld_gedaan', new Date().toISOString());
  });
  tx();
  return MAILS.length;
}

const aantal = () => db.prepare("SELECT COUNT(*) n FROM inbox_threads WHERE source = 'voorbeeld'").get().n;
function verwijder() {
  return db.prepare("DELETE FROM inbox_threads WHERE source = 'voorbeeld'").run().changes;
}

module.exports = { run, aantal, verwijder, MAILS };

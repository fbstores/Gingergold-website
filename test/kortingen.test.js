// Tests voor persoonlijke kortingen: prijsberekening, code/e-mail, en Claude zet korting klaar die bij versturen aangaat.
const test = require('node:test');
const assert = require('node:assert');
const os = require('os'); const path = require('path'); const fs = require('fs');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'gg-korting-'));
process.env.DATABASE_FILE = path.join(tmp, 'test.sqlite');
process.env.INBOX_ATTACH_DIR = path.join(tmp, 'bijlagen');

const db = require('../server/lib/db');
const pricing = require('../server/lib/pricing');
const K = require('../server/lib/kortingen');
const inbox = require('../server/lib/inbox');
const ai = require('../server/lib/inbox-ai');

inbox.setTransport({ sendMail: async (m) => ({ messageId: m.messageId }) });
let next = null; const calls = [];
ai.setClient({ beta: { messages: { create: async (req) => { calls.push(req); return { model: 'test', stop_reason: 'end_turn', usage: {}, content: [{ type: 'text', text: JSON.stringify(next) }] }; } } } });
const [fles] = pricing.products();

test('korting vanaf een bedrag: eronder niet, erboven wel, op de stukprijs', () => {
  const k = K.create({ email: 'a@b.nl', percent: 30, minCents: 25000 });
  const klein = pricing.quote([{ product_id: fles.id, qty: 2 }], { korting: k });
  assert.strictEqual(klein.korting, null);
  assert.ok(klein.korting_open.short_cents > 0);
  const veel = pricing.quote([{ product_id: fles.id, qty: 30 }]);
  const met = pricing.quote([{ product_id: fles.id, qty: 30 }], { korting: k });
  assert.ok(met.korting.cents > 0);
  // Staffel (20%) + 30% zou 44% zijn: begrensd op 40% van de normale prijs.
  assert.strictEqual(met.lines[0].unit_cents, Math.ceil(fles.tiers[0].price * 0.6));
  assert.ok(met.korting.capped);
  const k10 = K.create({ percent: 10 });
  const tien = pricing.quote([{ product_id: fles.id, qty: 1 }], { korting: k10 });
  assert.strictEqual(tien.lines[0].unit_cents, Math.round(fles.tiers[0].price * 0.9));
  assert.ok(!tien.korting.capped);
  assert.strictEqual(met.subtotal_cents, veel.subtotal_cents - met.korting.cents);
});

test('pick: code van een ander e-mailadres werkt niet, eigen e-mailadres wel vanzelf', () => {
  const k = K.create({ code: 'SANNE30', email: 'sanne@x.nl', percent: 30 });
  assert.strictEqual(K.pick({ code: 'sanne30', email: 'ander@x.nl' }), null);
  assert.strictEqual(K.pick({ code: '', email: 'Sanne@x.nl' }).id, k.id);
  assert.strictEqual(K.pick({ code: 'SANNE30' }).id, k.id);
  K.used(k.id); K.used(k.id);
  const een = K.create({ code: 'EENKEER', percent: 10, maxUses: 1 }); K.used(een.id);
  assert.strictEqual(K.byCode('EENKEER'), null, 'opgebruikt');
});

test('Claude zet korting klaar als concept; alleen op Franks opmerking; code in de tekst', async () => {
  const a = inbox.storeIncoming({ from: 'piet@klant.nl', name: 'Piet Jansen', subject: 'Grote bestelling', text: 'Krijg ik korting bij 40 flessen?', messageId: '<k1@x>' });
  next = { reply: 'Hoi Piet,\n\nJe krijgt 30% vanaf €250 met code {KORTINGSCODE}.', topic: 'korting', question_summary: 'Korting?', match: 'nieuw', knowledge_id: null, needs_frank: false, reason: 'x', korting_percent: 30, korting_min_eur: 250, korting_keer: null };
  // Zonder opmerking van Frank: geen korting, ook al zegt Claude er een.
  let m = await ai.draft(a.threadId);
  assert.strictEqual(m.korting_id, null);
  assert.match(m.reply, /\[VUL IN/);
  m = await ai.draft(a.threadId, { instruction: 'geef hem 30% vanaf 250 euro' });
  const k = K.get(m.korting_id);
  assert.strictEqual(k.status, 'concept'); assert.strictEqual(k.email, 'piet@klant.nl'); assert.strictEqual(k.min_cents, 25000); assert.strictEqual(k.max_uses, null, 'standaard altijd');
  assert.ok(m.reply.includes(k.code)); assert.ok(/^PIET\d{3}$/.test(k.code));
  assert.strictEqual(K.pick({ email: 'piet@klant.nl' }), null, 'concept geldt nog niet');
  // Opnieuw laten schrijven: oude concept-korting verdwijnt.
  const m2 = await ai.draft(a.threadId, { instruction: 'geef hem 30% vanaf 250 euro' });
  assert.strictEqual(K.get(k.id), undefined);
  K.setStatus(m2.korting_id, 'actief');
  assert.strictEqual(K.pick({ email: 'piet@klant.nl' }).id, m2.korting_id);
});

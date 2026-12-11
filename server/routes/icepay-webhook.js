// ICEPAY meldt hier elke statuswijziging van een betaling (ook als de klant de bedankpagina niet meer opent).
// We vertrouwen alleen meldingen met een geldige handtekening en vragen de status daarna nog eens zelf op bij ICEPAY.
const express = require('express');
const db = require('../lib/db');
const payments = require('../lib/payments');
const orders = require('../lib/orders');
const subscriptions = require('../lib/subscriptions');
const r = express.Router();

r.post('/', async (req, res) => {
  if (!payments.icepayOn()) return res.status(400).send('niet ingesteld');
  const raw = Buffer.isBuffer(req.body) ? req.body : Buffer.from('');
  if (!payments.icepayVerify(raw, req.get('ICEPAY-Signature'))) return res.status(401).send('ongeldige handtekening');
  let body;
  try { body = JSON.parse(raw.toString('utf8')); } catch { return res.status(400).send('ongeldige inhoud'); }
  if (!body || typeof body.key !== 'string' || !body.key.startsWith('pi-')) return res.status(400).send('ongeldige inhoud');
  const eventId = `icepay:${body.key}:${body.status}:${body.updatedAt || ''}:${(body.refunds || []).length}`;
  if (db.prepare('SELECT 1 FROM stripe_events WHERE id = ?').get(eventId)) return res.json({ ok: true });
  try {
    if (body.status === 'completed') {
      // Normaal via de opgeslagen betaalsleutel; betaalde de klant een eerdere poging (oude betaallink), dan via het bestelnummer.
      const o = db.prepare('SELECT * FROM orders WHERE stripe_session_id = ? OR stripe_payment_intent = ? ORDER BY id DESC LIMIT 1').get(body.key, body.key)
        || (typeof body.reference === 'string' ? db.prepare('SELECT * FROM orders WHERE number = ?').get(body.reference) : null);
      if (!o) console.warn('ICEPAY-webhook: geen bestelling bij', body.key, body.reference);
      else if (o.status === 'open' || o.status === 'mislukt') {
        // Zelf nog even nakijken (bron van waarheid is de API, niet de melding).
        const d = await payments.sessionDetails(body.key);
        if (d.paid && d.amount === o.total_cents && d.reference === o.number) subscriptions.afterPayment(o, { paymentIntent: d.paymentIntent, method: d.method, label: d.label });
        else if (d.paid) console.warn('ICEPAY-webhook: bedrag wijkt af', body.key, d.amount, o.total_cents);
      } else if (o.status === 'geannuleerd' && !String(o.notes || '').includes(body.key)) {
        db.prepare('UPDATE orders SET notes = COALESCE(notes || char(10), \'\') || ? WHERE id = ?').run(`LET OP: geannuleerd, maar later toch betaald via ICEPAY (${body.key}). Terugbetalen of alsnog leveren.`, o.id);
      }
    }
    db.prepare('INSERT OR IGNORE INTO stripe_events (id, type) VALUES (?, ?)').run(eventId, 'icepay.' + body.status);
  } catch (e) {
    console.error('ICEPAY-webhook-fout', e);
    return res.status(500).send('later opnieuw'); // ICEPAY probeert het dan opnieuw
  }
  res.json({ ok: true });
});
module.exports = r;

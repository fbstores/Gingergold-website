// Stripe meldt hier betalingen (ook als de klant de bedankpagina niet meer opent).
const express = require('express');
const db = require('../lib/db');
const payments = require('../lib/payments');
const orders = require('../lib/orders');
const subscriptions = require('../lib/subscriptions');
const r = express.Router();
r.post('/', async (req, res) => {
  if (!payments.stripe || !process.env.STRIPE_WEBHOOK_SECRET) return res.status(400).send('niet ingesteld');
  let event;
  try { event = payments.webhookEvent(req.body, req.headers['stripe-signature']); } catch (e) { return res.status(400).send('ongeldige handtekening'); }
  if (db.prepare('SELECT 1 FROM stripe_events WHERE id = ?').get(event.id)) return res.json({ ok: true });
  db.prepare('INSERT INTO stripe_events (id, type) VALUES (?, ?)').run(event.id, event.type);
  try {
    const obj = event.data.object;
    if (event.type === 'checkout.session.completed' && obj.payment_status === 'paid') {
      const o = orders.get(Number(obj.metadata.order_id));
      if (o && o.status === 'open') {
        const d = await payments.sessionDetails(obj.id);
        subscriptions.afterPayment(o, { paymentIntent: d.paymentIntent, method: d.method, reusable: d.reusable, label: d.label, stripeCustomer: d.customer });
      }
    }
    if (event.type === 'payment_intent.payment_failed' && obj.metadata && obj.metadata.order_id) {
      const o = orders.get(Number(obj.metadata.order_id));
      if (o && o.type === 'abonnement') subscriptions.paymentFailed(o.id, (obj.last_payment_error && obj.last_payment_error.message) || 'onbekend');
    }
  } catch (e) { console.error('Webhook-fout', e); }
  res.json({ ok: true });
});
module.exports = r;

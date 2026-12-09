// Stripe-koppeling. Zonder STRIPE_SECRET_KEY draait de site in "demo-betaling": je ziet een
// nep-betaalpagina, zodat alles getest kan worden zonder echt geld en zonder sleutels.
const crypto = require('crypto');
const key = process.env.STRIPE_SECRET_KEY || '';
const stripe = key ? require('stripe')(key) : null;
// Nagebootst betalen mag alleen buiten productie, of als DEMO_PAYMENTS=1 expliciet in .env staat.
// Zonder sleutel en zonder die instelling staat betalen 'uit': dan kan niemand bestellen.
const demoAllowed = process.env.DEMO_PAYMENTS === '1' || (process.env.NODE_ENV !== 'production' && process.env.DEMO_PAYMENTS !== '0');
// Testmodus (ingelogde beheerder) geeft ook zonder sleutel een nagebootste betaling.
const testmode = require('./testmode');
const modeNow = () => (key ? (key.startsWith('sk_live') ? 'live' : 'test') : demoAllowed || testmode.on() ? 'demo' : 'uit');

function baseUrl(req) {
  return process.env.BASE_URL || `${req.protocol}://${req.get('host')}`;
}

// Losse bestelling of eerste abonnementslevering afrekenen.
async function checkout(req, order, lines, { saveForLater = false, customer = null } = {}) {
  if (modeNow() === 'uit') throw new Error('Betalen staat uit (geen betaalprovider gekoppeld).');
  const token = crypto.randomBytes(16).toString('hex');
  if (!stripe) return { url: `/betalen/demo/${order.id}?t=${token}`, token };
  const items = lines.filter((l) => l.unit_cents > 0).map((l) => ({
    quantity: l.qty,
    price_data: { currency: 'eur', unit_amount: l.unit_cents, product_data: { name: 'GingerGold – ' + l.name } },
  }));
  if (order.shipping_cents) items.push({ quantity: 1, price_data: { currency: 'eur', unit_amount: order.shipping_cents, product_data: { name: 'Verzendkosten' } } });
  const params = {
    mode: 'payment', line_items: items, locale: 'nl',
    client_reference_id: String(order.id), metadata: { order_id: String(order.id) },
    success_url: `${baseUrl(req)}/bedankt?order=${order.id}&t=${token}&session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${baseUrl(req)}/afrekenen?geannuleerd=1`,
    payment_intent_data: { metadata: { order_id: String(order.id) }, statement_descriptor_suffix: 'GINGER GOLD' },
  };
  if (customer && customer.stripe_customer_id) params.customer = customer.stripe_customer_id;
  else params.customer_email = order.email;
  if (saveForLater) {
    params.payment_intent_data.setup_future_usage = 'off_session';
    if (!params.customer) { delete params.customer_email; params.customer_creation = 'always'; }
  }
  const s = await stripe.checkout.sessions.create(params);
  return { url: s.url, token, sessionId: s.id };
}

// Na betaling: kijk bij Stripe wat er betaald is en welke betaalmethode we later mogen gebruiken.
async function sessionDetails(sessionId) {
  const s = await stripe.checkout.sessions.retrieve(sessionId, { expand: ['payment_intent.latest_charge'] });
  const pi = s.payment_intent;
  const charge = pi && pi.latest_charge;
  const details = charge && charge.payment_method_details;
  let reusable = pi && pi.payment_method;
  let label = details ? details.type : null;
  if (details && details.ideal && details.ideal.generated_sepa_debit) { reusable = details.ideal.generated_sepa_debit; label = 'iDEAL → SEPA-incasso'; }
  if (details && details.card) label = `${details.card.brand} •••• ${details.card.last4}`;
  return { paid: s.payment_status === 'paid', paymentIntent: pi && pi.id, customer: s.customer, reusable, label, method: details ? details.type : null };
}

// Abonnementslevering automatisch afschrijven.
async function chargeSaved({ customerId, paymentMethod, amount, orderId, description }) {
  if (!stripe && String(paymentMethod || '').startsWith('demo')) return { status: 'succeeded', id: 'demo_' + orderId };
  if (modeNow() === 'uit') throw new Error('Betalen staat uit (geen betaalprovider gekoppeld).');
  if (!stripe) return { status: 'succeeded', id: 'demo_' + orderId };
  const pi = await stripe.paymentIntents.create({
    amount, currency: 'eur', customer: customerId, payment_method: paymentMethod, off_session: true, confirm: true,
    description, metadata: { order_id: String(orderId) }, statement_descriptor_suffix: 'GINGER GOLD',
  });
  return { status: pi.status, id: pi.id };
}

async function refund(paymentIntent, amount) {
  if (!stripe || !paymentIntent || paymentIntent.startsWith('demo')) return { id: 'demo_refund' };
  return stripe.refunds.create({ payment_intent: paymentIntent, amount });
}

function webhookEvent(rawBody, signature) {
  return stripe.webhooks.constructEvent(rawBody, signature, process.env.STRIPE_WEBHOOK_SECRET);
}

module.exports = { stripe, checkout, sessionDetails, chargeSaved, refund, webhookEvent,
  get mode() { return modeNow(); }, get available() { return modeNow() !== 'uit'; } };

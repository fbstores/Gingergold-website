// Betalen. Twee mogelijke betaalproviders: ICEPAY (gekozen 11 dec 2026) en Stripe (geblokkeerd, code blijft staan).
// Zonder provider draait de site in "demo-betaling" (alleen buiten productie of in de testmodus van de beheerder):
// een nep-betaalpagina, zodat alles getest kan worden zonder echt geld en zonder sleutels.
const crypto = require('crypto');
const settings = require('./settings');
const testmode = require('./testmode');

// ---- Stripe ----
const key = process.env.STRIPE_SECRET_KEY || '';
const stripe = key ? require('stripe')(key) : null;

// ---- ICEPAY ----
// Sleutels uit .env (ICEPAY_MERCHANT_ID / ICEPAY_MERCHANT_SECRET) of, als die leeg zijn, uit Admin › Instellingen › Betalen.
// Of het merchant-account in test- of live-stand staat, stel je in het ICEPAY Portal in; hier zet Frank "live" aan als het echt is.
const ICEPAY_API = process.env.ICEPAY_API_URL || 'https://checkout.icepay.com/api';
function icepayConfig() {
  return {
    id: process.env.ICEPAY_MERCHANT_ID || settings.get('icepay_merchant_id') || '',
    secret: process.env.ICEPAY_MERCHANT_SECRET || settings.get('icepay_merchant_secret') || '',
    live: !!settings.get('icepay_live'),
  };
}
const icepayOn = () => { const c = icepayConfig(); return !!(c.id && c.secret); };

// Nagebootst betalen mag alleen buiten productie, of als DEMO_PAYMENTS=1 expliciet in .env staat.
const demoAllowed = process.env.DEMO_PAYMENTS === '1' || (process.env.NODE_ENV !== 'production' && process.env.DEMO_PAYMENTS !== '0');

function provider() { return stripe ? 'stripe' : icepayOn() ? 'icepay' : null; }
function providerMode() {
  if (stripe) return key.startsWith('sk_live') ? 'live' : 'test';
  if (icepayOn()) return icepayConfig().live ? 'live' : 'test';
  return null;
}
// 'live' | 'test' (echte provider, testomgeving) | 'demo' (nagebootst) | 'uit' (niemand kan betalen)
function modeNow() {
  if (useDemo()) return 'demo';
  return providerMode() || 'uit';
}
// Nepbetaling: geen provider (en demo mag), of beheerder in testmodus terwijl de provider LIVE staat (nooit echt geld bij testen).
function useDemo() {
  if (!provider()) return demoAllowed || testmode.on();
  return testmode.on() && providerMode() === 'live';
}

function baseUrl(req) {
  return process.env.BASE_URL || `${req.protocol}://${req.get('host')}`;
}

async function icepay(method, path, body) {
  const c = icepayConfig();
  const res = await fetch(ICEPAY_API + path, {
    method,
    headers: { Authorization: 'Basic ' + Buffer.from(`${c.id}:${c.secret}`).toString('base64'), 'Content-Type': 'application/json', Accept: 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(20000),
  });
  const text = await res.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { /* geen JSON */ }
  if (!res.ok) {
    const msg = (data && (data.message || data.error || (data.errors && JSON.stringify(data.errors)))) || text.slice(0, 200) || res.statusText;
    const e = new Error(`ICEPAY ${res.status}: ${msg}`); e.status = res.status; throw e;
  }
  return data;
}

const METHOD_LABELS = { ideal: 'iDEAL', card: 'creditcard', bancontact: 'Bancontact', paypal: 'PayPal', eps: 'EPS', onlineueberweisen: 'Online Überweisen', paybybank: 'Pay by Bank', directdebit: 'SEPA-incasso', wiretransfer: 'overboeking' };
function icepayDetails(p) {
  const type = p && p.paymentMethod && p.paymentMethod.type;
  return { paid: !!p && p.status === 'completed', status: p && p.status, paymentIntent: p && p.key, customer: null, reusable: null,
    method: METHOD_LABELS[type] || type || 'ICEPAY', label: METHOD_LABELS[type] || type || 'ICEPAY', isTest: !!(p && p.isTest), reference: p && p.reference, amount: p && p.amount && p.amount.value };
}

// Losse bestelling of eerste abonnementslevering afrekenen.
async function checkout(req, order, lines, { saveForLater = false, customer = null } = {}) {
  if (modeNow() === 'uit') throw new Error('Betalen staat uit (geen betaalprovider gekoppeld).');
  const token = crypto.randomBytes(16).toString('hex');
  if (useDemo()) return { url: `/betalen/demo/${order.id}?t=${token}`, token };
  if (provider() === 'icepay') {
    if (saveForLater && !recurring()) throw new Error('Abonnementen kunnen nog niet via ICEPAY (automatisch afschrijven is nog niet aangezet).');
    const p = await icepay('POST', '/payments', {
      reference: order.number,
      description: `Ginger Gold bestelling ${order.number}`,
      amount: { value: order.total_cents, currency: 'eur' },
      redirectUrl: `${baseUrl(req)}/bedankt?order=${order.id}&t=${token}`,
      webhookUrl: `${baseUrl(req)}/icepay/webhook`,
      customer: { email: order.email },
      expireAfter: 120,
      meta: { redirectBackToMerchant: true }, // na betalen meteen terug naar onze bedankpagina (portal staat op 'ICEPAY Checkout Page')
    });
    return { url: p.links.checkout, token, sessionId: p.key };
  }
  const items = lines.filter((l) => l.unit_cents > 0).map((l) => ({
    quantity: l.qty,
    price_data: { currency: 'eur', unit_amount: l.unit_cents, product_data: { name: 'Ginger Gold – ' + l.name } },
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

// Na betaling: kijk bij de provider wat er betaald is (en bij Stripe welke betaalmethode we later mogen gebruiken).
async function sessionDetails(sessionId) {
  if (String(sessionId).startsWith('pi-')) return icepayDetails(await icepay('GET', '/payments/' + encodeURIComponent(sessionId)));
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
// Kan deze betaling bij de provider nagevraagd worden? (Stripe-sessie of ICEPAY-betaling)
function canLookup(sessionId) {
  if (!sessionId) return false;
  if (String(sessionId).startsWith('pi-')) return icepayOn();
  return !!stripe && String(sessionId).startsWith('cs_');
}

// Automatisch afschrijven (abonnementen). ICEPAY: pas als ICEPAY terugkerende incasso via de API heeft aangezet.
function recurring() { return provider() === 'stripe' || (provider() === 'icepay' && !!settings.get('icepay_recurring')) || useDemo(); }

// Abonnementslevering automatisch afschrijven.
async function chargeSaved({ customerId, paymentMethod, amount, orderId, description }) {
  if (String(paymentMethod || '').startsWith('demo')) return { status: 'succeeded', id: 'demo_' + orderId };
  if (modeNow() === 'uit') throw new Error('Betalen staat uit (geen betaalprovider gekoppeld).');
  if (useDemo()) return { status: 'succeeded', id: 'demo_' + orderId };
  if (provider() === 'icepay') throw new Error('Automatisch afschrijven via ICEPAY is nog niet beschikbaar.');
  const pi = await stripe.paymentIntents.create({
    amount, currency: 'eur', customer: customerId, payment_method: paymentMethod, off_session: true, confirm: true,
    description, metadata: { order_id: String(orderId) }, statement_descriptor_suffix: 'GINGER GOLD',
  });
  return { status: pi.status, id: pi.id };
}

async function refund(paymentIntent, amount, reference = 'terugbetaling') {
  if (!paymentIntent || paymentIntent.startsWith('demo')) return { id: 'demo_refund' };
  if (paymentIntent.startsWith('pi-')) {
    if (!icepayOn()) throw new Error('ICEPAY is niet (meer) gekoppeld; terugbetalen kan nu niet automatisch.');
    const r = await icepay('POST', `/payments/${encodeURIComponent(paymentIntent)}/refund`, { reference, amount: { value: amount } });
    return { id: r.key, status: r.status };
  }
  if (!stripe) return { id: 'demo_refund' };
  return stripe.refunds.create({ payment_intent: paymentIntent, amount });
}

function webhookEvent(rawBody, signature) {
  return stripe.webhooks.constructEvent(rawBody, signature, process.env.STRIPE_WEBHOOK_SECRET);
}

// ICEPAY-webhook: handtekening = base64(HMAC-SHA256(ruwe body, merchant secret)) in de header ICEPAY-Signature.
function icepayVerify(rawBody, signature) {
  const secret = icepayConfig().secret;
  if (!secret || !signature) return false;
  const expected = crypto.createHmac('sha256', secret).update(rawBody).digest();
  let given;
  try { given = Buffer.from(String(signature), 'base64'); } catch { return false; }
  return given.length === expected.length && crypto.timingSafeEqual(given, expected);
}

// Even proberen of de sleutels werken (Admin › Instellingen › Betalen › Testen).
async function icepayTest() {
  const methods = await icepay('GET', '/payments/methods');
  const list = Array.isArray(methods) ? methods : (methods && (methods.data || methods.methods)) || [];
  return list.map((m) => m.description || m.id || m);
}

module.exports = { stripe, checkout, sessionDetails, canLookup, chargeSaved, refund, webhookEvent,
  icepayConfig, icepayOn, icepayVerify, icepayDetails, icepayTest, METHOD_LABELS,
  get provider() { return provider(); }, get recurring() { return recurring(); },
  get mode() { return modeNow(); }, get available() { return modeNow() !== 'uit'; } };

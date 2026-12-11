// Webhook van Meta voor WhatsApp (zie lib/whatsapp.js). GET = Meta controleert de koppeling, POST = nieuwe berichten.
const express = require('express');
const wa = require('../lib/whatsapp');

const r = express.Router();

r.get('/', (req, res) => {
  const q = req.query;
  if (q['hub.mode'] === 'subscribe' && q['hub.verify_token'] && q['hub.verify_token'] === wa.config().verifyToken) return res.type('text/plain').send(String(q['hub.challenge'] || ''));
  res.sendStatus(403);
});

r.post('/', (req, res) => {
  const raw = Buffer.isBuffer(req.body) ? req.body : Buffer.from('');
  if (!wa.validSignature(raw, req.get('x-hub-signature-256'))) return res.sendStatus(401);
  let body;
  try { body = JSON.parse(raw.toString('utf8')); } catch { return res.sendStatus(400); }
  // Meta wil snel een 200; daarna rustig verwerken (voorstel van Claude, melding op de telefoon).
  let stored = [];
  try { stored = wa.handleWebhook(body); } catch (e) { console.error('WhatsApp: opslaan mislukt', e); }
  res.sendStatus(200);
  const worker = require('../lib/inbox-worker');
  for (const s of stored) worker.handle(s).catch((e) => console.error('WhatsApp: verwerken mislukt', e));
});

module.exports = r;

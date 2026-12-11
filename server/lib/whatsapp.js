// WhatsApp in de inbox (Frank 11 dec 2026): berichten via de officiële WhatsApp Business Platform (Cloud API van Meta).
// Klanten appen het GingerGold-nummer, Meta stuurt het bericht naar /whatsapp/webhook, het komt in de admin-inbox
// en Claude zet een antwoord klaar. Frank verstuurt; dat gaat via de Graph API terug naar de klant.
// Regels van Meta: vrij antwoorden kan alleen binnen 24 uur na het laatste bericht van de klant.
// Sinds 1 okt 2026 kost elk antwoord een paar cent (betaalmethode bij Meta nodig).
const crypto = require('crypto');
const db = require('./db');
const settings = require('./settings');

const GRAPH = process.env.WA_GRAPH_VERSION || 'v24.0';
const PREFIX = 'wa:'; // gesprekken krijgen als "e-mailadres" wa:<telefoonnummer>

function secret(envName, key) { return process.env[envName] || settings.get(key) || ''; }
function config() {
  let verify = secret('WA_VERIFY_TOKEN', 'wa_verify_token');
  if (!verify) { verify = crypto.randomBytes(16).toString('hex'); settings.set('wa_verify_token', verify); }
  return {
    phoneNumberId: secret('WA_PHONE_NUMBER_ID', 'wa_phone_number_id'),
    token: secret('WA_TOKEN', 'wa_token'),
    appSecret: secret('WA_APP_SECRET', 'wa_app_secret'),
    verifyToken: verify,
    displayNumber: settings.get('wa_display_number') || '',
  };
}
const ready = () => { const c = config(); return Boolean(c.phoneNumberId && c.token); };

let fetchOverride = null;
const setFetch = (f) => { fetchOverride = f; };
const doFetch = (...a) => (fetchOverride || fetch)(...a);

// 31612345678 -> +31 6 12345678 (alleen voor de weergave)
function nicePhone(p) {
  const d = String(p || '').replace(/^wa:/, '').replace(/\D/g, '');
  if (/^316\d{8}$/.test(d)) return `+31 6 ${d.slice(3)}`;
  if (/^31\d{9}$/.test(d)) return `+31 ${d.slice(2)}`;
  return d ? '+' + d : '';
}
const isWa = (t) => !!t && (t.source === 'whatsapp' || String(t.email || '').startsWith(PREFIX));
const phoneOf = (t) => String(t.email || '').slice(PREFIX.length);

// Klant zoeken op telefoonnummer (0612345678, +31 6 1234 5678, ...).
function customerByPhone(waId) {
  const d = String(waId).replace(/\D/g, '');
  const local = d.startsWith('31') ? '0' + d.slice(2) : d;
  const rows = db.prepare("SELECT id, email, phone FROM customers WHERE phone IS NOT NULL AND phone != ''").all();
  return rows.find((c) => { const p = String(c.phone).replace(/\D/g, ''); return p === d || p === local || (p.startsWith('0031') && p.slice(4) === d.slice(2)); }) || null;
}

// Meta ondertekent elke webhook met de app-geheime sleutel; zonder geldige handtekening doen we niets.
function validSignature(rawBody, header) {
  const { appSecret } = config();
  if (!appSecret || !header) return false;
  const expected = 'sha256=' + crypto.createHmac('sha256', appSecret).update(rawBody).digest('hex');
  const a = Buffer.from(expected); const b = Buffer.from(String(header));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

const MEDIA = { image: 'foto', video: 'video', audio: 'spraakbericht', voice: 'spraakbericht', document: 'document', sticker: 'sticker', location: 'locatie', contacts: 'contactkaart' };
function textOf(m) {
  if (m.type === 'text') return m.text && m.text.body || '';
  if (m.type === 'button') return m.button && m.button.text || '';
  if (m.type === 'interactive') { const i = m.interactive || {}; return (i.button_reply && i.button_reply.title) || (i.list_reply && i.list_reply.title) || ''; }
  if (m.type === 'reaction') return `[reageerde met ${m.reaction && m.reaction.emoji || 'een emoji'}]`;
  if (m.type === 'location' && m.location) return `[locatie: ${m.location.name || ''} ${m.location.latitude},${m.location.longitude}]`.replace('  ', ' ');
  const kind = MEDIA[m.type] || m.type;
  const cap = m[m.type] && m[m.type].caption;
  return `[${kind} gestuurd${cap ? `: ${cap}` : ''}; bekijk die in WhatsApp op je telefoon als je hem nodig hebt]`;
}

// Verwerk een webhook van Meta. Geeft de nieuwe/bijgewerkte gesprekken terug (voor voorstel + melding).
function handleWebhook(body) {
  const inbox = require('./inbox');
  const stored = [];
  for (const entry of (body && body.entry) || []) {
    for (const ch of entry.changes || []) {
      const v = ch.value || {};
      const names = Object.fromEntries((v.contacts || []).map((c) => [c.wa_id, c.profile && c.profile.name]));
      for (const m of v.messages || []) {
        const from = String(m.from || '').replace(/\D/g, '');
        if (!from) continue;
        const at = m.timestamp ? new Date(Number(m.timestamp) * 1000).toISOString().replace('T', ' ').slice(0, 19) : undefined;
        const r = inbox.storeIncoming({ from: PREFIX + from, name: names[m.from] || null, subject: 'WhatsApp', text: textOf(m),
          messageId: m.id, source: 'whatsapp', kind: 'klant', date: at, to: config().displayNumber || 'WhatsApp' });
        if (!r) continue;
        const c = customerByPhone(from);
        if (c) db.prepare('UPDATE inbox_threads SET customer_id = COALESCE(customer_id, ?) WHERE id = ?').run(c.id, r.threadId);
        stored.push(r);
      }
      // Afleverstatus van onze antwoorden: mislukt laten zien in de admin.
      for (const s of v.statuses || []) {
        if (s.status === 'failed') {
          const err = (s.errors && s.errors[0] && (s.errors[0].error_data && s.errors[0].error_data.details || s.errors[0].title)) || 'WhatsApp kon het bericht niet afleveren';
          db.prepare("UPDATE inbox_messages SET status = 'mislukt', error = ? WHERE message_id = ? AND direction = 'uit'").run(String(err).slice(0, 300), s.id);
        } else if (s.status === 'read' || s.status === 'delivered') {
          db.prepare("UPDATE inbox_messages SET status = ? WHERE message_id = ? AND direction = 'uit' AND status != 'gelezen'").run(s.status === 'read' ? 'gelezen' : 'afgeleverd', s.id);
        }
      }
    }
  }
  return stored;
}

// Mag er vrij geantwoord worden? Binnen 24 uur na het laatste bericht van de klant.
function windowOpen(thread) {
  const last = db.prepare("SELECT created_at FROM inbox_messages WHERE thread_id = ? AND direction = 'in' ORDER BY id DESC LIMIT 1").get(thread.id);
  if (!last) return false;
  return Date.now() - new Date(last.created_at.replace(' ', 'T') + 'Z').getTime() < 24 * 3600 * 1000;
}

// Verstuur een tekst. Geeft het WhatsApp-bericht-id terug.
async function send(to, text) {
  const c = config();
  if (!ready()) throw new Error('WhatsApp is nog niet gekoppeld (Admin › Inbox › Koppelen).');
  const res = await doFetch(`https://graph.facebook.com/${GRAPH}/${c.phoneNumberId}/messages`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${c.token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ messaging_product: 'whatsapp', recipient_type: 'individual', to: String(to).replace(/\D/g, ''), type: 'text', text: { preview_url: false, body: String(text).slice(0, 4096) } }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((data.error && (data.error.error_data && data.error.error_data.details || data.error.message)) || `WhatsApp gaf fout ${res.status}`);
  return data.messages && data.messages[0] && data.messages[0].id;
}

// Koppeling testen: haal het nummer op bij Meta.
async function check() {
  const c = config();
  if (!ready()) throw new Error('nummer-id of toegangssleutel ontbreekt');
  const res = await doFetch(`https://graph.facebook.com/${GRAPH}/${c.phoneNumberId}?fields=display_phone_number,verified_name,quality_rating`, { headers: { Authorization: `Bearer ${c.token}` } });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((data.error && data.error.message) || `fout ${res.status}`);
  if (data.display_phone_number) settings.set('wa_display_number', data.display_phone_number);
  return data;
}

module.exports = { config, ready, send, check, handleWebhook, validSignature, windowOpen, nicePhone, isWa, phoneOf, customerByPhone, setFetch, PREFIX, GRAPH };

// Mail ontvangen op onze eigen server (Frank 9 dec: gratis, geen mailpakket).
// De MX van gingergold.nl wijst naar de VPS. De firewall stuurt poort 25 door naar deze
// luisteraar (standaard poort 2525, zodat de webshop geen root nodig heeft).
// We nemen alleen mail aan voor onze eigen domeinen; doorsturen naar anderen (relay) kan niet.
const fs = require('fs');
const inbox = require('./inbox');

// Ook de domeinen van de andere merken in de inbox (FB Bouw en Onderhoud, Frank 12 dec).
const DOMAINS = [...new Set([...String(process.env.INBOX_DOMAINS || 'gingergold.nl').toLowerCase().split(/[\s,]+/).filter(Boolean), ...require('./merken').domeinen()])];
const MAX_SIZE = 30 * 1024 * 1024;
const perIp = new Map(); // simpele rem: max 30 mails per IP per 10 minuten
let server = null, lastReceived = null, lastError = null;

function tooMany(ip) {
  const now = Date.now();
  const list = (perIp.get(ip) || []).filter((t) => now - t < 10 * 60000);
  list.push(now); perIp.set(ip, list);
  return list.length > 30;
}
const ourAddress = (addr) => DOMAINS.includes(String(addr || '').toLowerCase().split('@')[1] || '');

// Eén mail verwerken (ook los te testen zonder netwerk).
async function receive(source, { remoteAddress = null, rcpt = [] } = {}) {
  const { simpleParser } = require('mailparser');
  const p = await simpleParser(source);
  const from = p.from && p.from.value && p.from.value[0];
  const replyTo = p.replyTo && p.replyTo.value && p.replyTo.value[0];
  const who = replyTo && replyTo.address ? replyTo : from;
  const headers = {};
  for (const [k, v] of p.headers) headers[k] = typeof v === 'string' ? v : (v && v.text) || JSON.stringify(v);
  // Iemand die doet alsof hij van ons eigen domein komt: verdacht.
  const spoof = who && ourAddress(who.address);
  const r = inbox.storeIncoming({
    from: who && who.address, name: (who && who.name) || (from && from.name) || null,
    to: rcpt[0] || null, subject: p.subject, text: p.text || '', messageId: p.messageId || null, inReplyTo: p.inReplyTo || null,
    references: Array.isArray(p.references) ? p.references : p.references ? [p.references] : [],
    date: p.date ? p.date.toISOString().replace('T', ' ').slice(0, 19) : null, headers,
    kind: spoof ? 'spam' : undefined,
    attachments: (p.attachments || []).filter((a) => a.contentDisposition !== 'inline' || !a.cid).map((a) => ({ filename: a.filename, content: a.content, contentType: a.contentType, size: a.size })),
  });
  lastReceived = new Date().toISOString();
  if (r) require('./inbox-worker').handle(r).catch((e) => console.error('Inbox: verwerken mislukt', e));
  return r;
}

function start(portOverride) {
  const port = portOverride != null ? portOverride : Number(process.env.INBOX_SMTP_PORT || 2525);
  if (portOverride == null && process.env.INBOX_SMTP_PORT === '0') return null;
  const { SMTPServer } = require('smtp-server');
  const tls = {};
  try {
    if (process.env.INBOX_TLS_KEY && process.env.INBOX_TLS_CERT) { tls.key = fs.readFileSync(process.env.INBOX_TLS_KEY); tls.cert = fs.readFileSync(process.env.INBOX_TLS_CERT); }
  } catch (e) { console.error('Inbox: TLS-certificaat niet leesbaar, ontvangen zonder STARTTLS'); }
  server = new SMTPServer({
    name: process.env.INBOX_HOSTNAME || 'gingergold.nl',
    banner: 'Ginger Gold',
    size: MAX_SIZE, maxClients: 20, socketTimeout: 60000, closeTimeout: 30000,
    authOptional: true,
    disabledCommands: tls.key ? ['AUTH'] : ['AUTH', 'STARTTLS'],
    ...tls,
    logger: false,
    onConnect(session, cb) {
      if (tooMany(session.remoteAddress)) return cb(Object.assign(new Error('Te veel berichten, probeer het later opnieuw'), { responseCode: 421 }));
      cb();
    },
    onRcptTo(address, session, cb) {
      if (!ourAddress(address.address)) return cb(Object.assign(new Error('Relay niet toegestaan'), { responseCode: 550 }));
      if (session.envelope.rcptTo.length >= 10) return cb(Object.assign(new Error('Te veel ontvangers'), { responseCode: 452 }));
      cb();
    },
    onData(stream, session, cb) {
      const chunks = []; let size = 0;
      stream.on('data', (c) => { size += c.length; if (size <= MAX_SIZE) chunks.push(c); });
      stream.on('end', async () => {
        if (stream.sizeExceeded || size > MAX_SIZE) return cb(Object.assign(new Error('Bericht te groot'), { responseCode: 552 }));
        try {
          await receive(Buffer.concat(chunks), { remoteAddress: session.remoteAddress, rcpt: session.envelope.rcptTo.map((r) => r.address) });
          cb();
        } catch (e) {
          lastError = String(e.message || e); console.error('Inbox: mail niet opgeslagen', e);
          cb(Object.assign(new Error('Tijdelijk niet gelukt, probeer het later opnieuw'), { responseCode: 451 }));
        }
      });
    },
  });
  server.on('error', (e) => { lastError = String(e.message || e); console.error('Inbox SMTP:', lastError); });
  server.listen(port, process.env.INBOX_SMTP_HOST_BIND || '0.0.0.0', () => console.log(`Mail ontvangen op poort ${server.server.address().port}`));
  return server;
}
const status = () => ({ listening: Boolean(server && server.server && server.server.listening), lastReceived, lastError, domains: DOMAINS });

const stop = () => new Promise((r) => (server ? server.close(r) : r()));
module.exports = { start, stop, receive, status, ourAddress };

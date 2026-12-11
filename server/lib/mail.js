// E-mail. Alle mails komen in de tabel 'emails' (zichtbaar in de admin).
// Versturen: via Mailchimp Transactional als MAILCHIMP_TRANSACTIONAL_KEY is ingesteld, anders via de TransIP
// Mailservice die ook de inbox gebruikt (Frank 9 dec). Zonder koppeling blijven mails in de wachtrij.
const db = require('./db');
const settings = require('./settings');
const { html, raw, euro } = require('./html');

function layout(title, body) {
  return String(html`<!doctype html><html lang="nl"><body style="margin:0;background:#0f2a20;font-family:Helvetica,Arial,sans-serif;color:#ece3cc">
  <div style="max-width:560px;margin:0 auto;padding:32px 24px">
    <p style="font-family:Georgia,serif;font-size:28px;color:#d4af5a;margin:0 0 24px;text-align:center">Ginger Gold</p>
    <div style="background:#143326;border:1px solid #3a5a3f;border-radius:6px;padding:24px">
      <h1 style="font-family:Georgia,serif;color:#d4af5a;font-size:22px;margin:0 0 16px">${title}</h1>
      ${body}
    </div>
    <p style="font-size:12px;color:#9fb3a3;text-align:center;margin-top:24px">Ginger Gold · Puur. Alleen gember &amp; citroen. Verder niets!</p>
  </div></body></html>`);
}

const toText = (h) => String(h).replace(/<script[\s\S]*?<\/script>/gi, '').replace(/<br\s*\/?>/gi, '\n').replace(/<\/(p|h1|tr|div)>/gi, '\n').replace(/<[^>]+>/g, '')
  .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/\n\s*\n\s*\n+/g, '\n\n').trim();

async function deliver(id) {
  const key = process.env.MAILCHIMP_TRANSACTIONAL_KEY;
  const m = db.prepare('SELECT * FROM emails WHERE id = ?').get(id);
  if (!m) return;
  // Voorbeeldklanten (proefdata) krijgen nooit echte mail.
  if (m.customer_id && (settings.get('proefklant_ids') || []).includes(m.customer_id)) {
    db.prepare("UPDATE emails SET status = 'proefklant' WHERE id = ?").run(id); return;
  }
  const from = process.env.MAIL_FROM || 'info@gingergold.nl';
  try {
    if (key) {
      const to = [{ email: m.to_email }]; if (m.bcc) to.push({ email: m.bcc, type: 'bcc' });
      const r = await fetch('https://mandrillapp.com/api/1.0/messages/send', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ key, message: { html: m.html, subject: m.subject, from_email: from, from_name: 'Ginger Gold', to, preserve_recipients: false } }),
      });
      if (!r.ok) throw new Error('Mailchimp ' + r.status);
    } else {
      const inbox = require('./inbox');
      const tr = inbox.sendReady() ? inbox.transport() : null;
      if (!tr) return; // nog geen koppeling: blijft in de wachtrij, zichtbaar in de admin
      await tr.sendMail({ from: { name: 'Ginger Gold', address: process.env.MAIL_FROM || inbox.config().address }, to: m.to_email, bcc: m.bcc || undefined, subject: m.subject, html: m.html, text: toText(m.html) });
    }
    db.prepare("UPDATE emails SET status = 'verstuurd', sent_at = CURRENT_TIMESTAMP WHERE id = ?").run(id);
  } catch (e) {
    db.prepare("UPDATE emails SET status = 'mislukt', error = ? WHERE id = ?").run(String(e.message), id);
  }
}

// Trustpilot (Automatic Feedback Service): BCC naar het uitnodigingsadres, met de gegevens als vast blokje in de mail.
function trustpilotFor(kind, orderId) {
  if (!orderId || !settings.get('trustpilot_on') || kind !== settings.get('trustpilot_moment')) return null;
  const bcc = String(settings.get('trustpilot_bcc') || '').trim();
  if (!/^[^\s@]+@invite\.trustpilot\.com$/i.test(bcc)) return null;
  const o = db.prepare('SELECT number, email, first_name, last_name, test_mode FROM orders WHERE id = ?').get(orderId);
  if (!o || !o.email || o.test_mode) return null;
  const data = JSON.stringify({ recipientName: [o.first_name, o.last_name].filter(Boolean).join(' '), recipientEmail: o.email, referenceId: String(o.number) }).replace(/</g, '\\u003c');
  return { bcc, snippet: `<script type="application/json+trustpilot">${data}</script>` };
}

function send({ to, subject, title, body, kind, customer_id = null, order_id = null }) {
  let page = layout(title || subject, body);
  const tp = trustpilotFor(kind, order_id);
  if (tp) page = page.replace('</body>', tp.snippet + '</body>');
  const r = db.prepare('INSERT INTO emails (to_email, subject, html, kind, customer_id, order_id, bcc) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .run(to, subject, page, kind, customer_id, order_id, tp ? tp.bcc : null);
  deliver(r.lastInsertRowid);
  return r.lastInsertRowid;
}

function orderTable(order, items) {
  return html`<table style="width:100%;border-collapse:collapse;font-size:14px;color:#ece3cc">
    ${items.map((i) => html`<tr><td style="padding:4px 0">${i.qty}× ${i.name}</td><td style="text-align:right">${i.unit_cents ? euro(i.unit_cents * i.qty) : 'gratis'}</td></tr>`)}
    <tr><td style="padding:4px 0">Verzendkosten</td><td style="text-align:right">${euro(order.shipping_cents)}</td></tr>
    <tr><td style="padding:8px 0;border-top:1px solid #3a5a3f"><b>Totaal (incl. btw)</b></td><td style="text-align:right;border-top:1px solid #3a5a3f"><b>${euro(order.total_cents)}</b></td></tr>
  </table>`;
}

module.exports = { send, layout, orderTable, deliver, raw };

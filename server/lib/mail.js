// E-mail. Alle mails komen in de tabel 'emails' (zichtbaar in de admin).
// Versturen gebeurt later via Mailchimp Transactional zodra MAILCHIMP_TRANSACTIONAL_KEY is ingesteld.
const db = require('./db');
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

async function deliver(id) {
  const key = process.env.MAILCHIMP_TRANSACTIONAL_KEY;
  const m = db.prepare('SELECT * FROM emails WHERE id = ?').get(id);
  if (!key) return; // nog geen koppeling: blijft in de wachtrij, zichtbaar in de admin
  try {
    const r = await fetch('https://mandrillapp.com/api/1.0/messages/send', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ key, message: { html: m.html, subject: m.subject, from_email: process.env.MAIL_FROM || 'info@gingergold.nl', from_name: 'Ginger Gold', to: [{ email: m.to_email }] } }),
    });
    if (!r.ok) throw new Error('Mailchimp ' + r.status);
    db.prepare("UPDATE emails SET status = 'verstuurd', sent_at = CURRENT_TIMESTAMP WHERE id = ?").run(id);
  } catch (e) {
    db.prepare("UPDATE emails SET status = 'mislukt', error = ? WHERE id = ?").run(String(e.message), id);
  }
}

function send({ to, subject, title, body, kind, customer_id = null, order_id = null }) {
  const page = layout(title || subject, body);
  const r = db.prepare('INSERT INTO emails (to_email, subject, html, kind, customer_id, order_id) VALUES (?, ?, ?, ?, ?, ?)')
    .run(to, subject, page, kind, customer_id, order_id);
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

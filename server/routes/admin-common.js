// Gedeelde hulpjes voor de admin-routes.
const { html } = require('../lib/html');
const { can } = require('../lib/admin-auth');
const { adminPage } = require('../views/admin-layout');
const csrf = (req) => html`<input type="hidden" name="_csrf" value="${req.session.csrf}">`;
const flash = (req, text, type = 'ok') => { req.session.flash = { text, type }; };
const denied = (req, res, text) => res.status(403).send(adminPage(req, { title: 'Geen toegang', body: html`<p>${text}</p>` }));
const need = (section, level = 'zien') => (req, res, next) => (can(req.admin, section, level) ? next() : denied(req, res, 'Je hebt geen rechten voor dit onderdeel. Vraag het aan de hoofdbeheerder.'));
const ownerOnly = (req, res, next) => (req.admin && req.admin.is_owner ? next() : denied(req, res, 'Alleen de hoofdbeheerder kan dit.'));
// Klantnummer: 5 cijfers, beginnend bij 10001 (afgeleid van het interne id).
const klantnr = (id) => (id ? String(10000 + Number(id)) : '');
const klantIdFromQuery = (q) => (/^1\d{4,}$/.test(String(q || '').trim()) ? Number(String(q).trim()) - 10000 : null);
// CSV-export (Excel-vriendelijk: puntkomma's en BOM)
function csv(res, filename, rows) {
  const esc = (v) => { const s = v == null ? '' : String(v); return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  res.set('Content-Type', 'text/csv; charset=utf-8');
  res.set('Content-Disposition', `attachment; filename="${filename}"`);
  res.send('﻿' + rows.map((r) => r.map(esc).join(';')).join('\r\n'));
}
module.exports = { csrf, flash, need, ownerOnly, csv, klantnr, klantIdFromQuery };

// Contactformulier van fbbouwenonderhoud.nl (Frank 12 dec): die site is een losse, statische site.
// Caddy stuurt https://fbbouwenonderhoud.nl/fbbouw/* door naar deze webshop; het bericht komt in de
// admin-inbox met het label FB Bouw, en Claude zet er een antwoord klaar.
const express = require('express');
const inbox = require('../lib/inbox');

const r = express.Router();
const SITE = (process.env.FBBOUW_SITE || 'https://fbbouwenonderhoud.nl').replace(/\/$/, '');
const perIp = new Map(); // simpele rem tegen spam: max 5 berichten per IP per uur
function tooMany(ip) {
  const now = Date.now();
  const list = (perIp.get(ip) || []).filter((t) => now - t < 3600000);
  list.push(now); perIp.set(ip, list);
  return list.length > 5;
}
const okOrigin = (req) => {
  const o = req.get('origin') || req.get('referer') || '';
  if (!o) return true;
  try { return /(^|\.)fbbouwenonderhoud\.nl$/i.test(new URL(o).hostname) || /^(localhost|127\.0\.0\.1)$/.test(new URL(o).hostname); } catch (e) { return false; }
};

r.post('/contact', (req, res) => {
  const b = req.body || {};
  const naam = String(b.naam || '').trim().slice(0, 120);
  const email = String(b.email || '').trim().toLowerCase().slice(0, 200);
  const telefoon = String(b.telefoon || '').trim().slice(0, 40);
  const bericht = String(b.bericht || '').trim().slice(0, 5000);
  // Honingpot (veld dat mensen niet zien) of verkeerde herkomst: stil negeren, wel "bedankt" tonen.
  if (b.website || !okOrigin(req)) return res.redirect(303, SITE + '/bedankt.html');
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || !bericht) return res.redirect(303, SITE + '/?fout=1#contact');
  if (tooMany(req.ip)) return res.redirect(303, SITE + '/?fout=2#contact');
  const tekst = bericht + (telefoon ? `\n\nTelefoon: ${telefoon}` : '');
  const stored = inbox.fromContactForm({ name: naam || null, email, message: tekst, merk: 'fbbouw' });
  if (stored) require('../lib/inbox-worker').handle(stored).catch((e) => console.error('Inbox (FB Bouw contactformulier):', e));
  res.redirect(303, SITE + '/bedankt.html');
});

module.exports = r;

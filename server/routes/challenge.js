// #GingerGoldChallenge: publieke actiepagina, upload, voorwaarden en het uitgelichte filmpje.
const fs = require('fs');
const express = require('express');
const CH = require('../lib/challenge');
const session = require('../lib/session');
const { page } = require('../views/layout');
const V = require('../views/challenge');

const r = express.Router();

r.get('/challenge', (req, res) => res.send(page(req, { title: 'Durf jij het? #GingerGoldChallenge', active: '/challenge', body: V.page(req) })));
r.get('/challenge/bedankt', (req, res) => res.send(page(req, { title: 'Bedankt voor je filmpje', body: V.thanks() })));
r.get('/challenge/voorwaarden', (req, res) => res.send(page(req, { title: 'Actievoorwaarden #GingerGoldChallenge', body: V.terms() })));

r.post('/challenge', async (req, res) => {
  const key = 'challenge:' + req.ip;
  if (session.tooMany(key)) { req.resume(); return res.status(429).send(page(req, { title: 'Even wachten', body: V.page(req, { error: 'Je hebt net al een paar keer iets ingestuurd. Probeer het over een kwartier opnieuw.' }) })); }
  const up = await CH.readUpload(req);
  const result = up.error ? (up.file && fs.rm(up.file.tmp, { force: true }, () => {}), { error: up.error }) : CH.submit(up, req.ip);
  session.failed(key); // telt elke poging, ook goede: max 10 per kwartier per IP
  if (result.error) return res.status(400).send(page(req, { title: 'Durf jij het? #GingerGoldChallenge', body: V.page(req, { values: up.fields, error: result.error }) }));
  res.redirect(303, '/challenge/bedankt');
});

// Alleen het uitgelichte filmpje is openbaar. De rest bekijk je in de admin.
r.get('/challenge/video/:id', (req, res, next) => {
  const e = CH.get(Number(req.params.id));
  if (!e || !e.featured || !e.file || e.status === 'afgewezen') return next();
  res.type(e.mime || 'video/mp4');
  res.sendFile(CH.filePath(e), { maxAge: '1d' }, (err) => { if (err && !res.headersSent) next(); });
});

module.exports = r;

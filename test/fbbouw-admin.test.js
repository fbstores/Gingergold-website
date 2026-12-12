// Tests voor de aparte FB Bouw-admin (Frank 12 dec 2026): admin.fbbouwenonderhoud.nl toont alleen
// de FB Bouw-inbox, met een eigen inlog; de Ginger Gold-admin toont geen FB Bouw-mail meer.
const test = require('node:test');
const assert = require('node:assert');
const http = require('http');
const os = require('os'); const path = require('path'); const fs = require('fs');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'gg-fbadmin-'));
process.env.DATABASE_FILE = path.join(tmp, 'test.sqlite');
process.env.INBOX_ATTACH_DIR = path.join(tmp, 'bijlagen');

const db = require('../server/lib/db');
const session = require('../server/lib/session');
const inbox = require('../server/lib/inbox');
const app = require('../server/app');

const FB = 'admin.fbbouwenonderhoud.nl';
const GG = 'gingergold.nl';
const pw = session.hashPassword('geheim-wachtwoord-1');
db.prepare("INSERT INTO admin_users (name, email, password_hash, is_owner) VALUES ('Frank', 'frank@test.nl', ?, 1)").run(pw);
db.prepare("INSERT INTO admin_users (name, email, password_hash, is_owner, permissions) VALUES ('Inpakker', 'pak@test.nl', ?, 0, ?)").run(pw, JSON.stringify({ pakdag: 'aanpassen', inbox: 'aanpassen' }));
db.prepare("INSERT INTO admin_users (name, email, password_hash, is_owner, permissions) VALUES ('Kees', 'kees@test.nl', ?, 0, ?)").run(pw, JSON.stringify({ fbbouw: 'aanpassen' }));
const fbT = inbox.storeIncoming({ from: 'piet@x.nl', name: 'Piet', to: 'info@fbbouwenonderhoud.nl', subject: 'Offerte dakkapel', text: 'Kan dat?' }).threadId;
const ggT = inbox.storeIncoming({ from: 'anna@x.nl', name: 'Anna', to: 'info@gingergold.nl', subject: 'Vraag over gembershot', text: 'Hoe lang houdbaar?' }).threadId;

let server, port;
test.before(() => new Promise((r) => { server = app.listen(0, () => { port = server.address().port; r(); }); }));
test.after(() => server.close());

function req(host, method, p, { cookie, body } = {}) {
  return new Promise((resolve, reject) => {
    const data = body ? new URLSearchParams(body).toString() : null;
    const q = http.request({ host: '127.0.0.1', port, method, path: p, headers: { host, ...(cookie ? { cookie } : {}), ...(data ? { 'content-type': 'application/x-www-form-urlencoded', 'content-length': Buffer.byteLength(data) } : {}) } }, (res) => {
      let b = ''; res.on('data', (c) => (b += c)); res.on('end', () => resolve({ status: res.statusCode, location: res.headers.location, cookie: (res.headers['set-cookie'] || []).map((c) => c.split(';')[0]).join('; '), body: b }));
    });
    q.on('error', reject); if (data) q.write(data); q.end();
  });
}
async function login(host, email) {
  const g = await req(host, 'GET', '/admin/inloggen');
  const csrf = g.body.match(/name="_csrf" value="([^"]+)"/)[1];
  const r = await req(host, 'POST', '/admin/inloggen', { cookie: g.cookie, body: { _csrf: csrf, email, password: 'geheim-wachtwoord-1' } });
  return { ok: r.location === '/admin', cookie: r.cookie || g.cookie };
}

test('op het FB Bouw-adres is de webshop niet te zien, alleen de admin', async () => {
  for (const p of ['/', '/winkel', '/account']) assert.strictEqual((await req(FB, 'GET', p)).location, '/admin/inbox');
  const l = await req(FB, 'GET', '/admin/inloggen');
  assert.strictEqual(l.status, 200);
  assert.match(l.body, /FB Bouw en Onderhoud/);
  assert.doesNotMatch(l.body, /Ginger Gold/);
  const m = JSON.parse((await req(FB, 'GET', '/admin/manifest.webmanifest')).body);
  assert.strictEqual(m.name, 'FB Bouw Admin');
});

test('inloggen: eigenaar en wie het recht FB Bouw heeft; anderen niet', async () => {
  assert.ok((await login(FB, 'frank@test.nl')).ok);
  assert.ok((await login(FB, 'kees@test.nl')).ok);
  assert.ok(!(await login(FB, 'pak@test.nl')).ok, 'Ginger Gold-inboxrecht geeft geen toegang tot FB Bouw');
});

test('FB Bouw-admin toont alleen FB Bouw-mail en alleen de inbox', async () => {
  const { cookie } = await login(FB, 'frank@test.nl');
  const list = await req(FB, 'GET', '/admin/inbox', { cookie });
  assert.strictEqual(list.status, 200);
  assert.match(list.body, /Offerte dakkapel/);
  assert.doesNotMatch(list.body, /gembershot/);
  assert.doesNotMatch(list.body, /Bestellingen|Pakdag/);
  assert.strictEqual((await req(FB, 'GET', `/admin/inbox/${ggT}`, { cookie })).location, '/admin/inbox');
  assert.strictEqual((await req(FB, 'GET', `/admin/inbox/${fbT}`, { cookie })).status, 200);
  for (const p of ['/admin', '/admin/bestellingen', '/admin/gebruikers', '/admin/instellingen']) assert.strictEqual((await req(FB, 'GET', p, { cookie })).location, '/admin/inbox', p);
  const k = await req(FB, 'GET', '/admin/inbox/koppeling', { cookie });
  assert.match(k.body, /Instellingen FB Bouw/);
  assert.doesNotMatch(k.body, /Claude-sleutel|WhatsApp/);
});

test('Ginger Gold-admin toont geen FB Bouw-mail meer', async () => {
  const { cookie } = await login(GG, 'frank@test.nl');
  const list = await req(GG, 'GET', '/admin/inbox', { cookie });
  assert.match(list.body, /gembershot/);
  assert.doesNotMatch(list.body, /Offerte dakkapel/);
  assert.strictEqual((await req(GG, 'GET', `/admin/inbox/${fbT}`, { cookie })).location, '/admin/inbox');
  assert.strictEqual((await req(GG, 'GET', '/admin/bestellingen', { cookie })).status, 200);
});

test('inlog op het ene adres geldt niet op het andere', async () => {
  const { cookie } = await login(GG, 'frank@test.nl');
  assert.strictEqual((await req(FB, 'GET', '/admin/inbox', { cookie })).location, '/admin/inloggen');
});

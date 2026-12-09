// Tests #GingerGoldChallenge: invoer controleren, winnaars per maand, homepage, opruimen.
const test = require('node:test');
const assert = require('node:assert');
const os = require('os'); const path = require('path'); const fs = require('fs');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'gg-ch-'));
process.env.DATABASE_FILE = path.join(tmp, 'test.sqlite');

const db = require('../server/lib/db');
const settings = require('../server/lib/settings');
const CH = require('../server/lib/challenge');

const ok = { name: 'Kees Jansen', email: 'kees@test.nl', age16: '1', consent_people: '1', consent_use: '1', terms: '1' };
function fakeFile(bytes = 1000) {
  fs.mkdirSync(CH.DIR, { recursive: true });
  const tmpf = path.join(CH.DIR, `.upload-t${Math.random().toString(36).slice(2)}.mp4`);
  fs.writeFileSync(tmpf, Buffer.alloc(bytes));
  return { tmp: tmpf, size: bytes, mime: 'video/mp4', ext: '.mp4' };
}

test('video of link verplicht, toestemmingen verplicht', () => {
  assert.match(CH.submit({ fields: { ...ok } }).error, /filmpje/);
  assert.match(CH.submit({ fields: { ...ok, link: 'https://tiktok.com/@a/1', consent_use: '' } }).error, /toestemming/);
  assert.match(CH.submit({ fields: { ...ok, link: 'https://tiktok.com/@a/1', age16: '' } }).error, /16/);
  assert.match(CH.submit({ fields: { ...ok, link: 'javascript:alert(1)' } }).error, /link/);
});

test('upload wordt opgeslagen, max 3 per maand per e-mail', () => {
  const f = fakeFile();
  const r = CH.submit({ fields: { ...ok, email: 'a@test.nl' }, file: f });
  assert.ok(r.entry && r.entry.file);
  assert.ok(fs.existsSync(CH.filePath(r.entry)));
  assert.ok(!fs.existsSync(f.tmp));
  CH.submit({ fields: { ...ok, email: 'a@test.nl', link: 'instagram.com/reel/x' } });
  CH.submit({ fields: { ...ok, email: 'a@test.nl', link: 'instagram.com/reel/y' } });
  assert.match(CH.submit({ fields: { ...ok, email: 'a@test.nl', link: 'instagram.com/reel/z' } }).error, /al 3/);
});

test('maximaal N winnaars per maand (instelbaar)', () => {
  settings.set('challenge_winners_per_month', 2);
  const ids = [1, 2, 3].map((i) => CH.submit({ fields: { ...ok, email: `w${i}@test.nl`, link: `https://tiktok.com/${i}` } }).entry.id);
  assert.ok(CH.setStatus(ids[0], 'winnaar').ok);
  assert.ok(CH.setStatus(ids[1], 'winnaar').ok);
  assert.match(CH.setStatus(ids[2], 'winnaar').error, /al 2 winnaars/);
  settings.set('challenge_winners_per_month', 3);
  assert.ok(CH.setStatus(ids[2], 'winnaar').ok);
  assert.ok(CH.winnerMail(ids[2]).ok);
  assert.ok(CH.get(ids[2]).winner_mail_at);
});

test('maar één filmpje tegelijk op de homepage', () => {
  const a = CH.submit({ fields: { ...ok, email: 'h1@test.nl', link: 'https://tiktok.com/h1' } }).entry.id;
  const b = CH.submit({ fields: { ...ok, email: 'h2@test.nl', link: 'https://tiktok.com/h2' } }).entry.id;
  CH.setFeatured(a, true); CH.setFeatured(b, true);
  assert.strictEqual(CH.featured().id, b);
  assert.strictEqual(CH.get(a).featured, 0);
  CH.setStatus(b, 'afgewezen');
  assert.strictEqual(CH.featured(), undefined);
});

test('opruimen: oude filmpjes van niet-winnaars weg, winnaars blijven', () => {
  const lose = CH.submit({ fields: { ...ok, email: 'o1@test.nl' }, file: fakeFile() }).entry;
  const win = CH.submit({ fields: { ...ok, email: 'o2@test.nl' }, file: fakeFile() }).entry;
  db.prepare("UPDATE challenge_entries SET month = '2020-01' WHERE id IN (?, ?)").run(lose.id, win.id);
  db.prepare("UPDATE challenge_entries SET status = 'winnaar' WHERE id = ?").run(win.id);
  CH.daily();
  const l = CH.get(lose.id), w = CH.get(win.id);
  assert.strictEqual(l.file, null); assert.strictEqual(l.email, ''); assert.strictEqual(l.name, 'Kees');
  assert.ok(!fs.existsSync(CH.filePath(lose)));
  assert.ok(w.file && fs.existsSync(CH.filePath(w)));
});

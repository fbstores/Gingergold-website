// Maak (of herstel) de hoofdbeheerder vanaf de server:
//   npm run admin-aanmaken -- "Frank van den Bor" frank@voorbeeld.nl
// Het wachtwoord wordt gevraagd in de terminal (komt niet in je geschiedenis).
try { process.loadEnvFile(require('path').join(__dirname, '..', '.env')); } catch (e) { /* geen .env */ }
const readline = require('readline');
const db = require('../server/lib/db');
const { hashPassword } = require('../server/lib/session');
const [name, email] = process.argv.slice(2);
if (!name || !email) { console.log('Gebruik: npm run admin-aanmaken -- "Naam" e-mailadres'); process.exit(1); }
const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
rl.question('Kies een wachtwoord (minimaal 10 tekens): ', (pw) => {
  rl.close();
  if (pw.length < 10) { console.log('Te kort.'); process.exit(1); }
  const e = email.toLowerCase();
  const ex = db.prepare('SELECT id FROM admin_users WHERE email = ?').get(e);
  if (ex) db.prepare('UPDATE admin_users SET name = ?, password_hash = ?, is_owner = 1, active = 1 WHERE id = ?').run(name, hashPassword(pw), ex.id);
  else db.prepare('INSERT INTO admin_users (name, email, password_hash, is_owner) VALUES (?,?,?,1)').run(name, e, hashPassword(pw));
  console.log(`Hoofdbeheerder ${name} (${e}) is klaar. Log in op /admin.`);
});

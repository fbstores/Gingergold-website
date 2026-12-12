// Beheerders, rechten en logboek.
const db = require('./db');

// Onderdelen van de admin, met welke niveaus er zijn.
const SECTIONS = [
  ['dashboard', 'Dashboard', ['zien']],
  ['pakdag', 'Pakdag, paklijsten en verzending', ['zien', 'aanpassen']],
  ['bestellingen', 'Bestellingen', ['zien', 'aanpassen']],
  ['terugbetalen', 'Terugbetalen (apart vinkje)', ['aanpassen']],
  ['inbox', 'Inbox: klantmails lezen en beantwoorden', ['zien', 'aanpassen']],
  ['klanten', 'Klanten', ['zien', 'aanpassen']],
  ['contact_verbergen', 'Contactgegevens van klanten verbergen', ['aan']],
  ['abonnementen', 'Abonnementen', ['zien', 'aanpassen']],
  ['batches', 'Batches en terugroepen', ['zien', 'aanpassen']],
  ['berichten', 'Berichten naar klanten sturen', ['aanpassen']],
  ['rapportages', 'Omzet en rapportages', ['zien']],
  ['facturen', 'Facturen en kwartaal-export', ['zien']],
  ['referral', 'Referral en uitbetalingen', ['zien', 'aanpassen']],
  ['challenge', 'Challenge: filmpjes en winnaars', ['zien', 'aanpassen']],
  ['bureaus', 'Marketingbureaus', ['zien', 'aanpassen']],
  ['lijsten', 'Wachtlijst, proefreacties en contactberichten', ['zien']],
  ['fbbouw', 'FB Bouw-admin (admin.fbbouwenonderhoud.nl): FB Bouw-mail lezen en beantwoorden', ['zien', 'aanpassen']],
  ['instellingen', 'Instellingen (prijzen, leverkalender, capaciteit, koppelingen)', ['aanpassen']],
];
const PRESETS = {
  Inpakker: { pakdag: 'aanpassen', bestellingen: 'zien', batches: 'zien' },
  Klantenservice: { dashboard: 'zien', inbox: 'aanpassen', klanten: 'aanpassen', bestellingen: 'aanpassen', abonnementen: 'aanpassen', berichten: 'aanpassen', lijsten: 'zien' },
  Boekhouding: { facturen: 'zien', rapportages: 'zien', bestellingen: 'zien' },
};

function perms(user) { return user.is_owner ? null : JSON.parse(user.permissions || '{}'); }
// can(user, 'bestellingen', 'aanpassen')
function can(user, section, level = 'zien') {
  if (!user) return false;
  if (user.is_owner) return section !== 'contact_verbergen';
  const p = perms(user)[section];
  if (!p) return false;
  if (level === 'zien') return true;
  return p === level || p === 'aan';
}

function log(req, action, entity = null, entityId = null, details = null) {
  const u = req.admin;
  db.prepare('INSERT INTO audit_log (admin_user_id, who, action, entity, entity_id, details) VALUES (?,?,?,?,?,?)')
    .run(u ? u.id : null, u ? u.name : 'systeem', action, entity, entityId, details == null ? null : (typeof details === 'string' ? details : JSON.stringify(details)));
}

// In de aparte FB Bouw-admin geldt het recht "fbbouw" als inbox-recht; de rest bestaat daar niet.
function voorMerk(user, merk) {
  if (!user || merk !== 'fbbouw' || user.is_owner) return user;
  const p = perms(user).fbbouw;
  return { ...user, permissions: JSON.stringify(p ? { inbox: p } : {}) };
}
const magInMerk = (user, merk) => !!user && (merk !== 'fbbouw' || user.is_owner || !!perms(user).fbbouw);

module.exports = { SECTIONS, PRESETS, can, log, perms, voorMerk, magInMerk };

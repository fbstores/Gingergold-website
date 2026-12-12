// Instellingen die Frank in de admin kan aanpassen. Standaardwaarden hieronder.
const db = require('./db');

const DEFAULTS = {
  // Leveren
  delivery_status: 'prelaunch',          // 'open', 'pauze' of 'prelaunch'
  first_delivery_date: '2027-01-06',      // eerste leverdag (pre-launch)
  pause_until: '',                         // bij pauze: weer leveren vanaf
  delivery_weekdays: [3],                  // 3 = woensdag
  cutoff_days_before: 1,                   // bestellen tot dinsdag...
  cutoff_hour: 24,                         // ...23:59 (24 = einde van de dag). Frank 9 dec.
  capacity_per_day: 25,                    // in flessen-equivalent (1 fles = 300 ml, 1 shot = 0,1)
  show_remaining: false,                   // "Nog 12 flessen voor deze woensdag"
  prelaunch_orders_allowed: false,         // in pre-launch al bestellen voor de eerste leverdag
  // Verzendkosten (voorlopig, Frank bepaalt nog)
  shipping_cents: 695,                     // flessen en grotere bestellingen
  carrier_bottles: 'PostNL',
  admin_testmode: true,                    // ingelogde beheerder kan testbestellen met nepbetaling               // Frank 9 dec: eerst PostNL, later misschien Trunkrs
  shipping_shots_cents: 395,               // PostNL brievenbuspakje: alleen shots
  shipping_shots_max: 6,                   // tot zoveel shots past in een brievenbuspakje
  vat_rate: 9,
  max_korting_pct: 40,                     // Frank 10 dec: alle kortingen samen nooit meer dan 40% van de normale prijs
  // Contact en bedrijf
  whatsapp_number: '',                     // bijv. 31612345678
  contact_email: 'info@gingergold.nl',
  instagram_url: 'https://www.instagram.com/',
  tiktok_url: 'https://www.tiktok.com/',
  company_line: 'Ginger Gold is een handelsnaam van FB Stores B.V., gevestigd in Baarn',
  kvk: '90236513',
  btw: 'NL865251496B01',
  address: '[adres]',
  // Teksten
  banner_text: '',
  // Biologisch: pas aanzetten na Skal-certificaat
  organic_enabled: false,
  // Opslag gember/citroen per fles (pakdag-overzicht)
  ginger_g_per_bottle: 360,
  lemon_g_per_bottle: 120,
  best_before_days: 14,
  attribution_days: 30,
  zenvoices_email: '',
  zenvoices_auto: false,
  // Breng een vriend (docs/referral-programma.md)
  referral_spend_threshold_cents: 2495,
  referral_qualify_window_months: 12,
  reward_payout_cents: 500,
  payout_min_rewards: 5,
  reward_validity_months: 12,
  payout_min_age: 18,
  ip_retention_months: 6,
  manual_link_window_days: 14,
  flag_burst_threshold: 20,
  // Trustpilot: uitnodiging via BCC (Automatic Feedback Service). Frank 9 dec.
  trustpilot_on: true,
  trustpilot_bcc: 'gingergold.nl+16c8fbef06@invite.trustpilot.com',
  trustpilot_moment: 'verzonden',
  trustpilot_site: true,
  trustpilot_domain: 'gingergold.nl',
  // #GingerGoldChallenge (Frank 9 dec: 3 winnaars per maand, aanpasbaar)
  challenge_open: true,
  challenge_winners_per_month: 3,
  challenge_max_mb: 100,
  challenge_max_total_gb: 10,
  challenge_keep_months: 3,
  // Inbox (klantmails in de admin). Wachtwoord en Claude-sleutel staan NIET hier maar apart (zie inbox.js).
  inbox_ai_enabled: true,                  // Claude stelt bij elke klantmail een antwoord voor
  inbox_auto_enabled: false,               // eerste weken uit: Frank keurt alles zelf goed
  inbox_signature: 'Met vriendelijke groet,\nFrank van den Bor\nGinger Gold',
  // FB Bouw en Onderhoud (Frank 12 dec): eigen mailadres en handtekening in dezelfde inbox.
  fbbouw_email: '',                        // leeg = info@fbbouwenonderhoud.nl
  fbbouw_auto_enabled: false,              // automatisch beantwoorden voor FB Bouw (eigen knop in de FB Bouw-admin)
  fbbouw_signature: 'Met vriendelijke groet,\n\nFrank van den Bor\nFB Bouw en Onderhoud\n06 28 77 98 35\nfbbouwenonderhoud.nl',
  // Betalen via ICEPAY (11 dec). Sleutels liever in .env (ICEPAY_MERCHANT_ID / ICEPAY_MERCHANT_SECRET); anders hier via de admin.
  icepay_merchant_id: '',
  icepay_merchant_secret: '',
  icepay_live: false,                      // uit = ICEPAY-testomgeving; aan = echt geld
  icepay_recurring: false,                 // pas aan als ICEPAY automatisch afschrijven (abonnementen) via de API heeft aangezet
};

const cache = new Map();
// Oude plaatshouders in een bestaande database vervangen door de echte waarde (alleen als er nog een plaatshouder staat).
for (const [key, old] of [['kvk', '[KvK-nummer]'], ['btw', '[btw-nummer]']]) {
  db.prepare('UPDATE settings SET value = ? WHERE key = ? AND value = ?').run(JSON.stringify(DEFAULTS[key]), key, JSON.stringify(old));
}
function get(key) {
  if (cache.has(key)) return cache.get(key);
  const row = db.prepare('SELECT value FROM settings WHERE key = ?').get(key);
  const v = row ? JSON.parse(row.value) : DEFAULTS[key];
  cache.set(key, v);
  return v;
}
function set(key, value) {
  db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
    .run(key, JSON.stringify(value));
  cache.set(key, value);
}
function all() { const o = {}; for (const k of Object.keys(DEFAULTS)) o[k] = get(k); return o; }

// Startproducten met de staffelprijzen uit het websiteplan (centen, incl. 9% btw).
function seedProducts() {
  const n = db.prepare('SELECT COUNT(*) AS n FROM products').get().n;
  if (n) return;
  const ins = db.prepare(`INSERT INTO products (slug, name, short, kind, size_ml, bottle_equiv, min_qty, tiers, cost_cents, sort, description)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
  ins.run('fles-300ml', 'Fles 300 ml', 'De fles', 'fles', 300, 1, 1, JSON.stringify([
    { min: 1, price: 2495, sub_price: 2245 },
    { min: 3, price: 2245, sub_price: 1995 },
    { min: 6, price: 2120, sub_price: 1870 },
    { min: 12, price: 1995, sub_price: 1745 },
  ]), 390, 1, 'Glazen fles met gouden dop. Voor thuis, om rustig van te nippen.');
  ins.run('shot-30ml', 'Shot 30 ml', 'De shot', 'shot', 30, 0.1, 3, JSON.stringify([
    { min: 3, price: 295, sub_price: 265 },
    { min: 12, price: 265, sub_price: 235 },
    { min: 30, price: 250, sub_price: 220 },
  ]), 75, 2, 'Klein glazen flesje met gouden dop. Handig voor onderweg, in je tas of op kantoor.');
}
seedProducts();

module.exports = { get, set, all, DEFAULTS };

// Database: één SQLite-bestand (data/gingergold.sqlite). Licht en snel, ideaal voor een kleine VPS.
const path = require('path');
const fs = require('fs');
const Database = require('better-sqlite3');

const file = process.env.DATABASE_FILE || path.join(__dirname, '..', '..', 'data', 'gingergold.sqlite');
fs.mkdirSync(path.dirname(file), { recursive: true });
const db = new Database(file);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

db.exec(`
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);

CREATE TABLE IF NOT EXISTS products (
  id INTEGER PRIMARY KEY, slug TEXT UNIQUE NOT NULL, name TEXT NOT NULL, short TEXT,
  kind TEXT NOT NULL,                 -- 'fles' of 'shot'
  size_ml INTEGER NOT NULL, bottle_equiv REAL NOT NULL, min_qty INTEGER NOT NULL DEFAULT 1,
  tiers TEXT NOT NULL,                -- JSON: [{min, price, sub_price}] in centen incl. btw
  cost_cents INTEGER NOT NULL DEFAULT 0, vat_rate REAL NOT NULL DEFAULT 9,
  active INTEGER NOT NULL DEFAULT 1, sort INTEGER NOT NULL DEFAULT 0, description TEXT
);

CREATE TABLE IF NOT EXISTS customers (
  id INTEGER PRIMARY KEY, email TEXT UNIQUE NOT NULL COLLATE NOCASE,
  first_name TEXT, last_name TEXT, phone TEXT, company TEXT, vat_number TEXT,
  street TEXT, house_number TEXT, postcode TEXT, city TEXT, country TEXT DEFAULT 'NL',
  password_hash TEXT, account_created_at TEXT, free_shot_available INTEGER DEFAULT 0,
  newsletter INTEGER DEFAULT 0, newsletter_at TEXT,
  how_found TEXT, how_found_other TEXT,
  first_touch TEXT, last_touch TEXT,  -- JSON herkomst (utm/bron) bij eerste bestelling
  source TEXT, agency_id INTEGER, campaign_id INTEGER, referred_by INTEGER,
  stripe_customer_id TEXT, notes TEXT,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS orders (
  id INTEGER PRIMARY KEY, number TEXT UNIQUE, customer_id INTEGER REFERENCES customers(id),
  type TEXT NOT NULL DEFAULT 'los',    -- 'los' of 'abonnement'
  subscription_id INTEGER, status TEXT NOT NULL DEFAULT 'open', -- open, betaald, verzonden, geannuleerd, terugbetaald, mislukt
  delivery_date TEXT, email TEXT, first_name TEXT, last_name TEXT, phone TEXT, company TEXT, vat_number TEXT,
  street TEXT, house_number TEXT, postcode TEXT, city TEXT, country TEXT DEFAULT 'NL',
  subtotal_cents INTEGER, list_total_cents INTEGER, discount_cents INTEGER, shipping_cents INTEGER,
  total_cents INTEGER, vat_cents INTEGER, carrier TEXT,
  payment_method TEXT, stripe_session_id TEXT, stripe_payment_intent TEXT, paid_at TEXT, refunded_cents INTEGER DEFAULT 0,
  batch_id INTEGER, tracking_code TEXT, shipped_at TEXT,
  source TEXT, touch TEXT, campaign_code TEXT, how_found TEXT, newsletter INTEGER DEFAULT 0,
  is_first_order INTEGER DEFAULT 0, guest INTEGER DEFAULT 1, notes TEXT, pay_token TEXT,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS orders_delivery ON orders(delivery_date);
CREATE INDEX IF NOT EXISTS orders_customer ON orders(customer_id);

CREATE TABLE IF NOT EXISTS order_items (
  id INTEGER PRIMARY KEY, order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  product_id INTEGER, name TEXT, kind TEXT, qty INTEGER NOT NULL,
  unit_cents INTEGER NOT NULL, list_unit_cents INTEGER NOT NULL, vat_rate REAL NOT NULL DEFAULT 9,
  free_reason TEXT                    -- gevuld bij gratis regels (account-shot, beloning, gebaar)
);

CREATE TABLE IF NOT EXISTS subscriptions (
  id INTEGER PRIMARY KEY, customer_id INTEGER NOT NULL REFERENCES customers(id),
  status TEXT NOT NULL DEFAULT 'wacht_op_betaling', -- wacht_op_betaling, actief, gepauzeerd, opgezegd
  frequency_weeks INTEGER NOT NULL, next_delivery TEXT, pause_until TEXT,
  items TEXT NOT NULL,                -- JSON [{product_id, qty}]
  extra_next TEXT,                    -- JSON eenmalige extra's bij de volgende levering
  stripe_payment_method TEXT, payment_label TEXT,
  last_reminder_for TEXT, cancel_reason TEXT, cancel_note TEXT, cancelled_at TEXT,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS subscription_events (
  id INTEGER PRIMARY KEY, subscription_id INTEGER NOT NULL, type TEXT NOT NULL, data TEXT,
  by_admin INTEGER, created_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS delivery_days (   -- uitzonderingen in de leverkalender
  date TEXT PRIMARY KEY, closed INTEGER DEFAULT 0, extra INTEGER DEFAULT 0, capacity REAL, note TEXT
);

CREATE TABLE IF NOT EXISTS batches (
  id INTEGER PRIMARY KEY, code TEXT UNIQUE NOT NULL, press_date TEXT NOT NULL, best_before TEXT,
  bottles INTEGER DEFAULT 0, shots INTEGER DEFAULT 0, ph REAL, temperature REAL, notes TEXT,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS invoices (
  id INTEGER PRIMARY KEY, number TEXT UNIQUE NOT NULL, order_id INTEGER NOT NULL REFERENCES orders(id),
  type TEXT NOT NULL DEFAULT 'factuur', -- factuur of creditfactuur
  total_cents INTEGER, vat_cents INTEGER, issued_at TEXT DEFAULT CURRENT_TIMESTAMP,
  zenvoices_sent_at TEXT
);

CREATE TABLE IF NOT EXISTS waitlist (
  id INTEGER PRIMARY KEY, email TEXT UNIQUE NOT NULL COLLATE NOCASE, first_name TEXT,
  consent INTEGER NOT NULL DEFAULT 1, kind TEXT DEFAULT 'levering', touch TEXT,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS proef_responses (
  id INTEGER PRIMARY KEY, data TEXT NOT NULL, created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS contact_messages (
  id INTEGER PRIMARY KEY, name TEXT, email TEXT, message TEXT, handled INTEGER DEFAULT 0,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS touches (       -- herkomst van bezoekers (bron, utm), voor rapportages
  id INTEGER PRIMARY KEY, visitor TEXT, source TEXT, utm_source TEXT, utm_medium TEXT, utm_campaign TEXT,
  utm_content TEXT, referrer TEXT, landing TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS pageviews (
  id INTEGER PRIMARY KEY, day TEXT NOT NULL, path TEXT NOT NULL, visitor TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS admin_users (
  id INTEGER PRIMARY KEY, name TEXT NOT NULL, email TEXT UNIQUE NOT NULL COLLATE NOCASE,
  password_hash TEXT NOT NULL, is_owner INTEGER DEFAULT 0, permissions TEXT DEFAULT '{}',
  active INTEGER DEFAULT 1, last_login_at TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY, data TEXT NOT NULL DEFAULT '{}', expires INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS audit_log (
  id INTEGER PRIMARY KEY, admin_user_id INTEGER, who TEXT, action TEXT NOT NULL, entity TEXT, entity_id INTEGER,
  details TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS emails (
  id INTEGER PRIMARY KEY, to_email TEXT NOT NULL, subject TEXT NOT NULL, html TEXT NOT NULL,
  kind TEXT, customer_id INTEGER, order_id INTEGER, status TEXT DEFAULT 'wachtrij', error TEXT,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP, sent_at TEXT
);

CREATE TABLE IF NOT EXISTS password_resets (token TEXT PRIMARY KEY, kind TEXT NOT NULL, user_id INTEGER NOT NULL, expires INTEGER NOT NULL);

CREATE TABLE IF NOT EXISTS stripe_events (id TEXT PRIMARY KEY, type TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP);
`);

// ---- Breng een vriend (docs/referral-programma.md) ----
db.exec(`
CREATE TABLE IF NOT EXISTS address_keys (address_key TEXT PRIMARY KEY, first_customer_id INTEGER, first_order_id INTEGER, created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS payment_fingerprints (fingerprint TEXT PRIMARY KEY, customer_id INTEGER, first_seen_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS referrals (
  id INTEGER PRIMARY KEY, referrer_customer_id INTEGER NOT NULL, referred_customer_id INTEGER NOT NULL, first_order_id INTEGER,
  source TEXT NOT NULL DEFAULT 'code',  -- code, link, manual
  status TEXT NOT NULL DEFAULT 'pending', -- pending, qualifying, approved, rejected, flagged, revoked, expired
  referred_spend_cents INTEGER NOT NULL DEFAULT 0, qualify_deadline TEXT, reject_reason TEXT,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP, decided_at TEXT
);
CREATE INDEX IF NOT EXISTS referrals_referrer ON referrals(referrer_customer_id);
CREATE INDEX IF NOT EXISTS referrals_referred ON referrals(referred_customer_id);
CREATE TABLE IF NOT EXISTS rewards (
  id INTEGER PRIMARY KEY, customer_id INTEGER NOT NULL, referral_id INTEGER,
  status TEXT NOT NULL DEFAULT 'available', -- available, reserved_order, reserved_payout, redeemed_bottle, paid_out, expired, revoked
  redeemed_order_id INTEGER, payout_id INTEGER, reminder_sent INTEGER DEFAULT 0,
  earned_at TEXT DEFAULT CURRENT_TIMESTAMP, expires_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS rewards_customer ON rewards(customer_id);
CREATE TABLE IF NOT EXISTS payouts (
  id INTEGER PRIMARY KEY, customer_id INTEGER NOT NULL, reward_count INTEGER NOT NULL, amount_cents INTEGER NOT NULL,
  full_name TEXT, date_of_birth TEXT, address TEXT, iban TEXT, kvk_number TEXT,
  status TEXT NOT NULL DEFAULT 'requested', -- requested, approved, paid, rejected
  requested_at TEXT DEFAULT CURRENT_TIMESTAMP, paid_at TEXT, reject_reason TEXT
);
CREATE TABLE IF NOT EXISTS order_ip_log (order_id INTEGER, customer_id INTEGER, ip_address TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP);
-- #GingerGoldChallenge: inzendingen (filmpje als bestand of als link). Frank kiest elke maand de winnaars.
CREATE TABLE IF NOT EXISTS challenge_entries (
  id INTEGER PRIMARY KEY AUTOINCREMENT, created_at TEXT DEFAULT CURRENT_TIMESTAMP, month TEXT NOT NULL,
  name TEXT NOT NULL, email TEXT NOT NULL, handle TEXT, message TEXT, link TEXT,
  file TEXT, file_size INTEGER, mime TEXT, ip_address TEXT,
  status TEXT NOT NULL DEFAULT 'nieuw', featured INTEGER DEFAULT 0, decided_at TEXT,
  winner_mail_at TEXT, prize_sent_at TEXT, note TEXT, file_deleted_at TEXT
);
-- IP-adressen bij account/inloggen (max. ip_retention_months bewaard).
CREATE TABLE IF NOT EXISTS customer_ip_log (customer_id INTEGER NOT NULL, ip_address TEXT NOT NULL, event TEXT NOT NULL, created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE INDEX IF NOT EXISTS customer_ip_log_c ON customer_ip_log (customer_id, created_at);
CREATE INDEX IF NOT EXISTS challenge_month ON challenge_entries (month, status);
`);
// Nieuwe kolommen op bestaande tabellen (veilig om vaker te draaien).
for (const [table, col, def] of [
  ['customers', 'referral_code', 'TEXT'], ['customers', 'referral_blocked', 'INTEGER DEFAULT 0'],
  ['customers', 'reward_debt', 'INTEGER DEFAULT 0'], ['customers', 'auto_add_free_bottles', 'INTEGER DEFAULT 0'],
  ['orders', 'referral_code', 'TEXT'],
  ['emails', 'bcc', 'TEXT'], ['orders', 'test_mode', 'INTEGER DEFAULT 0'],
  ['orders', 'korting_id', 'INTEGER'], ['orders', 'korting_cents', 'INTEGER DEFAULT 0'],
]) {
  if (!db.prepare(`PRAGMA table_info(${table})`).all().some((c) => c.name === col)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${col} ${def}`);
}
db.exec('CREATE UNIQUE INDEX IF NOT EXISTS customers_refcode ON customers(referral_code COLLATE NOCASE)');

module.exports = db;

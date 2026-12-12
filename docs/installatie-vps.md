# Installatie op de VPS (TransIP)

*Voor later, zodra de VPS er is en Frank toegang geeft. Claude kan dit stap voor stap samen met Frank doen.*

## Wat er draait

- **Node.js 22** met de webshop (`server/index.js`), één proces.
- **SQLite**: de hele database is één bestand (`/var/lib/gingergold/gingergold.sqlite`). Licht, snel, ruim genoeg voor duizenden bestellingen per week.
- **Caddy** als webserver ervoor: regelt https (slotje) automatisch.
- Geheugengebruik: ± 80–120 MB. Een VPS met 2 GB is ruim voldoende.

## Stappen (Ubuntu)

```sh
# 1. Programma's
sudo apt update && sudo apt install -y git sqlite3 caddy
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash - && sudo apt install -y nodejs

# 2. Gebruiker en mappen
sudo useradd --system --home /opt/gingergold gingergold
sudo mkdir -p /opt/gingergold /var/lib/gingergold && sudo chown gingergold /opt/gingergold /var/lib/gingergold

# 3. Code ophalen
sudo -u gingergold git clone https://github.com/fbstores/Gingergold-website.git /opt/gingergold
cd /opt/gingergold && sudo -u gingergold npm ci --omit=dev

# 4. Instellingen (geheime sleutels alleen hier, nooit in Git)
sudo -u gingergold cp .env.example .env && sudo -u gingergold nano .env
sudo chmod 600 /opt/gingergold/.env

# 5. Hoofdbeheerder aanmaken (wachtwoord wordt gevraagd)
sudo -u gingergold npm run admin-aanmaken -- "Frank van den Bor" jouw@email.nl

# 6. Automatisch starten + https
sudo cp deploy/gingergold.service /etc/systemd/system/ && sudo systemctl enable --now gingergold
sudo cp deploy/Caddyfile /etc/caddy/Caddyfile && sudo systemctl reload caddy

# 7. Dagelijkse back-up
(sudo crontab -l 2>/dev/null; echo "15 3 * * * /opt/gingergold/deploy/backup.sh") | sudo crontab -
```

## DNS (TransIP)

Nu wijst gingergold.nl naar Netlify. Bij de overstap: `@` A-record en `www` naar het IP-adres van de VPS. De e-mailrecords blijven staan.

## Bijwerken na nieuwe code

```sh
cd /opt/gingergold && sudo -u gingergold git pull && sudo -u gingergold npm ci --omit=dev && sudo systemctl restart gingergold
```

## Stripe (of andere betaalpartij)

- In `.env`: `STRIPE_SECRET_KEY` en `STRIPE_WEBHOOK_SECRET` (eerst testsleutels `sk_test_...`).
- Webhook in Stripe instellen op `https://gingergold.nl/stripe/webhook` met de events `checkout.session.completed` en `payment_intent.payment_failed`.
- Zonder sleutel werkt de site met een nagebootste betaalpagina (handig om te testen).
- Let op (9 dec 2026): Stripe meldt een VMSS-vermelding. Mogelijk wordt het een andere betaalpartij (bijv. alleen iDEAL + SEPA-incasso). De koppeling zit in `server/lib/payments.js` en is daar te vervangen.

## FB Bouw en Onderhoud: eigen admin (12 dec 2026)

Er kan maar één programma mail ontvangen op poort 25, dus de webshop neemt ook mail aan voor `fbbouwenonderhoud.nl` (zie `server/lib/merken.js`). Elk gesprek krijgt een merk. Frank wil FB Bouw **los van Ginger Gold**: op `admin.fbbouwenonderhoud.nl` draait dezelfde app als aparte admin met alleen de FB Bouw-inbox (eigen logo, eigen inlog-sessie, eigen meldingen-app). De Ginger Gold-admin toont geen FB Bouw-mail.

- Inloggen in de FB Bouw-admin: de hoofdbeheerder, of een gebruiker met het recht *FB Bouw-admin*. Een inlog geldt alleen voor de admin waar je inlogde.
- Andere naam dan `admin.fbbouwenonderhoud.nl`? Zet `FBBOUW_ADMIN_HOST` in `.env`.
- **DNS**: `admin` A → VPS (TransIP-account borretje83). Caddy-blok:

```
admin.fbbouwenonderhoud.nl {
	encode gzip
	reverse_proxy 127.0.0.1:3000
}
```

- **DNS fbbouwenonderhoud.nl** (TransIP-account borretje83): `@` A → VPS, `MX 10 @` (dus ook naar de VPS).
- **Versturen** gaat via dezelfde TransIP Mailservice. Daarvoor moet het domein in de Mailservice staan: TXT-record `x-transip-mail-auth` (waarde uit het VPS-controlepaneel › Mailservice) en SPF `v=spf1 include:_spf.transip.email ~all`.
- **Contactformulier** van fbbouwenonderhoud.nl post naar `/fbbouw/contact`. Caddy-blok:

```
fbbouwenonderhoud.nl, www.fbbouwenonderhoud.nl {
	encode gzip
	handle /fbbouw/* {
		reverse_proxy 127.0.0.1:3000
	}
	handle {
		root * /opt/fbbouw
		file_server
	}
}
```

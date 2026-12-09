#!/bin/bash
# Eenmalig als root draaien op de VPS: mail ontvangen op poort 25 en doorgeven aan de webshop (poort 2525).
# De webshop draait niet als root en kan zelf geen poort 25 openen; de firewall stuurt het door.
set -euo pipefail
RULES=/etc/ufw/before.rules
if ! grep -q 'gingergold-mail' "$RULES"; then
  cp "$RULES" "$RULES.bak-$(date +%Y%m%d%H%M%S)"
  tmp=$(mktemp)
  cat > "$tmp" <<'NAT'
# gingergold-mail: poort 25 -> 2525 (webshop ontvangt de mail)
*nat
:PREROUTING ACCEPT [0:0]
-A PREROUTING -p tcp --dport 25 -j REDIRECT --to-ports 2525
COMMIT

NAT
  cat "$RULES" >> "$tmp"
  cat "$tmp" > "$RULES"
  rm -f "$tmp"
fi
ufw allow 25/tcp comment 'mail in' >/dev/null
ufw allow 2525/tcp comment 'mail in (webshop)' >/dev/null
ufw reload >/dev/null
echo "Klaar. Controle:"
iptables -t nat -S PREROUTING | grep 2525 || echo "LET OP: doorsturen niet actief"
ss -ltnp | grep ':2525' || echo "LET OP: webshop luistert nog niet op 2525 (nieuwe versie nog niet live?)"

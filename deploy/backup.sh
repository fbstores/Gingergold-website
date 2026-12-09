#!/bin/sh
# Dagelijkse back-up van de database (bewaart 30 dagen). Via cron:
#   15 3 * * * /opt/gingergold/deploy/backup.sh
set -e
DIR=/var/lib/gingergold/backups
mkdir -p "$DIR"
sqlite3 /var/lib/gingergold/gingergold.sqlite ".backup '$DIR/gingergold-$(date +%F).sqlite'"
find "$DIR" -name 'gingergold-*.sqlite' -mtime +30 -delete

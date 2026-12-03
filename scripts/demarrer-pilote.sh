#!/bin/sh
set -eu

if [ "${CAMPAIGN_KIND:-}" != test ] || [ -z "${DATABASE_URL:-}" ]; then
  printf '%s\n' 'Le pilote hébergé exige une base PostgreSQL dédiée et CAMPAIGN_KIND=test.' >&2
  exit 1
fi

case "${APP_URL:-}" in
  https://*) ;;
  *) printf '%s\n' 'Définissez l’adresse publique HTTPS du pilote dans APP_URL.' >&2; exit 1 ;;
esac

node --import tsx scripts/database.ts migrate
node --import tsx scripts/database.ts reference
exec node node_modules/next/dist/bin/next start -H 0.0.0.0 -p "${PORT:-8080}"

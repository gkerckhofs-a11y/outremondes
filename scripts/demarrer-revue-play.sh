#!/bin/sh
set -eu
node --import tsx scripts/demarrer-revue-play.ts
exec node node_modules/next/dist/bin/next start -H 0.0.0.0 -p "${PORT:-8080}"

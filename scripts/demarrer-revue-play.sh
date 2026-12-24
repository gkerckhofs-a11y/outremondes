#!/bin/sh
set -eu
# This script only serves the separate reviewer backend, never the pilot.
node --import tsx scripts/seed-review-play.ts
exec node node_modules/next/dist/bin/next start -H 0.0.0.0 -p "${PORT:-8080}"

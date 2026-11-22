#!/bin/sh
# Container entrypoint: apply DB migrations, optionally import the official catalog, then start the app.
set -eu

echo "[entrypoint] running migrations (npm run db:migrate)"
npm run db:migrate

# Idempotent import of catalog/data/*.json. db:seed is skipped in production, so opt in explicitly.
if [ "${IMPORT_CATALOG:-false}" = "true" ] || [ "${IMPORT_CATALOG:-false}" = "1" ]; then
  echo "[entrypoint] importing catalog (npm run catalog:import)"
  npm run catalog:import
fi

echo "[entrypoint] starting: $*"
exec "$@"

#!/usr/bin/env bash
set -euo pipefail

# ==============================================================================
# OmniHub Platform - Provisionamento de Nova Instância Dedicada por Cliente
# Uso: ./scripts/new-client.sh <slug-cliente> <dominio> [porta-http]
# ==============================================================================

CLIENT_SLUG="${1:-}"
APP_DOMAIN="${2:-localhost}"
PROXY_PORT="${3:-8080}"

if [[ -z "$CLIENT_SLUG" ]]; then
  echo "Uso: $0 <slug-cliente> [dominio] [porta-http]"
  exit 1
fi

TARGET_DIR="/opt/clientes/${CLIENT_SLUG}"
echo "[OmniHub] Provisionando instância para '${CLIENT_SLUG}' em ${TARGET_DIR}..."

mkdir -p "${TARGET_DIR}"
cp -R . "${TARGET_DIR}"

ENCRYPTION_KEY=$(openssl rand -hex 32)
JWT_SECRET=$(openssl rand -hex 32)
PG_PASS=$(openssl rand -hex 16)
WAHA_KEY=$(openssl rand -hex 16)

cat > "${TARGET_DIR}/.env" <<EOF
CLIENT_SLUG=${CLIENT_SLUG}
NODE_ENV=production
APP_DOMAIN=${APP_DOMAIN}
PROXY_PORT=${PROXY_PORT}
PORT_API=3001
PORT_WEB=5173

APP_ENCRYPTION_KEY=${ENCRYPTION_KEY}
JWT_SECRET=${JWT_SECRET}

POSTGRES_USER=omnihub_${CLIENT_SLUG}
POSTGRES_PASSWORD=${PG_PASS}
POSTGRES_DB=omnihub_${CLIENT_SLUG}_db
DATABASE_URL=postgresql://omnihub_${CLIENT_SLUG}:${PG_PASS}@postgres:5432/omnihub_${CLIENT_SLUG}_db

REDIS_HOST=redis
REDIS_PORT=6379
REDIS_URL=redis://redis:6379

WHATSAPP_PROVIDER=waha
WAHA_BASE_URL=http://waha:3000
WAHA_API_KEY=${WAHA_KEY}
WAHA_SESSION=default

META_VERIFY_TOKEN=omnihub_${CLIENT_SLUG}_verify
CORS_ORIGIN=https://${APP_DOMAIN}
VITE_API_URL=https://${APP_DOMAIN}/api
EOF

cd "${TARGET_DIR}"
docker compose up -d --build
docker compose exec -T api node packages/db/dist/migrate.js
docker compose exec -T api node packages/db/dist/seed.js

echo "[OmniHub] Instância '${CLIENT_SLUG}' provisionada com sucesso!"
echo "[OmniHub] Acesse: http://${APP_DOMAIN}:${PROXY_PORT}"

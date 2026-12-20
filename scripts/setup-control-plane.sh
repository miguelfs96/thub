#!/usr/bin/env bash
set -euo pipefail

# OmniHub — Script pré-configurado para inicializar o Plano de Controle na Contabo (VPS Ubuntu)
# Uso: bash scripts/setup-control-plane.sh

ENV_FILE=".env"

if [ ! -f "$ENV_FILE" ]; then
  echo "Arquivo .env não encontrado. Copiando de .env.example..."
  cp .env.example "$ENV_FILE"
  echo "Edite o arquivo .env (principalmente POSTGRES_PASSWORD e JWT_SECRET) e rode este script novamente."
  exit 1
fi

set_env_if_missing() {
  local key="$1"
  local value="$2"
  if ! grep -q "^${key}=" "$ENV_FILE"; then
    echo "${key}=${value}" >> "$ENV_FILE"
    echo "[env] Adicionado ${key}"
  else
    local current
    current="$(grep "^${key}=" "$ENV_FILE" | head -n1 | cut -d'=' -f2-)"
    if [ -z "$current" ]; then
      sed -i "s|^${key}=.*|${key}=${value}|" "$ENV_FILE"
      echo "[env] Preenchido ${key}"
    fi
  fi
}

get_env() {
  grep "^${1}=" "$ENV_FILE" | head -n1 | cut -d'=' -f2- || true
}

PG_USER="$(get_env POSTGRES_USER)"
PG_USER="${PG_USER:-omnihub}"
PG_PASS="$(get_env POSTGRES_PASSWORD)"
PG_DB="$(get_env POSTGRES_DB)"
PG_DB="${PG_DB:-omnihub_db}"

if [ -z "$PG_PASS" ]; then
  echo "ERRO: POSTGRES_PASSWORD está vazio no .env. Defina uma senha forte antes de continuar."
  exit 1
fi

OP_TOKEN="$(openssl rand -hex 32)"
BOOT_TOKEN="$(openssl rand -hex 32)"

set_env_if_missing "PLATFORM_BASE_DOMAIN" "tdeti.com.br"
set_env_if_missing "TENANT_BASE_DOMAIN" "tdeti.com.br"
set_env_if_missing "CONTROL_DATABASE_URL" "postgresql://${PG_USER}:${PG_PASS}@postgres:5432/omnihub_control"
set_env_if_missing "CONTROL_OPERATOR_TOKEN" "$OP_TOKEN"
set_env_if_missing "CONTROL_BOOTSTRAP_OWNER_TOKEN" "$BOOT_TOKEN"
set_env_if_missing "TENANT_DATABASE_URL_PRINCIPAL" "postgresql://${PG_USER}:${PG_PASS}@postgres:5432/${PG_DB}"

BASE_DOMAIN="$(get_env PLATFORM_BASE_DOMAIN)"
BASE_DOMAIN="${BASE_DOMAIN:-tdeti.com.br}"
BOOT_TOKEN="$(get_env CONTROL_BOOTSTRAP_OWNER_TOKEN)"

echo "[1/5] Garantindo banco de controle (omnihub_control)..."
docker compose up -d postgres redis
EXISTS="$(docker compose exec -T postgres psql -U "$PG_USER" -d postgres -tAc "SELECT 1 FROM pg_database WHERE datname='omnihub_control';" | tr -d '[:space:]')"
if [ "$EXISTS" != "1" ]; then
  docker compose exec -T postgres psql -U "$PG_USER" -d postgres -c "CREATE DATABASE omnihub_control;"
  echo "[db] Banco omnihub_control criado."
else
  echo "[db] Banco omnihub_control já existe."
fi

echo "[2/5] Atualizando containers api e web..."
docker compose up -d --build api web

echo "[3/5] Aplicando migrations do plano de controle (007 + control_010)..."
docker compose exec -T api npm run migrate --workspace=@omnihub/db -- control

echo "[4/5] Configurando primeiro administrador OWNER..."
read -r -p "Deseja criar o administrador OWNER agora? [s/N] " CREATE_OWNER
if [[ "${CREATE_OWNER:-n}" =~ ^[sS]$ ]]; then
  read -r -p "Nome do OWNER: " OWNER_NAME
  read -r -p "E-mail do OWNER: " OWNER_EMAIL
  read -r -s -p "Senha do OWNER (mín. 12 caracteres): " OWNER_PASS
  echo ""
  API_PORT="$(get_env PORT_API)"
  API_PORT="${API_PORT:-3001}"
  HTTP_STATUS="$(docker compose exec -T api node -e "
    fetch('http://127.0.0.1:3001/control/bootstrap-owner', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-control-bootstrap-token': process.env.CONTROL_BOOTSTRAP_OWNER_TOKEN || ''
      },
      body: JSON.stringify({
        name: process.argv[1],
        email: process.argv[2],
        password: process.argv[3]
      })
    }).then(async r => { console.log(r.status); if (!r.ok) console.error(await r.text()); });
  " "$OWNER_NAME" "$OWNER_EMAIL" "$OWNER_PASS")"
  echo "[owner] HTTP $HTTP_STATUS (201 = criado, 409 = já existia)"
fi

echo "[5/5] Vinculando empresa principal ao banco atual (${PG_DB})..."
read -r -p "Hostname da empresa principal (ex: app.${BASE_DOMAIN}) [ENTER para pular]: " PRINCIPAL_HOST
if [ -n "${PRINCIPAL_HOST:-}" ]; then
  PRINCIPAL_HOST="$(echo "$PRINCIPAL_HOST" | tr '[:upper:]' '[:lower:]' | xargs)"
  docker compose exec -T postgres psql -U "$PG_USER" -d omnihub_control -v ON_ERROR_STOP=1 -c "
    INSERT INTO tenants (slug, display_name, status, database_secret_ref, database_name, segment_profile)
    VALUES ('principal', 'Empresa Principal', 'active', 'PRINCIPAL', '${PG_DB}', 'generic')
    ON CONFLICT (slug) DO UPDATE SET status = 'active', database_secret_ref = 'PRINCIPAL', database_name = '${PG_DB}';

    INSERT INTO tenant_domains (tenant_id, hostname, domain_type, is_primary, verified_at)
    SELECT id, '${PRINCIPAL_HOST}', 'subdomain', true, NOW()
    FROM tenants WHERE slug = 'principal'
    ON CONFLICT (hostname) DO UPDATE SET verified_at = COALESCE(tenant_domains.verified_at, NOW());
  "
  echo "[tenant] Empresa principal vinculada em https://${PRINCIPAL_HOST}"
fi

echo ""
echo "================================================================"
echo "Pronto! Painel admin: https://admin.${BASE_DOMAIN} (ou /admin)"
echo "Dica de segurança: após criar o OWNER, remova CONTROL_BOOTSTRAP_OWNER_TOKEN do .env."
echo "================================================================"

-- Control-plane catalog. Apply only to CONTROL_DATABASE_URL, never to a tenant database.
CREATE TABLE IF NOT EXISTS tenants (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug TEXT NOT NULL UNIQUE CHECK (slug = lower(slug) AND slug ~ '^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$'),
  display_name TEXT NOT NULL CHECK (length(trim(display_name)) >= 2),
  status TEXT NOT NULL CHECK (status IN ('provisioning', 'active', 'suspended', 'deleting', 'deleted')) DEFAULT 'provisioning',
  database_secret_ref TEXT NOT NULL,
  database_name TEXT NOT NULL,
  schema_version TEXT,
  bootstrap_token_hash TEXT,
  bootstrap_expires_at TIMESTAMPTZ,
  admin_email TEXT,
  admin_name TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK ((bootstrap_token_hash IS NULL) = (bootstrap_expires_at IS NULL))
);

CREATE TABLE IF NOT EXISTS tenant_domains (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  hostname TEXT NOT NULL UNIQUE,
  verified_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (hostname = lower(hostname) AND hostname !~ '[/@: ]')
);

CREATE INDEX IF NOT EXISTS idx_tenants_status ON tenants(status);
CREATE INDEX IF NOT EXISTS idx_tenant_domains_tenant ON tenant_domains(tenant_id);

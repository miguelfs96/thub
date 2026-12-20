-- Control-plane platform administration, domains, quotas, audit, and impersonation.
-- Apply ONLY to CONTROL_DATABASE_URL, never to a tenant database.

ALTER TABLE tenants
  ADD COLUMN IF NOT EXISTS plan_label TEXT NOT NULL DEFAULT 'standard',
  ADD COLUMN IF NOT EXISTS segment_profile TEXT NOT NULL DEFAULT 'generic',
  ADD COLUMN IF NOT EXISTS node_id TEXT NOT NULL DEFAULT 'default',
  ADD COLUMN IF NOT EXISTS quotas_json JSONB NOT NULL DEFAULT '{"maxUsers":10,"maxChannels":2,"maxMessagesPerDay":1000}'::jsonb,
  ADD COLUMN IF NOT EXISTS require_impersonation_approval BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE tenants
  DROP CONSTRAINT IF EXISTS tenants_segment_profile_check;
ALTER TABLE tenants
  ADD CONSTRAINT tenants_segment_profile_check
  CHECK (segment_profile IN ('generic', 'barbershop', 'restaurant', 'clinic'));

ALTER TABLE tenant_domains
  ADD COLUMN IF NOT EXISTS is_primary BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS domain_type TEXT NOT NULL DEFAULT 'subdomain',
  ADD COLUMN IF NOT EXISTS verification_token TEXT;

ALTER TABLE tenant_domains
  DROP CONSTRAINT IF EXISTS tenant_domains_domain_type_check;
ALTER TABLE tenant_domains
  ADD CONSTRAINT tenant_domains_domain_type_check
  CHECK (domain_type IN ('subdomain', 'custom'));

CREATE TABLE IF NOT EXISTS platform_settings (
  key TEXT PRIMARY KEY,
  value_json JSONB NOT NULL,
  updated_by UUID,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO platform_settings (key, value_json)
VALUES
  ('base_domain', to_jsonb('tdeti.com.br'::text)),
  ('max_tenants_per_node', to_jsonb(4))
ON CONFLICT (key) DO NOTHING;

CREATE TABLE IF NOT EXISTS platform_users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email TEXT NOT NULL UNIQUE CHECK (email = lower(email)),
  name TEXT NOT NULL CHECK (length(trim(name)) >= 2),
  password_hash TEXT,
  role TEXT NOT NULL CHECK (role IN ('OWNER', 'ADMIN', 'SUPPORT')) DEFAULT 'ADMIN',
  status TEXT NOT NULL CHECK (status IN ('invited', 'active', 'disabled')) DEFAULT 'invited',
  invite_token_hash TEXT,
  invite_expires_at TIMESTAMPTZ,
  totp_secret_encrypted TEXT,
  totp_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  must_change_password BOOLEAN NOT NULL DEFAULT FALSE,
  last_login_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK ((invite_token_hash IS NULL) = (invite_expires_at IS NULL))
);

ALTER TABLE platform_users
  ADD COLUMN IF NOT EXISTS must_change_password BOOLEAN NOT NULL DEFAULT FALSE;

CREATE TABLE IF NOT EXISTS control_audit_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id UUID,
  actor_email TEXT NOT NULL,
  tenant_id UUID REFERENCES tenants(id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  reason TEXT,
  metadata_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_control_audit_created_at ON control_audit_events(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_control_audit_tenant ON control_audit_events(tenant_id, created_at DESC);

CREATE TABLE IF NOT EXISTS impersonation_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  platform_user_id UUID NOT NULL REFERENCES platform_users(id) ON DELETE CASCADE,
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  reason TEXT NOT NULL CHECK (length(trim(reason)) >= 5),
  status TEXT NOT NULL CHECK (status IN ('pending', 'active', 'ended', 'revoked')) DEFAULT 'active',
  expires_at TIMESTAMPTZ NOT NULL,
  ended_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_impersonation_tenant ON impersonation_sessions(tenant_id, status);

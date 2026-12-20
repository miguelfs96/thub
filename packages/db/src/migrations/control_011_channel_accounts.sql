-- Control-plane channel account bindings (WhatsApp WAHA/Meta, Instagram, Messenger).
-- Apply ONLY to CONTROL_DATABASE_URL, never to a tenant database.

CREATE TABLE IF NOT EXISTS channel_accounts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  channel TEXT NOT NULL CHECK (channel IN ('whatsapp', 'instagram', 'messenger')),
  provider TEXT NOT NULL CHECK (provider IN ('waha', 'meta_cloud', 'instagram_graph', 'messenger_graph')),
  external_account_id TEXT NOT NULL CHECK (length(trim(external_account_id)) >= 1),
  display_name TEXT,
  webhook_secret_hash TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (provider, external_account_id)
);

CREATE INDEX IF NOT EXISTS idx_channel_accounts_tenant ON channel_accounts(tenant_id);
CREATE INDEX IF NOT EXISTS idx_channel_accounts_lookup ON channel_accounts(provider, external_account_id) WHERE is_active = TRUE;

-- ============================================================================
-- OmniHub Platform - Migration 002: Avatar do Contato e Separação de Grupos
-- ============================================================================

ALTER TABLE contacts
  ADD COLUMN IF NOT EXISTS avatar_url TEXT,
  ADD COLUMN IF NOT EXISTS is_group BOOLEAN NOT NULL DEFAULT FALSE;

CREATE INDEX IF NOT EXISTS idx_contacts_is_group ON contacts (is_group);

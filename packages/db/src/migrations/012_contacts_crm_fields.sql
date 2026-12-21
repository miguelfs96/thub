-- ============================================================================
-- OmniHub Platform - Migration 012: Campos CRM na Tabela de Contatos
-- Apply ONLY to tenant databases, never to CONTROL_DATABASE_URL.
-- ============================================================================

ALTER TABLE contacts
  ADD COLUMN IF NOT EXISTS email TEXT,
  ADD COLUMN IF NOT EXISTS company TEXT,
  ADD COLUMN IF NOT EXISTS notes TEXT;

CREATE INDEX IF NOT EXISTS idx_contacts_name ON contacts (name);
CREATE INDEX IF NOT EXISTS idx_contacts_phone ON contacts (phone);
CREATE INDEX IF NOT EXISTS idx_contacts_email ON contacts (email);

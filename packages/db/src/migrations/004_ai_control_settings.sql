-- ============================================================================
-- OmniHub Platform - Migration 004: Controle de IA (Pessoais vs Grupos)
-- ============================================================================

CREATE TABLE IF NOT EXISTS system_settings (
  key TEXT PRIMARY KEY,
  value_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO system_settings (key, value_json)
VALUES ('ai_control', '{"reply_personal": true, "reply_groups": false}'::jsonb)
ON CONFLICT (key) DO NOTHING;

ALTER TABLE conversations
  ADD COLUMN IF NOT EXISTS ai_enabled BOOLEAN;

-- ============================================================================
-- OmniHub Platform - Migration 006: Critérios da IA por Etapa do Kanban
-- ============================================================================

ALTER TABLE crm_stages
  ADD COLUMN IF NOT EXISTS ai_criteria TEXT;

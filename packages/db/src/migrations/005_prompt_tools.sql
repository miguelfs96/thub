-- ============================================================================
-- OmniHub Platform - Migration 005: Prompt Tools (Regras IA -> Ações CRM)
-- ============================================================================

ALTER TABLE ai_tools
  DROP CONSTRAINT IF EXISTS ai_tools_tool_type_check;

ALTER TABLE ai_tools
  ADD CONSTRAINT ai_tools_tool_type_check
  CHECK (tool_type IN ('builtin', 'http_webhook', 'mcp', 'prompt_action'));

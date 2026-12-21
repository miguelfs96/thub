-- ============================================================================
-- OmniHub Platform - Migration 015: Multi-Ecossistemas & Catálogo Estruturado
-- Suporta qualquer modelo de empresa (Laboratórios/Exames, Clínicas, Barbearias,
-- Restaurantes, TI/Suporte, Comércio, Consultorias) com rótulos e atributos
-- configuráveis por empresa.
-- Apply ONLY to tenant databases, never to CONTROL_DATABASE_URL.
-- ============================================================================

CREATE TABLE IF NOT EXISTS catalog_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  category TEXT,
  code TEXT,
  description TEXT,
  requirement_text TEXT,
  turnaround_text TEXT,
  modality TEXT,
  home_service BOOLEAN NOT NULL DEFAULT FALSE,
  price_cents INTEGER,
  duration_minutes INTEGER,
  external_url TEXT,
  tags_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  attributes_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_catalog_items_active_name
  ON catalog_items (is_active, name);

CREATE INDEX IF NOT EXISTS idx_catalog_items_category
  ON catalog_items (category);

INSERT INTO system_settings (key, value_json)
VALUES (
  'business_profile',
  '{
    "ecosystem_type": "generic",
    "business_name": "",
    "catalog_label_plural": "Serviços & Produtos",
    "catalog_label_singular": "Serviço / Item",
    "requirement_label": "Requisitos / Preparo",
    "turnaround_label": "Prazo / Duração",
    "modality_label": "Modalidade",
    "home_service_label": "Atendimento em casa / Delivery",
    "custom_reception_guidelines": ""
  }'::jsonb
)
ON CONFLICT (key) DO NOTHING;

INSERT INTO ai_tools (name, description, tool_type, config_json, input_schema_json, is_active)
VALUES (
  'search_business_catalog',
  'Consulta o catálogo oficial de serviços, exames, procedimentos ou produtos da empresa (incluindo preparo/jejum, prazos, atendimento em casa/modalidade, valores e links oficiais).',
  'builtin',
  '{"native":true}'::jsonb,
  '{
    "type": "object",
    "properties": {
      "query": { "type": "string" },
      "home_service_only": { "type": "boolean" }
    }
  }'::jsonb,
  TRUE
)
ON CONFLICT (name) DO UPDATE
  SET description = EXCLUDED.description,
      input_schema_json = EXCLUDED.input_schema_json;

INSERT INTO ai_agent_tools (agent_id, tool_id)
SELECT a.id, t.id
FROM ai_agents a
CROSS JOIN ai_tools t
WHERE t.name = 'search_business_catalog'
ON CONFLICT DO NOTHING;

-- ============================================================================
-- OmniHub Platform - Migration 001: Schema Inicial (PostgreSQL 16 + pgvector)
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS vector;

-- ----------------------------------------------------------------------------
-- 1. Usuários, Filas e Membros
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('ADMIN', 'AGENT')) DEFAULT 'AGENT',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS queues (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL UNIQUE,
  description TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS queue_members (
  queue_id UUID NOT NULL REFERENCES queues(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (queue_id, user_id)
);

-- ----------------------------------------------------------------------------
-- 2. Providers de IA (chaves criptografadas com AES-256-GCM)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS ai_providers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  provider_type TEXT NOT NULL CHECK (
    provider_type IN ('openai', 'anthropic', 'google', 'groq', 'deepseek', 'mistral', 'openrouter', 'ollama')
  ),
  display_name TEXT NOT NULL,
  encrypted_api_key TEXT NOT NULL,
  base_url TEXT,
  default_model TEXT NOT NULL,
  is_fallback BOOLEAN NOT NULL DEFAULT FALSE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ----------------------------------------------------------------------------
-- 3. Studio de Agentes de IA
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS ai_agents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  description TEXT,
  provider_id UUID REFERENCES ai_providers(id) ON DELETE SET NULL,
  model_name TEXT NOT NULL DEFAULT 'gpt-4o-mini',
  temperature NUMERIC(3, 2) NOT NULL DEFAULT 0.30,
  system_prompt TEXT NOT NULL,
  pause_criteria TEXT,
  fallback_queue_id UUID REFERENCES queues(id) ON DELETE SET NULL,
  pause_transition_message TEXT DEFAULT 'Um instante, estou validando essa informação com nossa equipe e já te retorno.',
  max_steps INTEGER NOT NULL DEFAULT 6,
  is_default BOOLEAN NOT NULL DEFAULT FALSE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ----------------------------------------------------------------------------
-- 4. Tools Dinâmicas (Nativas, HTTP/Webhook e MCP) & Vínculo N:N
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS ai_tools (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL UNIQUE,
  description TEXT NOT NULL,
  tool_type TEXT NOT NULL CHECK (tool_type IN ('builtin', 'http_webhook', 'mcp')),
  config_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  input_schema_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS ai_agent_tools (
  agent_id UUID NOT NULL REFERENCES ai_agents(id) ON DELETE CASCADE,
  tool_id UUID NOT NULL REFERENCES ai_tools(id) ON DELETE CASCADE,
  PRIMARY KEY (agent_id, tool_id)
);

-- ----------------------------------------------------------------------------
-- 5. Base de Conhecimento (RAG + pgvector)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS knowledge_collections (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL UNIQUE,
  description TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS ai_agent_knowledge_collections (
  agent_id UUID NOT NULL REFERENCES ai_agents(id) ON DELETE CASCADE,
  collection_id UUID NOT NULL REFERENCES knowledge_collections(id) ON DELETE CASCADE,
  PRIMARY KEY (agent_id, collection_id)
);

CREATE TABLE IF NOT EXISTS knowledge_chunks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  collection_id UUID NOT NULL REFERENCES knowledge_collections(id) ON DELETE CASCADE,
  source_title TEXT NOT NULL,
  content TEXT NOT NULL,
  metadata_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  embedding vector(1536),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_knowledge_chunks_collection
  ON knowledge_chunks (collection_id);

CREATE INDEX IF NOT EXISTS idx_knowledge_chunks_embedding_hnsw
  ON knowledge_chunks USING hnsw (embedding vector_cosine_ops);

-- ----------------------------------------------------------------------------
-- 6. Roteadores Inteligentes
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS routing_rules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  priority INTEGER NOT NULL DEFAULT 100,
  condition_type TEXT NOT NULL CHECK (
    condition_type IN ('channel', 'business_hours', 'keyword', 'contact_tag', 'ai_intent')
  ),
  condition_config_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  target_type TEXT NOT NULL CHECK (target_type IN ('ai_agent', 'human_queue')),
  target_id UUID NOT NULL,
  welcome_message TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_routing_rules_priority
  ON routing_rules (is_active, priority ASC);

-- ----------------------------------------------------------------------------
-- 7. Contatos, Conversas e Mensagens
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS contacts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  channel TEXT NOT NULL CHECK (channel IN ('whatsapp', 'instagram', 'messenger')),
  external_id TEXT NOT NULL,
  name TEXT,
  phone TEXT,
  tags_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  metadata_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (channel, external_id)
);

CREATE TABLE IF NOT EXISTS conversations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  contact_id UUID NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
  channel TEXT NOT NULL CHECK (channel IN ('whatsapp', 'instagram', 'messenger')),
  current_agent_id UUID REFERENCES ai_agents(id) ON DELETE SET NULL,
  queue_id UUID REFERENCES queues(id) ON DELETE SET NULL,
  assigned_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  status TEXT NOT NULL CHECK (
    status IN ('ai_active', 'ai_paused_case', 'waiting_human', 'human_assigned', 'closed')
  ) DEFAULT 'ai_active',
  ai_summary TEXT,
  last_customer_message_at TIMESTAMPTZ,
  last_message_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_conversations_status ON conversations (status);
CREATE INDEX IF NOT EXISTS idx_conversations_last_msg ON conversations (last_message_at DESC);

CREATE TABLE IF NOT EXISTS messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id UUID NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  sender_type TEXT NOT NULL CHECK (sender_type IN ('contact', 'ai', 'human', 'system')),
  sender_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  sender_agent_id UUID REFERENCES ai_agents(id) ON DELETE SET NULL,
  external_message_id TEXT,
  content TEXT NOT NULL,
  media_url TEXT,
  metadata_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_messages_conversation_created
  ON messages (conversation_id, created_at ASC);

-- ----------------------------------------------------------------------------
-- 8. Casos de Escalonamento / Pausa Inteligente da IA (ai_cases)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS ai_cases (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id UUID NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  agent_id UUID REFERENCES ai_agents(id) ON DELETE SET NULL,
  queue_id UUID REFERENCES queues(id) ON DELETE SET NULL,
  assigned_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  reason TEXT NOT NULL CHECK (
    reason IN ('no_knowledge', 'cannot_complete_task', 'tool_error', 'user_requested_human')
  ),
  context_summary TEXT NOT NULL,
  agent_question TEXT NOT NULL,
  suggested_reply TEXT,
  status TEXT NOT NULL CHECK (
    status IN ('open', 'in_review', 'resolved_resumed_ai', 'resolved_human_takeover', 'closed')
  ) DEFAULT 'open',
  human_instruction TEXT,
  saved_to_knowledge BOOLEAN NOT NULL DEFAULT FALSE,
  resolved_by_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  resolved_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_ai_cases_status ON ai_cases (status, created_at DESC);

-- ----------------------------------------------------------------------------
-- 9. Regras e Execuções de Follow-up
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS followup_rules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  agent_id UUID REFERENCES ai_agents(id) ON DELETE CASCADE,
  queue_id UUID REFERENCES queues(id) ON DELETE SET NULL,
  steps_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  respect_business_hours BOOLEAN NOT NULL DEFAULT TRUE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS followup_executions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id UUID NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  rule_id UUID NOT NULL REFERENCES followup_rules(id) ON DELETE CASCADE,
  current_step INTEGER NOT NULL DEFAULT 1,
  next_run_at TIMESTAMPTZ NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('scheduled', 'sent', 'cancelled', 'completed')) DEFAULT 'scheduled',
  job_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_followup_executions_conv_status
  ON followup_executions (conversation_id, status);

-- ----------------------------------------------------------------------------
-- 10. Auditoria de Execução da IA
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS ai_execution_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id UUID REFERENCES conversations(id) ON DELETE SET NULL,
  agent_id UUID REFERENCES ai_agents(id) ON DELETE SET NULL,
  provider_type TEXT NOT NULL,
  model_name TEXT NOT NULL,
  input_tokens INTEGER NOT NULL DEFAULT 0,
  output_tokens INTEGER NOT NULL DEFAULT 0,
  latency_ms INTEGER NOT NULL DEFAULT 0,
  tools_called_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  opened_case BOOLEAN NOT NULL DEFAULT FALSE,
  estimated_cost_usd NUMERIC(10, 6) DEFAULT 0,
  error_message TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

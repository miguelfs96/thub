import { useEffect, useState } from 'react';
import { Bot, Plus, Save, Check, ShieldAlert, Database, Wrench } from 'lucide-react';
import { apiFetch, getAuthToken } from '../../lib/api';

interface AgentItem {
  id: string;
  name: string;
  description: string;
  model_name: string;
  temperature: number;
  system_prompt: string;
  pause_criteria: string;
  pause_transition_message: string;
  max_steps: number;
  is_default: boolean;
  is_active: boolean;
  tools: string[];
  collections: string[];
}

interface ApiAgentRow {
  id: string;
  name: string;
  description?: string | null;
  model_name?: string;
  temperature?: number | string;
  system_prompt?: string;
  pause_criteria?: string | null;
  pause_transition_message?: string | null;
  max_steps?: number;
  is_default?: boolean;
  is_active?: boolean;
  tools?: string[];
  tool_ids?: string[];
  collections?: string[];
  collection_ids?: string[];
}

function normalizeAgent(ag: ApiAgentRow): AgentItem {
  return {
    id: ag.id,
    name: ag.name ?? 'Agente',
    description: ag.description ?? '',
    model_name: ag.model_name ?? 'gpt-4o-mini',
    temperature: Number(ag.temperature ?? 0.3),
    system_prompt: ag.system_prompt ?? '',
    pause_criteria: ag.pause_criteria ?? '',
    pause_transition_message: ag.pause_transition_message ?? '',
    max_steps: Number(ag.max_steps ?? 6),
    is_default: Boolean(ag.is_default),
    is_active: ag.is_active !== false,
    tools: Array.isArray(ag.tools)
      ? ag.tools
      : Array.isArray(ag.tool_ids) && ag.tool_ids.length > 0
        ? ag.tool_ids
        : ['pause_and_open_case'],
    collections: Array.isArray(ag.collections)
      ? ag.collections
      : Array.isArray(ag.collection_ids)
        ? ag.collection_ids
        : [],
  };
}

const AVAILABLE_TOOLS = [
  { id: 'pause_and_open_case', label: 'pause_and_open_case (Obrigatória)', locked: true },
  { id: 'transfer_to_human_queue', label: 'transfer_to_human_queue', locked: false },
  { id: 'transfer_to_ai_agent', label: 'transfer_to_ai_agent', locked: false },
  { id: 'close_conversation', label: 'close_conversation', locked: false },
  { id: 'consultar_rastreio_erp', label: 'consultar_rastreio_erp (HTTP)', locked: false },
];

const AVAILABLE_COLLECTIONS = [
  { id: 'col-1', label: 'Políticas de Entrega & Frete' },
  { id: 'col-2', label: 'Catálogo Comercial & Planos' },
  { id: 'col-3', label: 'FAQ Suporte Técnico' },
];

const INITIAL_AGENTS: AgentItem[] = [
  {
    id: 'ag-1',
    name: 'Triagem Geral',
    description: 'Agente inicial que acolhe o cliente, classifica a intenção e responde dúvidas gerais.',
    model_name: 'gpt-4o-mini',
    temperature: 0.3,
    system_prompt:
      'Você é o assistente virtual de triagem da empresa. Seja cordial, objetivo e nunca invente informações que não estejam na base de conhecimento.',
    pause_criteria:
      'Acione pause_and_open_case sempre que não encontrar a resposta na base RAG, o cliente solicitar um humano ou houver exceção de política comercial.',
    pause_transition_message:
      'Um instante, estou validando essa informação com nossa equipe e já te retorno.',
    max_steps: 6,
    is_default: true,
    is_active: true,
    tools: ['pause_and_open_case', 'transfer_to_human_queue', 'transfer_to_ai_agent'],
    collections: ['col-1', 'col-3'],
  },
  {
    id: 'ag-2',
    name: 'Agente Comercial',
    description: 'Especializado em orçamentos, planos anuais e qualificação de leads.',
    model_name: 'claude-3-5-sonnet-latest',
    temperature: 0.4,
    system_prompt:
      'Você é o consultor comercial. Apresente planos com clareza e respeite o limite máximo de 15% de desconto no anual.',
    pause_criteria:
      'Se o cliente pedir desconto acima de 15% ou condição contratual customizada, pause e abra caso para o time Comercial.',
    pause_transition_message:
      'Vou confirmar essa condição especial com nosso time comercial e te retorno em instantes.',
    max_steps: 8,
    is_default: false,
    is_active: true,
    tools: ['pause_and_open_case', 'close_conversation'],
    collections: ['col-2'],
  },
  {
    id: 'ag-3',
    name: 'Agente Suporte N1',
    description: 'Atendimento técnico inicial e consulta de pedidos/rastreio.',
    model_name: 'gemini-2.5-flash',
    temperature: 0.2,
    system_prompt:
      'Você é o especialista de suporte N1. Consulte a base técnica e o rastreio antes de responder.',
    pause_criteria:
      'Caso a tool de rastreio falhe ou o cliente relate bug crítico, acione pause_and_open_case.',
    pause_transition_message:
      'Estou verificando essa solicitação com nossa equipe técnica e já te respondo.',
    max_steps: 6,
    is_default: false,
    is_active: true,
    tools: ['pause_and_open_case', 'consultar_rastreio_erp', 'transfer_to_human_queue'],
    collections: ['col-1', 'col-3'],
  },
];

export function AgentsStudioView() {
  const [agents, setAgents] = useState<AgentItem[]>(INITIAL_AGENTS);
  const [selectedId, setSelectedId] = useState<string>(INITIAL_AGENTS[0].id);
  const [savedFeedback, setSavedFeedback] = useState(false);

  useEffect(() => {
    if (!getAuthToken()) return;
    apiFetch<{ agents: ApiAgentRow[] }>('/agents')
      .then((res) => {
        if (res.agents?.length) {
          const normalized = res.agents.map(normalizeAgent);
          setAgents(normalized);
          setSelectedId(normalized[0].id);
        }
      })
      .catch(() => {});
  }, []);

  const activeAgent = agents.find((a) => a.id === selectedId) ?? agents[0];

  function updateActive(patch: Partial<AgentItem>) {
    if (!activeAgent) return;
    setAgents((prev) =>
      prev.map((a) => (a.id === activeAgent.id ? { ...a, ...patch } : a))
    );
  }

  function toggleTool(toolId: string, locked: boolean) {
    if (locked || !activeAgent) return;
    const currentTools = activeAgent.tools ?? [];
    const exists = currentTools.includes(toolId);
    updateActive({
      tools: exists
        ? currentTools.filter((t) => t !== toolId)
        : [...currentTools, toolId],
    });
  }

  function toggleCollection(colId: string) {
    if (!activeAgent) return;
    const currentCols = activeAgent.collections ?? [];
    const exists = currentCols.includes(colId);
    updateActive({
      collections: exists
        ? currentCols.filter((c) => c !== colId)
        : [...currentCols, colId],
    });
  }

  function handleCreateAgent() {
    const newId = `ag-${Date.now()}`;
    const created: AgentItem = {
      id: newId,
      name: 'Novo Agente Especialista',
      description: 'Descreva a especialidade deste agente.',
      model_name: 'gpt-4o-mini',
      temperature: 0.3,
      system_prompt: 'Você é um assistente virtual prestativo e objetivo.',
      pause_criteria: 'Acione pause_and_open_case sempre que não tiver certeza da resposta.',
      pause_transition_message: 'Um instante, estou validando essa informação com nossa equipe.',
      max_steps: 6,
      is_default: false,
      is_active: true,
      tools: ['pause_and_open_case'],
      collections: [],
    };
    setAgents((prev) => [created, ...prev]);
    setSelectedId(newId);
  }

  async function handleSave() {
    if (getAuthToken()) {
      await apiFetch(`/agents/${activeAgent.id}`, {
        method: 'PATCH',
        body: JSON.stringify(activeAgent),
      }).catch(() => {});
    }
    setSavedFeedback(true);
    setTimeout(() => setSavedFeedback(false), 2200);
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-[22px] font-bold tracking-tight text-[#111827]">
            Studio de Agentes de IA
          </h1>
          <p className="mt-0.5 text-[13px] text-[#6B7280]">
            Configure prompts, critérios de pausa inteligente, modelos, RAG e tools por agente.
          </p>
        </div>

        <button
          type="button"
          onClick={handleCreateAgent}
          className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#4F6BFF] px-4 text-[12.5px] font-semibold text-white shadow-sm transition-colors hover:bg-[#3E58E6]"
        >
          <Plus className="h-4 w-4" />
          Novo Agente
        </button>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Lista de Agentes (4 cols) */}
        <div className="space-y-2.5 lg:col-span-4">
          {agents.map((ag) => {
            const isSelected = ag.id === activeAgent.id;
            return (
              <button
                key={ag.id}
                type="button"
                onClick={() => setSelectedId(ag.id)}
                className={`flex w-full flex-col gap-1.5 rounded-2xl border p-4 text-left transition-all ${
                  isSelected
                    ? 'border-[#4F6BFF] bg-[#EEF2FF]/60 shadow-xs'
                    : 'border-[#ECEEF2] bg-white hover:border-[#D1D5DB]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-2 text-[14px] font-bold text-[#111827]">
                    <Bot className="h-4 w-4 text-[#4F6BFF]" />
                    {ag.name}
                  </span>
                  {ag.is_default && (
                    <span className="rounded-full bg-[#4F6BFF] px-2 py-0.5 text-[10px] font-semibold text-white">
                      Padrão
                    </span>
                  )}
                </div>
                <p className="line-clamp-2 text-[12px] text-[#6B7280]">{ag.description}</p>
                <div className="mt-1 flex items-center justify-between text-[11px] font-medium text-[#6B7280]">
                  <span className="rounded bg-[#F3F4F6] px-2 py-0.5 text-[#374151]">
                    {ag.model_name}
                  </span>
                  <span className={ag.is_active ? 'text-[#16A34A]' : 'text-[#9CA3AF]'}>
                    {ag.is_active ? '● Ativo' : '○ Inativo'}
                  </span>
                </div>
              </button>
            );
          })}
        </div>

        {/* Editor do Agente (8 cols) */}
        <div className="space-y-4 rounded-2xl border border-[#ECEEF2] bg-white p-6 lg:col-span-8">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-[12px] font-semibold text-[#374151]">
                Nome do Agente
              </label>
              <input
                type="text"
                value={activeAgent.name}
                onChange={(e) => updateActive({ name: e.target.value })}
                className="mt-1.5 h-10 w-full rounded-xl border border-[#E5E7EB] bg-[#F8F9FB] px-3.5 text-[13px] text-[#111827] focus:border-[#4F6BFF] focus:bg-white focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-[12px] font-semibold text-[#374151]">
                Modelo de IA
              </label>
              <select
                value={activeAgent.model_name}
                onChange={(e) => updateActive({ model_name: e.target.value })}
                className="mt-1.5 h-10 w-full rounded-xl border border-[#E5E7EB] bg-[#F8F9FB] px-3.5 text-[13px] text-[#111827] focus:border-[#4F6BFF] focus:bg-white focus:outline-none"
              >
                <option value="gpt-4o-mini">OpenAI • gpt-4o-mini</option>
                <option value="gpt-4o">OpenAI • gpt-4o</option>
                <option value="claude-3-5-sonnet-latest">Anthropic • claude-3-5-sonnet</option>
                <option value="gemini-2.5-flash">Google • gemini-2.5-flash</option>
                <option value="llama-3.3-70b-versatile">Groq • llama-3.3-70b</option>
                <option value="deepseek-chat">DeepSeek • deepseek-chat</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label className="block text-[12px] font-semibold text-[#374151]">
                Temperatura ({activeAgent.temperature})
              </label>
              <input
                type="range"
                min="0"
                max="1"
                step="0.1"
                value={activeAgent.temperature}
                onChange={(e) => updateActive({ temperature: Number(e.target.value) })}
                className="mt-3 w-full accent-[#4F6BFF]"
              />
            </div>

            <div>
              <label className="block text-[12px] font-semibold text-[#374151]">
                Máx. Steps / Tool Calls
              </label>
              <input
                type="number"
                min={1}
                max={20}
                value={activeAgent.max_steps}
                onChange={(e) => updateActive({ max_steps: Number(e.target.value) })}
                className="mt-1.5 h-10 w-full rounded-xl border border-[#E5E7EB] bg-[#F8F9FB] px-3.5 text-[13px] text-[#111827] focus:border-[#4F6BFF] focus:bg-white focus:outline-none"
              />
            </div>

            <div className="flex items-end pb-2">
              <label className="flex cursor-pointer items-center gap-2 text-[13px] font-semibold text-[#374151]">
                <input
                  type="checkbox"
                  checked={activeAgent.is_active}
                  onChange={(e) => updateActive({ is_active: e.target.checked })}
                  className="h-4 w-4 rounded accent-[#4F6BFF]"
                />
                Agente Ativo
              </label>
            </div>
          </div>

          <div>
            <label className="block text-[12px] font-semibold text-[#374151]">
              System Prompt (Identidade &amp; Regras)
            </label>
            <textarea
              rows={3}
              value={activeAgent.system_prompt}
              onChange={(e) => updateActive({ system_prompt: e.target.value })}
              className="mt-1.5 w-full rounded-xl border border-[#E5E7EB] bg-[#F8F9FB] p-3 text-[13px] text-[#111827] focus:border-[#4F6BFF] focus:bg-white focus:outline-none"
            />
          </div>

          <div className="rounded-xl border border-[#E0E7FF] bg-[#EEF2FF]/60 p-4">
            <label className="flex items-center gap-1.5 text-[12px] font-bold text-[#2E44C4]">
              <ShieldAlert className="h-4 w-4 text-[#4F6BFF]" />
              Critérios de Pausa Inteligente (pause_and_open_case)
            </label>
            <textarea
              rows={2}
              value={activeAgent.pause_criteria}
              onChange={(e) => updateActive({ pause_criteria: e.target.value })}
              className="mt-2 w-full rounded-xl border border-[#C7D2FE] bg-white p-3 text-[12.5px] text-[#111827] focus:border-[#4F6BFF] focus:outline-none"
            />
          </div>

          {/* Tools & RAG */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <div className="mb-2 flex items-center gap-1.5 text-[12px] font-bold text-[#374151]">
                <Wrench className="h-3.5 w-3.5 text-[#4F6BFF]" />
                Tools Habilitadas
              </div>
              <div className="flex flex-wrap gap-1.5">
                {AVAILABLE_TOOLS.map((t) => {
                  const active = (activeAgent.tools ?? []).includes(t.id);
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => toggleTool(t.id, t.locked)}
                      className={`rounded-lg px-2.5 py-1.5 text-[11.5px] font-semibold transition-colors ${
                        active
                          ? 'bg-[#4F6BFF] text-white'
                          : 'border border-[#E5E7EB] bg-[#F8F9FB] text-[#4B5563] hover:bg-[#EEF2FF]'
                      } ${t.locked ? 'cursor-default opacity-90' : ''}`}
                    >
                      {t.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <div className="mb-2 flex items-center gap-1.5 text-[12px] font-bold text-[#374151]">
                <Database className="h-3.5 w-3.5 text-[#4F6BFF]" />
                Coleções RAG (pgvector)
              </div>
              <div className="flex flex-wrap gap-1.5">
                {AVAILABLE_COLLECTIONS.map((col) => {
                  const active = (activeAgent.collections ?? []).includes(col.id);
                  return (
                    <button
                      key={col.id}
                      type="button"
                      onClick={() => toggleCollection(col.id)}
                      className={`rounded-lg px-2.5 py-1.5 text-[11.5px] font-semibold transition-colors ${
                        active
                          ? 'bg-[#111827] text-white'
                          : 'border border-[#E5E7EB] bg-[#F8F9FB] text-[#4B5563] hover:bg-[#EEF2FF]'
                      }`}
                    >
                      {col.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="flex items-center justify-end gap-3 border-t border-[#F1F3F6] pt-4">
            {savedFeedback && (
              <span className="inline-flex items-center gap-1 text-[12.5px] font-semibold text-[#16A34A]">
                <Check className="h-4 w-4" /> Alterações salvas!
              </span>
            )}
            <button
              type="button"
              onClick={() => void handleSave()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#4F6BFF] px-5 py-2.5 text-[13px] font-semibold text-white shadow-sm transition-colors hover:bg-[#3E58E6]"
            >
              <Save className="h-4 w-4" />
              Salvar Agente
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

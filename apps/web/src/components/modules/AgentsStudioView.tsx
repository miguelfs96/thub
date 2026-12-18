import { useEffect, useState } from 'react';
import {
  Bot,
  Plus,
  Save,
  Check,
  ShieldAlert,
  Database,
  Wrench,
  AlertCircle,
  Loader2,
} from 'lucide-react';
import { apiFetch, getAuthToken } from '../../lib/api';

interface AgentItem {
  id: string;
  isNew?: boolean;
  name: string;
  description: string;
  provider_id: string | null;
  model_name: string;
  temperature: number;
  system_prompt: string;
  pause_criteria: string;
  fallback_queue_id: string | null;
  pause_transition_message: string;
  max_steps: number;
  is_default: boolean;
  is_active: boolean;
  tool_ids: string[];
  collection_ids: string[];
}

interface ProviderOption {
  id: string;
  display_name: string;
  provider_type: string;
  default_model: string;
}

interface ToolOption {
  id: string;
  name: string;
  description: string;
  tool_type: string;
}

interface QueueOption {
  id: string;
  name: string;
}

interface CollectionOption {
  id: string;
  name: string;
}

interface ApiAgentRow {
  id: string;
  name: string;
  description?: string | null;
  provider_id?: string | null;
  model_name?: string;
  temperature?: number | string;
  system_prompt?: string;
  pause_criteria?: string | null;
  fallback_queue_id?: string | null;
  pause_transition_message?: string | null;
  max_steps?: number;
  is_default?: boolean;
  is_active?: boolean;
  tool_ids?: string[];
  collection_ids?: string[];
}

function normalizeAgent(ag: ApiAgentRow): AgentItem {
  return {
    id: ag.id,
    name: ag.name ?? 'Agente',
    description: ag.description ?? '',
    provider_id: ag.provider_id ?? null,
    model_name: ag.model_name ?? 'gpt-4o-mini',
    temperature: Number(ag.temperature ?? 0.3),
    system_prompt: ag.system_prompt ?? '',
    pause_criteria: ag.pause_criteria ?? '',
    fallback_queue_id: ag.fallback_queue_id ?? null,
    pause_transition_message:
      ag.pause_transition_message ??
      'Um instante, estou validando essa informação com nossa equipe e já te retorno.',
    max_steps: Number(ag.max_steps ?? 6),
    is_default: Boolean(ag.is_default),
    is_active: ag.is_active !== false,
    tool_ids: Array.isArray(ag.tool_ids) ? ag.tool_ids : [],
    collection_ids: Array.isArray(ag.collection_ids) ? ag.collection_ids : [],
  };
}

export function AgentsStudioView() {
  const [agents, setAgents] = useState<AgentItem[]>([]);
  const [selectedId, setSelectedId] = useState<string>('');
  const [providers, setProviders] = useState<ProviderOption[]>([]);
  const [tools, setTools] = useState<ToolOption[]>([]);
  const [queues, setQueues] = useState<QueueOption[]>([]);
  const [collections, setCollections] = useState<CollectionOption[]>([]);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savedFeedback, setSavedFeedback] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!getAuthToken()) {
      setLoading(false);
      return;
    }

    Promise.all([
      apiFetch<{ agents: ApiAgentRow[] }>('/agents'),
      apiFetch<{ providers: ProviderOption[] }>('/providers'),
      apiFetch<{ tools: ToolOption[] }>('/tools'),
      apiFetch<{ queues: QueueOption[] }>('/queues'),
      apiFetch<{ collections: CollectionOption[] }>('/knowledge/collections'),
    ])
      .then(([agRes, provRes, toolRes, queueRes, colRes]) => {
        const normalized = (agRes.agents ?? []).map(normalizeAgent);
        setAgents(normalized);
        if (normalized.length > 0) setSelectedId(normalized[0].id);
        setProviders(provRes.providers ?? []);
        setTools(toolRes.tools ?? []);
        setQueues(queueRes.queues ?? []);
        setCollections(colRes.collections ?? []);
      })
      .catch((err) => {
        setErrorMsg(err instanceof Error ? err.message : 'Erro ao carregar dados do Studio.');
      })
      .finally(() => setLoading(false));
  }, []);

  const activeAgent = agents.find((a) => a.id === selectedId) ?? agents[0] ?? null;

  function updateActive(patch: Partial<AgentItem>) {
    if (!activeAgent) return;
    setAgents((prev) =>
      prev.map((a) => (a.id === activeAgent.id ? { ...a, ...patch } : a))
    );
  }

  function toggleTool(toolId: string, toolName: string) {
    if (!activeAgent || toolName === 'pause_and_open_case') return;
    const current = activeAgent.tool_ids ?? [];
    const exists = current.includes(toolId);
    updateActive({
      tool_ids: exists ? current.filter((id) => id !== toolId) : [...current, toolId],
    });
  }

  function toggleCollection(colId: string) {
    if (!activeAgent) return;
    const current = activeAgent.collection_ids ?? [];
    const exists = current.includes(colId);
    updateActive({
      collection_ids: exists ? current.filter((id) => id !== colId) : [...current, colId],
    });
  }

  function handleCreateAgent() {
    const pauseTool = tools.find((t) => t.name === 'pause_and_open_case');
    const defaultProvider = providers[0];
    const defaultQueue = queues[0];
    const tempId = `new-${Date.now()}`;

    const created: AgentItem = {
      id: tempId,
      isNew: true,
      name: '',
      description: '',
      provider_id: defaultProvider?.id ?? null,
      model_name: defaultProvider?.default_model ?? 'gpt-4o-mini',
      temperature: 0.3,
      system_prompt: '',
      pause_criteria: '',
      fallback_queue_id: defaultQueue?.id ?? null,
      pause_transition_message:
        'Um instante, estou validando essa informação com nossa equipe e já te retorno.',
      max_steps: 6,
      is_default: agents.length === 0,
      is_active: true,
      tool_ids: pauseTool ? [pauseTool.id] : [],
      collection_ids: [],
    };
    setErrorMsg(null);
    setAgents((prev) => [created, ...prev]);
    setSelectedId(tempId);
  }

  async function handleSave() {
    if (!activeAgent || saving) return;

    if (!activeAgent.name.trim()) {
      setErrorMsg('Campo obrigatório: informe o Nome do Agente.');
      return;
    }
    if (activeAgent.system_prompt.trim().length < 10) {
      setErrorMsg('Campo obrigatório: preencha o System Prompt (mínimo 10 caracteres).');
      return;
    }
    if (activeAgent.pause_criteria.trim().length < 10) {
      setErrorMsg('Campo obrigatório: defina os Guardrails e Critérios de Pausa da IA.');
      return;
    }

    setErrorMsg(null);
    setSaving(true);

    const payload = {
      name: activeAgent.name,
      description: activeAgent.description || null,
      provider_id: activeAgent.provider_id || null,
      model_name: activeAgent.model_name,
      temperature: Number(activeAgent.temperature),
      system_prompt: activeAgent.system_prompt,
      pause_criteria: activeAgent.pause_criteria || null,
      fallback_queue_id: activeAgent.fallback_queue_id || null,
      pause_transition_message: activeAgent.pause_transition_message || null,
      max_steps: Number(activeAgent.max_steps),
      is_default: activeAgent.is_default,
      is_active: activeAgent.is_active,
      tool_ids: activeAgent.tool_ids,
      collection_ids: activeAgent.collection_ids,
    };

    try {
      if (activeAgent.isNew) {
        const res = await apiFetch<{ agent: ApiAgentRow }>('/agents', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        const saved = normalizeAgent({
          ...res.agent,
          tool_ids: activeAgent.tool_ids,
          collection_ids: activeAgent.collection_ids,
        });
        setAgents((prev) => prev.map((a) => (a.id === activeAgent.id ? saved : a)));
        setSelectedId(saved.id);
      } else {
        await apiFetch(`/agents/${activeAgent.id}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
      }

      setSavedFeedback(true);
      setTimeout(() => setSavedFeedback(false), 2400);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erro ao salvar agente.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-[22px] font-bold tracking-tight text-[#111827]">
            Studio de Agentes de IA
          </h1>
          <p className="mt-0.5 text-[13px] text-[#6B7280]">
            Configure prompts, providers, critérios de pausa inteligente, RAG e tools por agente.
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

      {errorMsg && (
        <div className="flex items-center gap-2 rounded-2xl border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-[13px] font-medium text-[#DC2626]">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {loading ? (
        <div className="flex items-center justify-center rounded-2xl border border-[#ECEEF2] bg-white p-12 text-[13px] text-[#6B7280]">
          <Loader2 className="mr-2 h-4 w-4 animate-spin text-[#4F6BFF]" />
          Carregando agentes, tools e providers...
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          {/* Lista de Agentes (4 cols) */}
          <div className="space-y-2.5 lg:col-span-4">
            {agents.length === 0 ? (
              <div className="rounded-2xl border border-[#ECEEF2] bg-white p-6 text-center text-[13px] text-[#6B7280]">
                Nenhum agente cadastrado. Clique em <strong>Novo Agente</strong>.
              </div>
            ) : (
              agents.map((ag) => {
                const isSelected = ag.id === activeAgent?.id;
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
                    <p className="line-clamp-2 text-[12px] text-[#6B7280]">
                      {ag.description || 'Sem descrição'}
                    </p>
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
              })
            )}
          </div>

          {/* Editor do Agente (8 cols) */}
          {activeAgent && (
            <div className="space-y-4 rounded-2xl border border-[#ECEEF2] bg-white p-6 lg:col-span-8">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-[12px] font-semibold text-[#374151]">
                    Nome do Agente <span className="text-[#DC2626]">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={activeAgent.name}
                    onChange={(e) => updateActive({ name: e.target.value })}
                    placeholder="Ex.: Agente Comercial"
                    className="mt-1.5 h-10 w-full rounded-xl border border-[#E5E7EB] bg-[#F8F9FB] px-3.5 text-[13px] text-[#111827] focus:border-[#4F6BFF] focus:bg-white focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-[12px] font-semibold text-[#374151]">
                    Descrição
                  </label>
                  <input
                    type="text"
                    value={activeAgent.description}
                    onChange={(e) => updateActive({ description: e.target.value })}
                    placeholder="Ex.: Atendimento comercial e orçamentos"
                    className="mt-1.5 h-10 w-full rounded-xl border border-[#E5E7EB] bg-[#F8F9FB] px-3.5 text-[13px] text-[#111827] focus:border-[#4F6BFF] focus:bg-white focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div>
                  <label className="block text-[12px] font-semibold text-[#374151]">
                    Provider de IA
                  </label>
                  <select
                    value={activeAgent.provider_id ?? ''}
                    onChange={(e) => {
                      const prov = providers.find((p) => p.id === e.target.value);
                      updateActive({
                        provider_id: e.target.value || null,
                        ...(prov ? { model_name: prov.default_model } : {}),
                      });
                    }}
                    className="mt-1.5 h-10 w-full rounded-xl border border-[#E5E7EB] bg-[#F8F9FB] px-3 text-[13px] text-[#111827] focus:border-[#4F6BFF] focus:bg-white focus:outline-none"
                  >
                    <option value="">Usar padrão ativo</option>
                    {providers.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.display_name} ({p.provider_type})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[12px] font-semibold text-[#374151]">
                    Modelo
                  </label>
                  <input
                    type="text"
                    value={activeAgent.model_name}
                    onChange={(e) => updateActive({ model_name: e.target.value })}
                    className="mt-1.5 h-10 w-full rounded-xl border border-[#E5E7EB] bg-[#F8F9FB] px-3.5 text-[13px] text-[#111827] focus:border-[#4F6BFF] focus:bg-white focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-[12px] font-semibold text-[#374151]">
                    Fila de Destino (Casos)
                  </label>
                  <select
                    value={activeAgent.fallback_queue_id ?? ''}
                    onChange={(e) => updateActive({ fallback_queue_id: e.target.value || null })}
                    className="mt-1.5 h-10 w-full rounded-xl border border-[#E5E7EB] bg-[#F8F9FB] px-3 text-[13px] text-[#111827] focus:border-[#4F6BFF] focus:bg-white focus:outline-none"
                  >
                    <option value="">Sem fila padrão</option>
                    {queues.map((q) => (
                      <option key={q.id} value={q.id}>
                        {q.name}
                      </option>
                    ))}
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

                <div className="flex items-end gap-4 pb-2">
                  <label className="flex cursor-pointer items-center gap-2 text-[12.5px] font-semibold text-[#374151]">
                    <input
                      type="checkbox"
                      checked={activeAgent.is_active}
                      onChange={(e) => updateActive({ is_active: e.target.checked })}
                      className="h-4 w-4 rounded accent-[#4F6BFF]"
                    />
                    Ativo
                  </label>

                  <label className="flex cursor-pointer items-center gap-2 text-[12.5px] font-semibold text-[#374151]">
                    <input
                      type="checkbox"
                      checked={activeAgent.is_default}
                      onChange={(e) => updateActive({ is_default: e.target.checked })}
                      className="h-4 w-4 rounded accent-[#4F6BFF]"
                    />
                    Padrão
                  </label>
                </div>
              </div>

              <div>
                <label className="block text-[12px] font-semibold text-[#374151]">
                  System Prompt (Identidade &amp; Missão) <span className="text-[#DC2626]">*</span>
                </label>
                <textarea
                  rows={3}
                  required
                  value={activeAgent.system_prompt}
                  onChange={(e) => updateActive({ system_prompt: e.target.value })}
                  placeholder="Descreva quem é o agente, o tom de voz e como ele deve conduzir o atendimento..."
                  className="mt-1.5 w-full rounded-xl border border-[#E5E7EB] bg-[#F8F9FB] p-3 text-[13px] text-[#111827] focus:border-[#4F6BFF] focus:bg-white focus:outline-none"
                />
              </div>

              <div className="space-y-3 rounded-xl border border-[#E0E7FF] bg-[#EEF2FF]/60 p-4">
                <div>
                  <label className="flex items-center gap-1.5 text-[12px] font-bold text-[#2E44C4]">
                    <ShieldAlert className="h-4 w-4 text-[#4F6BFF]" />
                    Guardrails &amp; Critérios de Pausa (pause_and_open_case) <span className="text-[#DC2626]">*</span>
                  </label>
                  <textarea
                    rows={2}
                    required
                    value={activeAgent.pause_criteria}
                    onChange={(e) => updateActive({ pause_criteria: e.target.value })}
                    placeholder="Defina o que a IA NÃO pode fazer/prometer e quando deve pausar e abrir caso para um humano..."
                    className="mt-2 w-full rounded-xl border border-[#C7D2FE] bg-white p-3 text-[12.5px] text-[#111827] focus:border-[#4F6BFF] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[11.5px] font-semibold text-[#2E44C4]">
                    Mensagem de transição ao pausar (enviada ao cliente)
                  </label>
                  <input
                    type="text"
                    value={activeAgent.pause_transition_message}
                    onChange={(e) => updateActive({ pause_transition_message: e.target.value })}
                    className="mt-1 h-9 w-full rounded-xl border border-[#C7D2FE] bg-white px-3 text-[12.5px] text-[#111827] focus:border-[#4F6BFF] focus:outline-none"
                  />
                </div>
              </div>

              {/* Tools & RAG reais da API */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <div className="mb-2 flex items-center justify-between text-[12px] font-bold text-[#374151]">
                    <span className="inline-flex items-center gap-1.5">
                      <Wrench className="h-3.5 w-3.5 text-[#4F6BFF]" />
                      Tools Disponíveis para Adicionar
                    </span>
                    <span className="text-[11px] font-medium text-[#6B7280]">
                      {(activeAgent.tool_ids ?? []).length} vinculadas
                    </span>
                  </div>
                  <div className="max-h-56 space-y-1.5 overflow-y-auto pr-1">
                    {tools.map((t) => {
                      const isLocked = t.name === 'pause_and_open_case';
                      const active = isLocked || (activeAgent.tool_ids ?? []).includes(t.id);
                      return (
                        <label
                          key={t.id}
                          className={`flex cursor-pointer items-start gap-2.5 rounded-xl border p-2.5 transition-colors ${
                            active
                              ? 'border-[#4F6BFF]/40 bg-[#EEF2FF]/70'
                              : 'border-[#E5E7EB] bg-[#F8F9FB] hover:border-[#C7D2FE]'
                          } ${isLocked ? 'cursor-default' : ''}`}
                        >
                          <input
                            type="checkbox"
                            checked={active}
                            disabled={isLocked}
                            onChange={() => toggleTool(t.id, t.name)}
                            className="mt-0.5 h-4 w-4 rounded accent-[#4F6BFF]"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-1">
                              <span className="truncate font-mono text-[12px] font-bold text-[#111827]">
                                {t.name}
                              </span>
                              <span className="shrink-0 rounded bg-white px-1.5 py-0.5 text-[10px] font-semibold uppercase text-[#4F6BFF]">
                                {isLocked ? 'obrigatória' : t.tool_type}
                              </span>
                            </div>
                            <p className="mt-0.5 line-clamp-2 text-[11px] text-[#6B7280]">
                              {t.description}
                            </p>
                          </div>
                        </label>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <div className="mb-2 flex items-center gap-1.5 text-[12px] font-bold text-[#374151]">
                    <Database className="h-3.5 w-3.5 text-[#4F6BFF]" />
                    Coleções RAG (pgvector)
                  </div>
                  {collections.length === 0 ? (
                    <div className="text-[12px] text-[#9CA3AF]">
                      Nenhuma coleção criada em Base RAG.
                    </div>
                  ) : (
                    <div className="flex flex-wrap gap-1.5">
                      {collections.map((col) => {
                        const active = (activeAgent.collection_ids ?? []).includes(col.id);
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
                            {col.name}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>

              <div className="flex items-center justify-end gap-3 border-t border-[#F1F3F6] pt-4">
                {savedFeedback && (
                  <span className="inline-flex items-center gap-1 text-[12.5px] font-semibold text-[#16A34A]">
                    <Check className="h-4 w-4" /> Agente salvo com sucesso!
                  </span>
                )}
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleSave()}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#4F6BFF] px-5 py-2.5 text-[13px] font-semibold text-white shadow-sm transition-colors hover:bg-[#3E58E6] disabled:opacity-60"
                >
                  {saving ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Save className="h-4 w-4" />
                  )}
                  Salvar Agente
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

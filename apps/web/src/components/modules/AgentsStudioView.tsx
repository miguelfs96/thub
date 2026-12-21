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
  Clock,
  Split,
  Sparkles,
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

  // Ritmo de resposta e divisão de mensagens (compartilhado via /settings/ai-control)
  const [pacing, setPacing] = useState({
    response_delay_ms: 1500,
    split_messages: true,
    max_chunk_chars: 400,
    chunk_delay_ms: 1200,
    max_chunks: 4,
    typing_simulation: true,
  });
  const [guardrails, setGuardrails] = useState({
    reception_only: true,
    no_price_promises: true,
    no_unconfirmed_schedule: true,
    no_negotiation: false,
    no_clinical_claims: false,
    disclose_ai_identity: true,
    no_internal_leaks: true,
  });
  const [savingPacing, setSavingPacing] = useState(false);
  const [pacingSaved, setPacingSaved] = useState(false);

  // Construtor rápido de instruções (preenche o System Prompt de forma estruturada)
  const [showBuilder, setShowBuilder] = useState(false);
  const [instPersona, setInstPersona] = useState('');
  const [instTone, setInstTone] = useState('Amigável, claro e objetivo (sem textos longos)');
  const [instObjective, setInstObjective] = useState('');
  const [instRules, setInstRules] = useState('');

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
      apiFetch<{
        response_delay_ms?: number;
        split_messages?: boolean;
        max_chunk_chars?: number;
        chunk_delay_ms?: number;
        max_chunks?: number;
        typing_simulation?: boolean;
        guardrails?: Partial<typeof guardrails>;
      }>('/settings/ai-control').catch(() => null),
    ])
      .then(([agRes, provRes, toolRes, queueRes, colRes, pacingRes]) => {
        const normalized = (agRes.agents ?? []).map(normalizeAgent);
        setAgents(normalized);
        if (normalized.length > 0) setSelectedId(normalized[0].id);
        setProviders(provRes.providers ?? []);
        setTools(toolRes.tools ?? []);
        setQueues(queueRes.queues ?? []);
        setCollections(colRes.collections ?? []);
        if (pacingRes) {
          setPacing({
            response_delay_ms: pacingRes.response_delay_ms ?? 1500,
            split_messages: pacingRes.split_messages ?? true,
            max_chunk_chars: pacingRes.max_chunk_chars ?? 400,
            chunk_delay_ms: pacingRes.chunk_delay_ms ?? 1200,
            max_chunks: pacingRes.max_chunks ?? 4,
            typing_simulation: pacingRes.typing_simulation ?? true,
          });
          if (pacingRes.guardrails) {
            setGuardrails((prev) => ({ ...prev, ...pacingRes.guardrails }));
          }
        }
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

  async function handleSavePacing() {
    setSavingPacing(true);
    setErrorMsg(null);
    const clamp = (v: number, min: number, max: number, fallback: number) =>
      Number.isFinite(v) ? Math.min(max, Math.max(min, Math.round(v))) : fallback;
    const payload = {
      response_delay_ms: clamp(pacing.response_delay_ms, 0, 30_000, 1500),
      split_messages: Boolean(pacing.split_messages),
      max_chunk_chars: clamp(pacing.max_chunk_chars, 100, 2000, 400),
      chunk_delay_ms: clamp(pacing.chunk_delay_ms, 0, 10_000, 1200),
      max_chunks: clamp(pacing.max_chunks, 1, 8, 4),
      typing_simulation: Boolean(pacing.typing_simulation),
      guardrails,
    };
    try {
      const updated = await apiFetch<typeof pacing & { guardrails?: typeof guardrails }>('/settings/ai-control', {
        method: 'PATCH',
        body: JSON.stringify(payload),
      });
      setPacing((prev) => ({ ...prev, ...payload, ...updated }));
      if (updated.guardrails) setGuardrails((prev) => ({ ...prev, ...updated.guardrails }));
      setPacingSaved(true);
      setTimeout(() => setPacingSaved(false), 2000);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erro ao salvar ritmo de resposta.');
    } finally {
      setSavingPacing(false);
    }
  }

  async function toggleGuardrail(key: keyof typeof guardrails) {
    const next = { ...guardrails, [key]: !guardrails[key] };
    setGuardrails(next);
    try {
      await apiFetch('/settings/ai-control', {
        method: 'PATCH',
        body: JSON.stringify({ guardrails: next }),
      });
    } catch (err) {
      setGuardrails(guardrails);
      setErrorMsg(err instanceof Error ? err.message : 'Erro ao atualizar regra de segurança.');
    }
  }

  function applyInstructionBuilder() {
    if (!activeAgent) return;
    const sections = [
      instPersona.trim() ? `## Identidade / Persona\n${instPersona.trim()}` : '',
      instTone.trim() ? `## Tom de Voz & Estilo\n${instTone.trim()}` : '',
      instObjective.trim() ? `## Objetivo Principal (O que fazer)\n${instObjective.trim()}` : '',
      instRules.trim() ? `## Regras e Limites (O que NÃO fazer)\n${instRules.trim()}` : '',
      `## Formato das Respostas\n- Responda de forma natural, direta e humana.\n- Use frases curtas para facilitar a leitura no WhatsApp.`,
    ].filter(Boolean);
    updateActive({ system_prompt: sections.join('\n\n') });
    setShowBuilder(false);
  }

  function toggleTool(toolId: string, toolName: string) {
    if (
      !activeAgent ||
      toolName === 'pause_and_open_case' ||
      toolName === 'move_kanban_stage' ||
      toolName === 'update_contact_info' ||
      toolName === 'search_business_catalog'
    ) {
      return;
    }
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
    const nativeTools = tools
      .filter((t) =>
        [
          'pause_and_open_case',
          'move_kanban_stage',
          'update_contact_info',
          'search_business_catalog',
        ].includes(t.name)
      )
      .map((t) => t.id);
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
      system_prompt:
        'Você atua exclusivamente na recepção e triagem inicial da empresa. Acolha o cliente com cordialidade, entenda o que ele precisa, colete os dados básicos (nome e resumo da solicitação), consulte horários/agende quando aplicável e encaminhe demandas de resolução ou análise para a equipe responsável.',
      pause_criteria:
        'Nunca tente resolver o problema do cliente por conta própria. Após recepcionar e entender a demanda (ou caso não haja resposta institucional na base RAG, ou o cliente peça um especialista), acione pause_and_open_case com o resumo completo.',
      fallback_queue_id: defaultQueue?.id ?? null,
      pause_transition_message:
        'Perfeito! Já registrei as informações do seu atendimento e encaminhei para nossa equipe responsável dar sequência.',
      max_steps: 6,
      is_default: agents.length === 0,
      is_active: true,
      tool_ids: nativeTools,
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
          className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#126B55] px-4 text-[12.5px] font-semibold text-white shadow-sm transition-colors hover:bg-[#0E5644]"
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
        <div className="flex items-center justify-center rounded-2xl border border-[#DCE5E2] bg-white p-12 text-[13px] text-[#6B7280]">
          <Loader2 className="mr-2 h-4 w-4 animate-spin text-[#126B55]" />
          Carregando agentes, tools e providers...
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          {/* Lista de Agentes (4 cols) */}
          <div className="space-y-2.5 lg:col-span-4">
            {agents.length === 0 ? (
              <div className="rounded-2xl border border-[#DCE5E2] bg-white p-6 text-center text-[13px] text-[#6B7280]">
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
                        ? 'border-[#126B55] bg-[#E9F3F0]/60 shadow-xs'
                        : 'border-[#DCE5E2] bg-white hover:border-[#D1D5DB]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="flex items-center gap-2 text-[14px] font-bold text-[#111827]">
                        <Bot className="h-4 w-4 text-[#126B55]" />
                        {ag.name}
                      </span>
                      {ag.is_default && (
                        <span className="rounded-full bg-[#126B55] px-2 py-0.5 text-[10px] font-semibold text-white">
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
            <div className="space-y-4 rounded-2xl border border-[#DCE5E2] bg-white p-6 lg:col-span-8">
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
                    className="mt-1.5 h-10 w-full rounded-xl border border-[#E5E7EB] bg-[#F6F8F7] px-3.5 text-[13px] text-[#111827] focus:border-[#126B55] focus:bg-white focus:outline-none"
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
                    className="mt-1.5 h-10 w-full rounded-xl border border-[#E5E7EB] bg-[#F6F8F7] px-3.5 text-[13px] text-[#111827] focus:border-[#126B55] focus:bg-white focus:outline-none"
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
                    className="mt-1.5 h-10 w-full rounded-xl border border-[#E5E7EB] bg-[#F6F8F7] px-3 text-[13px] text-[#111827] focus:border-[#126B55] focus:bg-white focus:outline-none"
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
                    className="mt-1.5 h-10 w-full rounded-xl border border-[#E5E7EB] bg-[#F6F8F7] px-3.5 text-[13px] text-[#111827] focus:border-[#126B55] focus:bg-white focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-[12px] font-semibold text-[#374151]">
                    Fila de Destino (Casos)
                  </label>
                  <select
                    value={activeAgent.fallback_queue_id ?? ''}
                    onChange={(e) => updateActive({ fallback_queue_id: e.target.value || null })}
                    className="mt-1.5 h-10 w-full rounded-xl border border-[#E5E7EB] bg-[#F6F8F7] px-3 text-[13px] text-[#111827] focus:border-[#126B55] focus:bg-white focus:outline-none"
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
                    className="mt-3 w-full accent-[#126B55]"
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
                    className="mt-1.5 h-10 w-full rounded-xl border border-[#E5E7EB] bg-[#F6F8F7] px-3.5 text-[13px] text-[#111827] focus:border-[#126B55] focus:bg-white focus:outline-none"
                  />
                </div>

                <div className="flex items-end gap-4 pb-2">
                  <label className="flex cursor-pointer items-center gap-2 text-[12.5px] font-semibold text-[#374151]">
                    <input
                      type="checkbox"
                      checked={activeAgent.is_active}
                      onChange={(e) => updateActive({ is_active: e.target.checked })}
                      className="h-4 w-4 rounded accent-[#126B55]"
                    />
                    Ativo
                  </label>

                  <label className="flex cursor-pointer items-center gap-2 text-[12.5px] font-semibold text-[#374151]">
                    <input
                      type="checkbox"
                      checked={activeAgent.is_default}
                      onChange={(e) => updateActive({ is_default: e.target.checked })}
                      className="h-4 w-4 rounded accent-[#126B55]"
                    />
                    Padrão
                  </label>
                </div>
              </div>

              {/* Ritmo de Resposta & Divisão de Mensagens */}
              <div className="space-y-3 rounded-xl border border-[#DCE5E2] bg-[#F4F7F5] p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-[12.5px] font-bold text-[#1F3028]">
                    <Clock className="h-4 w-4 text-[#126B55]" />
                    Ritmo de Resposta &amp; Mensagens Divididas
                  </div>
                  <button
                    type="button"
                    disabled={savingPacing}
                    onClick={() => void handleSavePacing()}
                    className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#126B55] px-3 text-[11.5px] font-semibold text-white transition-colors hover:bg-[#0E5644] disabled:opacity-60"
                  >
                    {savingPacing ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : pacingSaved ? (
                      <Check className="h-3.5 w-3.5" />
                    ) : (
                      <Save className="h-3.5 w-3.5" />
                    )}
                    {pacingSaved ? 'Salvo!' : 'Salvar ritmo'}
                  </button>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <div>
                    <label className="block text-[11.5px] font-semibold text-[#34423D]">
                      Tempo p/ responder (ms)
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={30000}
                      step={250}
                      value={pacing.response_delay_ms}
                      onChange={(e) => setPacing((p) => ({ ...p, response_delay_ms: Number(e.target.value) }))}
                      className="mt-1 h-9 w-full rounded-lg border border-[#CDD8D3] bg-white px-2.5 text-[12.5px] text-[#111827] tabular-nums focus:border-[#126B55] focus:outline-none"
                    />
                    <span className="mt-0.5 block text-[10.5px] text-[#64746C]">
                      {(pacing.response_delay_ms / 1000).toFixed(1)}s antes de enviar
                    </span>
                  </div>

                  <div>
                    <label className="block text-[11.5px] font-semibold text-[#34423D]">
                      Intervalo entre blocos (ms)
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={10000}
                      step={200}
                      value={pacing.chunk_delay_ms}
                      onChange={(e) => setPacing((p) => ({ ...p, chunk_delay_ms: Number(e.target.value) }))}
                      className="mt-1 h-9 w-full rounded-lg border border-[#CDD8D3] bg-white px-2.5 text-[12.5px] text-[#111827] tabular-nums focus:border-[#126B55] focus:outline-none"
                    />
                    <span className="mt-0.5 block text-[10.5px] text-[#64746C]">
                      {(pacing.chunk_delay_ms / 1000).toFixed(1)}s entre mensagens
                    </span>
                  </div>

                  <div>
                    <label className="block text-[11.5px] font-semibold text-[#34423D]">
                      Máx. caracteres / bloco
                    </label>
                    <input
                      type="number"
                      min={100}
                      max={2000}
                      step={50}
                      value={pacing.max_chunk_chars}
                      onChange={(e) => setPacing((p) => ({ ...p, max_chunk_chars: Number(e.target.value) }))}
                      className="mt-1 h-9 w-full rounded-lg border border-[#CDD8D3] bg-white px-2.5 text-[12.5px] text-[#111827] tabular-nums focus:border-[#126B55] focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-[11.5px] font-semibold text-[#34423D]">
                      Máx. de blocos
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={8}
                      value={pacing.max_chunks}
                      onChange={(e) => setPacing((p) => ({ ...p, max_chunks: Number(e.target.value) }))}
                      className="mt-1 h-9 w-full rounded-lg border border-[#CDD8D3] bg-white px-2.5 text-[12.5px] text-[#111827] tabular-nums focus:border-[#126B55] focus:outline-none"
                    />
                  </div>
                </div>

                <label className="inline-flex cursor-pointer items-center gap-2 text-[12px] font-medium text-[#1F3028]">
                  <input
                    type="checkbox"
                    checked={pacing.split_messages}
                    onChange={(e) => setPacing((p) => ({ ...p, split_messages: e.target.checked }))}
                    className="h-4 w-4 rounded accent-[#126B55]"
                  />
                  <Split className="h-3.5 w-3.5 text-[#126B55]" />
                  Dividir respostas longas automaticamente em mensagens menores
                </label>
              </div>

              {/* Construtor rápido + System Prompt */}
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="block text-[12px] font-semibold text-[#374151]">
                    System Prompt (Identidade &amp; Missão) <span className="text-[#DC2626]">*</span>
                  </label>
                  <button
                    type="button"
                    onClick={() => setShowBuilder((v) => !v)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#B8D6CB] bg-[#E9F3F0] px-2.5 py-1 text-[11.5px] font-semibold text-[#126B55] transition-colors hover:bg-[#D6EAE3]"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    {showBuilder ? 'Fechar assistente' : 'Montar por campos'}
                  </button>
                </div>

                {showBuilder && (
                  <div className="space-y-3 rounded-xl border border-[#D6EAE3] bg-[#F4F7F5] p-4">
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div>
                        <label className="block text-[11.5px] font-semibold text-[#34423D]">
                          Quem é o agente (Persona)
                        </label>
                        <input
                          type="text"
                          value={instPersona}
                          onChange={(e) => setInstPersona(e.target.value)}
                          placeholder="Ex.: Você é a Ana, atendente da Barbearia Silva."
                          className="mt-1 h-9 w-full rounded-lg border border-[#CDD8D3] bg-white px-3 text-[12.5px] focus:border-[#126B55] focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-[11.5px] font-semibold text-[#34423D]">
                          Tom de voz e estilo
                        </label>
                        <input
                          type="text"
                          value={instTone}
                          onChange={(e) => setInstTone(e.target.value)}
                          placeholder="Ex.: Amigável, direto, sem textos longos."
                          className="mt-1 h-9 w-full rounded-lg border border-[#CDD8D3] bg-white px-3 text-[12.5px] focus:border-[#126B55] focus:outline-none"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="block text-[11.5px] font-semibold text-[#34423D]">
                        Objetivo principal (o que o agente deve fazer)
                      </label>
                      <textarea
                        rows={2}
                        value={instObjective}
                        onChange={(e) => setInstObjective(e.target.value)}
                        placeholder="Ex.: Tirar dúvidas de horários e serviços, confirmar agendamentos e coletar nome + data desejada."
                        className="mt-1 w-full rounded-lg border border-[#CDD8D3] bg-white p-2.5 text-[12.5px] focus:border-[#126B55] focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-[11.5px] font-semibold text-[#34423D]">
                        Regras e restrições (o que NÃO fazer)
                      </label>
                      <textarea
                        rows={2}
                        value={instRules}
                        onChange={(e) => setInstRules(e.target.value)}
                        placeholder="Ex.: Nunca inventar preços ou descontos. Não prometer horário sem confirmar."
                        className="mt-1 w-full rounded-lg border border-[#CDD8D3] bg-white p-2.5 text-[12.5px] focus:border-[#126B55] focus:outline-none"
                      />
                    </div>
                    <div className="flex justify-end">
                      <button
                        type="button"
                        onClick={applyInstructionBuilder}
                        className="inline-flex h-8.5 items-center gap-1.5 rounded-lg bg-[#126B55] px-3.5 text-[12px] font-semibold text-white hover:bg-[#0E5644]"
                      >
                        <Sparkles className="h-3.5 w-3.5" />
                        Aplicar no System Prompt
                      </button>
                    </div>
                  </div>
                )}

                <textarea
                  rows={5}
                  required
                  value={activeAgent.system_prompt}
                  onChange={(e) => updateActive({ system_prompt: e.target.value })}
                  placeholder="Descreva quem é o agente, o tom de voz e como ele deve conduzir o atendimento..."
                  className="w-full rounded-xl border border-[#E5E7EB] bg-[#F6F8F7] p-3 text-[13px] text-[#111827] focus:border-[#126B55] focus:bg-white focus:outline-none"
                />
              </div>

              <div className="space-y-3 rounded-xl border border-[#D6EAE3] bg-[#E9F3F0]/60 p-4">
                <div>
                  <label className="flex items-center gap-1.5 text-[12px] font-bold text-[#0B4335]">
                    <ShieldAlert className="h-4 w-4 text-[#126B55]" />
                    Guardrails &amp; Critérios de Pausa (pause_and_open_case) <span className="text-[#DC2626]">*</span>
                  </label>
                  <textarea
                    rows={2}
                    required
                    value={activeAgent.pause_criteria}
                    onChange={(e) => updateActive({ pause_criteria: e.target.value })}
                    placeholder="Defina o que a IA NÃO pode fazer/prometer e quando deve pausar e abrir caso para um humano..."
                    className="mt-2 w-full rounded-xl border border-[#B8D6CB] bg-white p-3 text-[12.5px] text-[#111827] focus:border-[#126B55] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[11.5px] font-semibold text-[#0B4335]">
                    Mensagem de transição ao pausar (enviada ao cliente)
                  </label>
                  <input
                    type="text"
                    value={activeAgent.pause_transition_message}
                    onChange={(e) => updateActive({ pause_transition_message: e.target.value })}
                    className="mt-1 h-9 w-full rounded-xl border border-[#B8D6CB] bg-white px-3 text-[12.5px] text-[#111827] focus:border-[#126B55] focus:outline-none"
                  />
                </div>
              </div>

              {/* Tools & RAG reais da API */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <div className="mb-2 flex items-center justify-between text-[12px] font-bold text-[#374151]">
                    <span className="inline-flex items-center gap-1.5">
                      <Wrench className="h-3.5 w-3.5 text-[#126B55]" />
                      Tools Disponíveis para Adicionar
                    </span>
                    <span className="text-[11px] font-medium text-[#6B7280]">
                      {(activeAgent.tool_ids ?? []).length} vinculadas
                    </span>
                  </div>
                  <div className="max-h-56 space-y-1.5 overflow-y-auto pr-1">
                    {tools.map((t) => {
                      const isLocked =
                        t.name === 'pause_and_open_case' ||
                        t.name === 'move_kanban_stage' ||
                        t.name === 'update_contact_info' ||
                        t.name === 'search_business_catalog';
                      const active = isLocked || (activeAgent.tool_ids ?? []).includes(t.id);
                      return (
                        <label
                          key={t.id}
                          className={`flex cursor-pointer items-start gap-2.5 rounded-xl border p-2.5 transition-colors ${
                            active
                              ? 'border-[#126B55]/40 bg-[#E9F3F0]/70'
                              : 'border-[#E5E7EB] bg-[#F6F8F7] hover:border-[#B8D6CB]'
                          } ${isLocked ? 'cursor-default' : ''}`}
                        >
                          <input
                            type="checkbox"
                            checked={active}
                            disabled={isLocked}
                            onChange={() => toggleTool(t.id, t.name)}
                            className="mt-0.5 h-4 w-4 rounded accent-[#126B55]"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-1">
                              <span className="truncate font-mono text-[12px] font-bold text-[#111827]">
                                {t.name}
                              </span>
                              <span className="shrink-0 rounded bg-white px-1.5 py-0.5 text-[10px] font-semibold uppercase text-[#126B55]">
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
                    <Database className="h-3.5 w-3.5 text-[#126B55]" />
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
                                : 'border border-[#E5E7EB] bg-[#F6F8F7] text-[#4B5563] hover:bg-[#E9F3F0]'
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
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#126B55] px-5 py-2.5 text-[13px] font-semibold text-white shadow-sm transition-colors hover:bg-[#0E5644] disabled:opacity-60"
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

      {/* Transparência total: O que o agente já sabe fazer x O que ele nunca faz */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="rounded-2xl border border-[#DCE5E2] bg-white p-5">
          <h2 className="text-[15px] font-bold text-[#1F3028]">O que ele já sabe fazer</h2>
          <ul className="mt-3.5 space-y-2 text-[12.5px] leading-relaxed text-[#43534B]">
            {[
              'Consultar o que a empresa atende na base de conhecimento (RAG)',
              'Ver horários livres na agenda para qualquer data (check_available_slots)',
              'Ver os compromissos futuros marcados do cliente',
              'Verificar conflito de horário e marcar reunião ou atendimento',
              'Remarcar um compromisso para nova data e hora',
              'Cancelar um compromisso com registro do motivo',
              'Anotar e atualizar dados do cliente (nome e telefone)',
              'Ler em tempo real todas as etapas (stages) do funil Kanban',
              'Criar e mover oportunidades de etapa em silêncio no background',
              'Adicionar etiquetas (tags) na conversa',
              'Pausar e abrir caso para atendimento humano quando tiver dúvida',
              'Usar orientações confirmadas pela equipe humana na mesma conversa',
              'Transferir para fila humana ou para outro agente especialista',
              'Executar integrações HTTP/webhooks configuradas nas Tools',
            ].map((item) => (
              <li key={item} className="flex items-start gap-2">
                <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#126B55]" aria-hidden="true" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="rounded-2xl border border-[#DCE5E2] bg-white p-5">
          <h2 className="text-[15px] font-bold text-[#1F3028]">O que ele nunca faz</h2>
          <ul className="mt-3.5 space-y-2 text-[12.5px] leading-relaxed text-[#43534B]">
            {[
              'Atuar estritamente na recepção e triagem, sem tentar solucionar o problema por conta própria',
              'Insistir com quem pediu para parar ou cancelar contato',
              'Disparar mensagens sem espaçar o envio (respeita o ritmo configurado)',
              'Prometer atendimento humano sem abrir caso de verdade',
              'Afirmar registro ou agendamento que a ferramenta não confirmou',
              'Vazar dados de outra empresa (bancos totalmente isolados)',
            ].map((item) => (
              <li key={item} className="flex items-start gap-2">
                <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#DC2626]" aria-hidden="true" />
                <span>{item}</span>
              </li>
            ))}
          </ul>

          <div className="mt-4 space-y-2 border-t border-[#DCE5E2] pt-3.5">
            <p className="text-[11px] font-semibold tracking-wide text-[#64746C] uppercase">
              Conferências configuráveis (esta empresa)
            </p>
            {(
              [
                {
                  key: 'reception_only',
                  label:
                    'Modo Recepção: apenas recepcionar, qualificar e agendar/encaminhar (nunca tentar resolver o problema)',
                },
                { key: 'no_internal_leaks', label: 'Esconder etapas do funil, Kanban, tools e notas internas' },
                { key: 'no_price_promises', label: 'Não prometer preço, desconto ou prazo por conta própria' },
                { key: 'no_unconfirmed_schedule', label: 'Não oferecer ou confirmar horário sem checar a agenda' },
                { key: 'disclose_ai_identity', label: 'Não esconder que é um assistente virtual quando perguntarem' },
                { key: 'no_negotiation', label: 'Não negociar valores no lugar da equipe humana' },
                { key: 'no_clinical_claims', label: 'Não fazer afirmações clínicas ou diagnósticos' },
              ] as const
            ).map((rule) => (
              <label key={rule.key} className="flex cursor-pointer items-center justify-between gap-3 rounded-lg bg-[#F4F7F5] px-3 py-2 text-[12px] text-[#1F3028]">
                <span>{rule.label}</span>
                <input
                  type="checkbox"
                  checked={guardrails[rule.key]}
                  onChange={() => void toggleGuardrail(rule.key)}
                  className="h-4 w-4 shrink-0 rounded accent-[#126B55]"
                />
              </label>
            ))}
          </div>

          <p className="mt-3 text-[11.5px] leading-relaxed text-[#64746C]">
            Essas conferências são aplicadas antes de cada resposta sair. As cinco primeiras rodam sempre; os interruptores acima salvam automaticamente para esta empresa.
          </p>
        </div>
      </div>
    </div>
  );
}

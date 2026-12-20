import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  Database,
  Sparkles,
  UserCheck,
  XCircle,
  Clock,
} from 'lucide-react';
import type { AiCaseReason, AiCaseStatus } from '@omnihub/shared';
import { apiFetch, getAuthToken } from '../../lib/api';
import { INITIAL_AI_CASES, type AiCaseItem } from '../../data/mockCases';

interface AiCasesViewProps {
  globalSearch: string;
  onOpenInbox: () => void;
}

const REASON_META: Record<AiCaseReason, { label: string; badge: string }> = {
  no_knowledge: { label: 'Sem Conhecimento (RAG)', badge: 'bg-[#E9F3F0] text-[#126B55]' },
  cannot_complete_task: { label: 'Exceção de Política', badge: 'bg-[#FEF3C7] text-[#B45309]' },
  tool_error: { label: 'Falha em Tool', badge: 'bg-[#FEE2E2] text-[#DC2626]' },
  user_requested_human: { label: 'Pediu Humano', badge: 'bg-[#F3F4F6] text-[#374151]' },
};

const STATUS_META: Record<AiCaseStatus, { label: string; badge: string }> = {
  open: { label: 'Aberto', badge: 'bg-[#FEE2E2] text-[#DC2626]' },
  in_review: { label: 'Em Revisão', badge: 'bg-[#FEF3C7] text-[#B45309]' },
  resolved_resumed_ai: { label: 'IA Retomada', badge: 'bg-[#DCFCE7] text-[#15803D]' },
  resolved_human_takeover: { label: 'Assumido Humano', badge: 'bg-[#E9F3F0] text-[#126B55]' },
  closed: { label: 'Encerrado', badge: 'bg-[#E5E7EB] text-[#4B5563]' },
};

export function AiCasesView({ globalSearch, onOpenInbox }: AiCasesViewProps) {
  const [cases, setCases] = useState<AiCaseItem[]>(() =>
    getAuthToken() ? [] : INITIAL_AI_CASES
  );
  const [selectedId, setSelectedId] = useState<string>(
    () => (getAuthToken() ? '' : INITIAL_AI_CASES[0].id)
  );
  const [filter, setFilter] = useState<'open' | 'resolved'>('open');
  const [instruction, setInstruction] = useState('');
  const [saveToRag, setSaveToRag] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!getAuthToken()) return;
    apiFetch<{ cases: AiCaseItem[] }>('/cases')
      .then((res) => {
        const list = res.cases ?? [];
        setCases(list);
        if (list.length > 0) {
          setSelectedId(list[0].id);
        }
      })
      .catch(() => {});
  }, []);

  const filteredCases = useMemo(() => {
    const q = globalSearch.trim().toLowerCase();
    return cases.filter((c) => {
      const isOpen = c.status === 'open' || c.status === 'in_review';
      const matchesTab = filter === 'open' ? isOpen : !isOpen;
      const matchesQuery =
        !q ||
        c.contact_name.toLowerCase().includes(q) ||
        c.agent_question.toLowerCase().includes(q) ||
        c.queue_name.toLowerCase().includes(q);
      return matchesTab && matchesQuery;
    });
  }, [cases, filter, globalSearch]);

  const activeCase = useMemo(
    () => cases.find((c) => c.id === selectedId) ?? filteredCases[0] ?? null,
    [cases, selectedId, filteredCases]
  );

  async function handleResolve(
    action: 'instruct_and_resume' | 'takeover_human' | 'resolve_and_close'
  ) {
    if (!activeCase || submitting) return;
    if (action === 'instruct_and_resume' && !instruction.trim()) return;

    setSubmitting(true);

    const nextStatus: AiCaseStatus =
      action === 'instruct_and_resume'
        ? 'resolved_resumed_ai'
        : action === 'takeover_human'
          ? 'resolved_human_takeover'
          : 'closed';

    if (getAuthToken()) {
      await apiFetch(`/cases/${activeCase.id}/resolve`, {
        method: 'POST',
        body: JSON.stringify({
          action,
          human_instruction: instruction.trim() || undefined,
          save_to_knowledge: saveToRag,
        }),
      }).catch(() => {});
    }

    setCases((prev) =>
      prev.map((c) =>
        c.id === activeCase.id
          ? {
              ...c,
              status: nextStatus,
              human_instruction: instruction.trim() || c.human_instruction,
              saved_to_knowledge: saveToRag,
            }
          : c
      )
    );

    setInstruction('');
    setSaveToRag(false);
    setSubmitting(false);

    if (action === 'takeover_human') {
      onOpenInbox();
    }
  }

  const openCount = cases.filter((c) => c.status === 'open' || c.status === 'in_review').length;

  return (
    <div className="space-y-4">
      {/* Header da Página */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-[22px] font-bold tracking-tight text-[#111827]">
            Casos da IA (Escalonamentos)
          </h1>
          <p className="mt-0.5 text-[13px] text-[#6B7280]">
            Conversas pausadas automaticamente via <code className="rounded bg-[#E9F3F0] px-1.5 py-0.5 text-[11.5px] font-semibold text-[#126B55]">pause_and_open_case</code> aguardando sua orientação.
          </p>
        </div>

        <div className="flex items-center gap-2 rounded-xl border border-[#DCE5E2] bg-white p-1">
          <button
            type="button"
            onClick={() => setFilter('open')}
            className={`rounded-lg px-3.5 py-1.5 text-[12.5px] font-semibold transition-colors ${
              filter === 'open'
                ? 'bg-[#126B55] text-white'
                : 'text-[#6B7280] hover:text-[#111827]'
            }`}
          >
            Pendentes ({openCount})
          </button>
          <button
            type="button"
            onClick={() => setFilter('resolved')}
            className={`rounded-lg px-3.5 py-1.5 text-[12.5px] font-semibold transition-colors ${
              filter === 'resolved'
                ? 'bg-[#126B55] text-white'
                : 'text-[#6B7280] hover:text-[#111827]'
            }`}
          >
            Resolvidos ({cases.length - openCount})
          </button>
        </div>
      </div>

      {/* Grid Split */}
      <div className="grid min-h-[560px] grid-cols-1 overflow-hidden rounded-2xl border border-[#DCE5E2] bg-white lg:grid-cols-12">
        {/* Lista de Casos (5 cols) */}
        <div className="divide-y divide-[#F3F4F6] border-b border-[#DCE5E2] lg:col-span-5 lg:border-r lg:border-b-0">
          {filteredCases.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center p-8 text-center">
              <CheckCircle2 className="h-9 w-9 text-[#22C55E]" />
              <div className="mt-2 text-[14px] font-bold text-[#111827]">
                Nenhum caso nesta fila
              </div>
              <p className="mt-1 text-[12.5px] text-[#6B7280]">
                Todos os atendimentos pendentes foram tratados.
              </p>
            </div>
          ) : (
            filteredCases.map((c) => {
              const isSelected = activeCase?.id === c.id;
              const reason = REASON_META[c.reason];
              const status = STATUS_META[c.status];

              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => {
                    setSelectedId(c.id);
                    setInstruction(c.human_instruction ?? '');
                  }}
                  className={`flex w-full flex-col gap-2 p-4 text-left transition-colors ${
                    isSelected ? 'bg-[#E9F3F0]/65' : 'hover:bg-[#F9FAFB]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[14px] font-bold text-[#111827]">
                      {c.contact_name}
                    </span>
                    <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#9CA3AF] tabular-nums">
                      <Clock className="h-3 w-3" /> {c.created_at}
                    </span>
                  </div>

                  <p className="line-clamp-2 text-[12.5px] leading-relaxed text-[#4B5563]">
                    {c.agent_question}
                  </p>

                  <div className="flex flex-wrap items-center gap-1.5 pt-1">
                    <span className={`rounded-full px-2.5 py-0.5 text-[10.5px] font-semibold ${reason.badge}`}>
                      {reason.label}
                    </span>
                    <span className={`rounded-full px-2.5 py-0.5 text-[10.5px] font-semibold ${status.badge}`}>
                      {status.label}
                    </span>
                    <span className="ml-auto text-[11px] font-medium text-[#6B7280]">
                      {c.queue_name}
                    </span>
                  </div>
                </button>
              );
            })
          )}
        </div>

        {/* Painel de Resolução (7 cols) */}
        <div className="flex flex-col justify-between bg-[#F6F8F7] p-6 lg:col-span-7">
          {!activeCase ? (
            <div className="flex flex-1 items-center justify-center text-[13.5px] text-[#6B7280]">
              Selecione um caso ao lado para visualizar os detalhes.
            </div>
          ) : (
            <div className="space-y-4">
              {/* Cabeçalho do Caso */}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#DCE5E2] bg-white p-4">
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="text-[16px] font-bold text-[#111827]">
                      {activeCase.contact_name}
                    </h2>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${STATUS_META[activeCase.status].badge}`}
                    >
                      {STATUS_META[activeCase.status].label}
                    </span>
                  </div>
                  <div className="mt-1 text-[12px] text-[#6B7280]">
                    {activeCase.contact_phone} • Agente: <strong>{activeCase.agent_name}</strong> • Fila:{' '}
                    <strong>{activeCase.queue_name}</strong>
                  </div>
                </div>

                <span
                  className={`rounded-full px-3 py-1 text-[11.5px] font-semibold ${REASON_META[activeCase.reason].badge}`}
                >
                  {REASON_META[activeCase.reason].label}
                </span>
              </div>

              {/* Resumo de Contexto */}
              <div className="rounded-2xl border border-[#DCE5E2] bg-white p-4">
                <div className="text-[11.5px] font-bold uppercase tracking-wider text-[#6B7280]">
                  Resumo do Contexto
                </div>
                <p className="mt-1.5 text-[13px] leading-relaxed text-[#374151]">
                  {activeCase.context_summary}
                </p>
              </div>

              {/* Dúvida Específica da IA */}
              <div className="rounded-2xl border border-[#B8D6CB] bg-[#E9F3F0] p-4">
                <div className="flex items-center gap-2 text-[12.5px] font-bold text-[#0B4335]">
                  <AlertTriangle className="h-4 w-4 text-[#126B55]" />
                  <span>Dúvida da IA para você</span>
                </div>
                <p className="mt-1.5 text-[13.5px] leading-relaxed text-[#1E293B]">
                  {activeCase.agent_question}
                </p>
              </div>

              {/* Sugestão de Resposta */}
              {activeCase.suggested_reply && (
                <div className="rounded-2xl border border-[#DCE5E2] bg-white p-4">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-[12px] font-bold text-[#126B55]">
                      <Sparkles className="h-3.5 w-3.5" />
                      Sugestão gerada pela IA
                    </span>
                    <button
                      type="button"
                      onClick={() => setInstruction(activeCase.suggested_reply ?? '')}
                      className="rounded-lg bg-[#E9F3F0] px-2.5 py-1 text-[11.5px] font-semibold text-[#126B55] transition-colors hover:bg-[#D6EAE3]"
                    >
                      Usar Sugestão
                    </button>
                  </div>
                  <p className="mt-2 text-[12.5px] leading-relaxed text-[#4B5563]">
                    {activeCase.suggested_reply}
                  </p>
                </div>
              )}

              {/* Área de Orientação e Ações */}
              {activeCase.status === 'open' || activeCase.status === 'in_review' ? (
                <div className="rounded-2xl border border-[#DCE5E2] bg-white p-4">
                  <label className="block text-[12.5px] font-bold text-[#111827]">
                    Orientação para a IA responder e continuar
                  </label>
                  <textarea
                    rows={3}
                    value={instruction}
                    onChange={(e) => setInstruction(e.target.value)}
                    placeholder="Escreva a regra, valor ou resposta oficial para a IA formular a mensagem ao cliente e retomar o atendimento..."
                    className="mt-2 w-full rounded-xl border border-[#E5E7EB] bg-[#F6F8F7] p-3 text-[13px] text-[#111827] placeholder-[#9CA3AF] focus:border-[#126B55] focus:bg-white focus:outline-none"
                  />

                  <label className="mt-3 flex cursor-pointer items-center gap-2 text-[12.5px] font-medium text-[#374151]">
                    <input
                      type="checkbox"
                      checked={saveToRag}
                      onChange={(e) => setSaveToRag(e.target.checked)}
                      className="h-4 w-4 rounded border-[#D1D5DB] text-[#126B55] focus:ring-[#126B55]"
                    />
                    <Database className="h-3.5 w-3.5 text-[#126B55]" />
                    <span>Salvar esta orientação na Base de Conhecimento (RAG) para próximas conversas</span>
                  </label>

                  <div className="mt-4 flex flex-wrap items-center gap-2.5">
                    <button
                      type="button"
                      disabled={!instruction.trim() || submitting}
                      onClick={() => void handleResolve('instruct_and_resume')}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-[#126B55] px-4 py-2.5 text-[12.5px] font-semibold text-white shadow-sm transition-colors hover:bg-[#0E5644] disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      <Bot className="h-4 w-4" />
                      Orientar IA e Retomar
                    </button>

                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => void handleResolve('takeover_human')}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-[#111827] px-4 py-2.5 text-[12.5px] font-semibold text-white transition-colors hover:bg-[#1F2937]"
                    >
                      <UserCheck className="h-4 w-4" />
                      Assumir no Inbox
                    </button>

                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => void handleResolve('resolve_and_close')}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-[#E5E7EB] bg-white px-3.5 py-2.5 text-[12.5px] font-semibold text-[#4B5563] transition-colors hover:bg-[#F3F4F6]"
                    >
                      <XCircle className="h-4 w-4" />
                      Encerrar Caso
                    </button>
                  </div>
                </div>
              ) : (
                <div className="rounded-2xl border border-[#BBF7D0] bg-[#F0FDF4] p-4 text-[13px] text-[#166534]">
                  <strong>Caso resolvido:</strong>{' '}
                  {activeCase.human_instruction ?? 'Atendimento tratado pelo operador.'}
                  {activeCase.saved_to_knowledge && (
                    <span className="ml-2 inline-flex items-center gap-1 rounded-full bg-white px-2 py-0.5 text-[11px] font-semibold text-[#15803D]">
                      <Database className="h-3 w-3" /> Salvo no RAG
                    </span>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

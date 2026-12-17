import { useEffect, useMemo, useState } from 'react';
import {
  Search,
  Send,
  Bot,
  UserCheck,
  AlertTriangle,
  CheckCircle2,
  ArrowRight,
  Sparkles,
} from 'lucide-react';
import type { ConversationStatus } from '@omnihub/shared';
import { apiFetch, getAuthToken, type InboxConversation } from '../../lib/api';
import { INITIAL_INBOX_CONVERSATIONS } from '../../data/mockInbox';

interface InboxViewProps {
  globalSearch: string;
  realtimeTick?: number;
  onNavigateToCases: () => void;
}

type FilterTab = 'ALL' | 'ai_active' | 'ai_paused_case' | 'human';

const STATUS_LABEL: Record<ConversationStatus, { text: string; className: string }> = {
  ai_active: { text: 'IA Ativa', className: 'bg-[#DCFCE7] text-[#15803D]' },
  ai_paused_case: { text: 'Pausado (Caso)', className: 'bg-[#FEE2E2] text-[#B91C1C]' },
  waiting_human: { text: 'Aguardando', className: 'bg-[#F3F4F6] text-[#4B5563]' },
  human_assigned: { text: 'Humano', className: 'bg-[#EEF2FF] text-[#4F6BFF]' },
  closed: { text: 'Encerrada', className: 'bg-[#E5E7EB] text-[#4B5563]' },
};

const CHANNEL_LABEL: Record<'whatsapp' | 'instagram' | 'messenger', { label: string; dot: string }> = {
  whatsapp: { label: 'WhatsApp', dot: 'bg-[#22C55E]' },
  instagram: { label: 'Instagram', dot: 'bg-[#4F6BFF]' },
  messenger: { label: 'Messenger', dot: 'bg-[#64748B]' },
};

function getInitials(name: string): string {
  return name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0].toUpperCase())
    .join('');
}

export function InboxView({ globalSearch, realtimeTick = 0, onNavigateToCases }: InboxViewProps) {
  const [conversations, setConversations] = useState<InboxConversation[]>(() =>
    getAuthToken() ? [] : INITIAL_INBOX_CONVERSATIONS
  );
  const [selectedId, setSelectedId] = useState<string>(
    () => (getAuthToken() ? '' : INITIAL_INBOX_CONVERSATIONS[0].id)
  );
  const [filterTab, setFilterTab] = useState<FilterTab>('ALL');
  const [localSearch, setLocalSearch] = useState('');
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);

  // Carrega conversas reais da API (e recarrega automaticamente a cada evento SSE)
  useEffect(() => {
    if (!getAuthToken()) return;

    apiFetch<{ conversations: InboxConversation[] }>('/conversations')
      .then((res) => {
        setConversations((prev) => {
          const prevMap = new Map(prev.map((c) => [c.id, c]));
          return (res.conversations ?? []).map((c) => ({
            ...c,
            messages: prevMap.get(c.id)?.messages ?? c.messages ?? [],
            last_message_preview:
              prevMap.get(c.id)?.last_message_preview ?? c.last_message_preview ?? '',
            unread_count: c.unread_count ?? 0,
          }));
        });
        setSelectedId((curr) => curr || res.conversations?.[0]?.id || '');
      })
      .catch(() => {});
  }, [realtimeTick]);

  // Carrega mensagens da conversa selecionada na API (deduplicando por id)
  useEffect(() => {
    if (!getAuthToken() || !selectedId) return;

    apiFetch<{ messages: InboxConversation['messages'] }>(`/conversations/${selectedId}/messages`)
      .then((res) => {
        const seen = new Set<string>();
        const msgs = (res.messages ?? []).filter((m) => {
          if (seen.has(m.id)) return false;
          seen.add(m.id);
          return true;
        });

        setConversations((prev) =>
          prev.map((c) =>
            c.id === selectedId
              ? {
                  ...c,
                  messages: msgs,
                  last_message_preview:
                    msgs.length > 0 ? msgs[msgs.length - 1].content : c.last_message_preview,
                }
              : c
          )
        );
      })
      .catch(() => {});
  }, [selectedId, realtimeTick]);

  const filteredConversations = useMemo(() => {
    const q = (localSearch || globalSearch).trim().toLowerCase();
    return conversations.filter((c) => {
      const matchesTab =
        filterTab === 'ALL'
          ? true
          : filterTab === 'human'
            ? c.status === 'human_assigned' || c.status === 'waiting_human'
            : c.status === filterTab;

      const matchesQuery =
        !q ||
        c.contact_name.toLowerCase().includes(q) ||
        c.last_message_preview.toLowerCase().includes(q) ||
        (c.queue_name ?? '').toLowerCase().includes(q);

      return matchesTab && matchesQuery;
    });
  }, [conversations, filterTab, localSearch, globalSearch]);

  const activeConversation = useMemo(
    () => conversations.find((c) => c.id === selectedId) ?? filteredConversations[0] ?? null,
    [conversations, selectedId, filteredConversations]
  );

  async function handleSendMessage() {
    if (!activeConversation || !draft.trim() || sending) return;
    const text = draft.trim();
    setDraft('');
    setSending(true);

    const nowTime = new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
    const tempId = `local-${Date.now()}`;
    const newMsg = {
      id: tempId,
      conversation_id: activeConversation.id,
      sender_type: 'human' as const,
      sender_name: 'Você',
      content: text,
      created_at: nowTime,
    };

    setConversations((prev) =>
      prev.map((c) =>
        c.id === activeConversation.id
          ? {
              ...c,
              status: 'human_assigned',
              assigned_user_name: c.assigned_user_name ?? 'Atendente',
              last_message_preview: text,
              last_message_at: nowTime,
              unread_count: 0,
              messages: [...c.messages, newMsg],
            }
          : c
      )
    );

    if (getAuthToken()) {
      await apiFetch<{ message: InboxConversation['messages'][number] }>(
        `/conversations/${activeConversation.id}/messages`,
        {
          method: 'POST',
          body: JSON.stringify({ content: text }),
        }
      )
        .then((res) => {
          if (!res.message) return;
          setConversations((prev) =>
            prev.map((c) => {
              if (c.id !== activeConversation.id) return c;
              const withoutTemp = c.messages.filter(
                (m) => m.id !== tempId && m.id !== res.message.id
              );
              return { ...c, messages: [...withoutTemp, res.message] };
            })
          );
        })
        .catch(() => {});
    }

    setSending(false);
  }

  function handleTakeover() {
    if (!activeConversation) return;
    const nowTime = new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
    setConversations((prev) =>
      prev.map((c) =>
        c.id === activeConversation.id
          ? {
              ...c,
              status: 'human_assigned',
              assigned_user_name: 'Davis Levin',
              messages: [
                ...c.messages,
                {
                  id: `sys-${Date.now()}`,
                  conversation_id: c.id,
                  sender_type: 'system',
                  content: 'Atendimento assumido manualmente por Davis Levin.',
                  created_at: nowTime,
                },
              ],
            }
          : c
      )
    );
  }

  async function handleReturnToAi() {
    if (!activeConversation) return;
    const nowTime = new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
    setConversations((prev) =>
      prev.map((c) =>
        c.id === activeConversation.id
          ? {
              ...c,
              status: 'ai_active',
              assigned_user_name: undefined,
              agent_name: c.agent_name ?? 'Triagem Geral',
              messages: [
                ...c.messages,
                {
                  id: `sys-${Date.now()}`,
                  conversation_id: c.id,
                  sender_type: 'system',
                  content: 'Atendimento devolvido para a IA por Davis Levin.',
                  created_at: nowTime,
                },
              ],
            }
          : c
      )
    );

    if (getAuthToken()) {
      await apiFetch(`/conversations/${activeConversation.id}/return-to-ai`, {
        method: 'POST',
        body: JSON.stringify({}),
      }).catch(() => {});
    }
  }

  function handleCloseConversation() {
    if (!activeConversation) return;
    const nowTime = new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
    setConversations((prev) =>
      prev.map((c) =>
        c.id === activeConversation.id
          ? {
              ...c,
              status: 'closed',
              messages: [
                ...c.messages,
                {
                  id: `sys-${Date.now()}`,
                  conversation_id: c.id,
                  sender_type: 'system',
                  content: 'Conversa encerrada por Davis Levin.',
                  created_at: nowTime,
                },
              ],
            }
          : c
      )
    );
  }

  return (
    <div className="grid h-full min-h-[580px] grid-cols-1 overflow-hidden rounded-2xl border border-[#ECEEF2] bg-white lg:grid-cols-12">
      {/* Coluna Esquerda: Lista de Conversas */}
      <div className="flex flex-col border-b border-[#EDF2F0] bg-[#FFFFFF] lg:col-span-4 lg:border-r lg:border-b-0">
        <div className="border-b border-[#EDF2F0] p-4">
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#7C8E87]" />
            <input
              type="text"
              value={localSearch}
              onChange={(e) => setLocalSearch(e.target.value)}
              placeholder="Buscar conversa no Inbox..."
              className="h-9 w-full rounded-xl border border-[#E5ECE9] bg-[#F7FAF9] pr-3 pl-9 text-[13px] text-[#13251E] placeholder-[#8A9B94] focus:border-[#2CC990] focus:bg-white focus:outline-none"
            />
          </div>

          <div className="mt-3 flex flex-wrap gap-1.5">
            {(
              [
                { id: 'ALL', label: 'Todas' },
                { id: 'ai_active', label: 'IA Ativa' },
                { id: 'ai_paused_case', label: 'Pausadas' },
                { id: 'human', label: 'Humano' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilterTab(tab.id)}
                className={`rounded-lg px-2.5 py-1 text-[11.5px] font-semibold transition-colors ${
                  filterTab === tab.id
                    ? 'bg-[#4F6BFF] text-white'
                    : 'bg-[#F4F5F7] text-[#6B7280] hover:bg-[#EEF2FF] hover:text-[#4F6BFF]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex-1 divide-y divide-[#F2F6F4] overflow-y-auto">
          {filteredConversations.length === 0 ? (
            <div className="p-8 text-center text-[13px] text-[#687A73]">
              Nenhuma conversa encontrada.
            </div>
          ) : (
            filteredConversations.map((conv) => {
              const isSelected = activeConversation?.id === conv.id;
              const statusBadge = STATUS_LABEL[conv.status];
              const channelInfo = CHANNEL_LABEL[conv.channel];

              return (
                <button
                  key={conv.id}
                  type="button"
                  onClick={() => setSelectedId(conv.id)}
                  className={`flex w-full items-start gap-3 p-4 text-left transition-colors ${
                    isSelected ? 'bg-[#EEF2FF]/65' : 'hover:bg-[#F9FAFB]'
                  }`}
                >
                  <div className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#EEF2FF] text-[12px] font-bold text-[#4F6BFF]">
                    {getInitials(conv.contact_name)}
                    <span
                      title={channelInfo.label}
                      className={`absolute right-0 bottom-0 h-2.5 w-2.5 rounded-full ring-2 ring-white ${channelInfo.dot}`}
                    />
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-[13.5px] font-bold text-[#13251E]">
                        {conv.contact_name}
                      </span>
                      <span className="shrink-0 text-[11px] font-medium text-[#84958E] tabular-nums">
                        {conv.last_message_at}
                      </span>
                    </div>

                    <p className="mt-0.5 truncate text-[12px] text-[#5E7069]">
                      {conv.last_message_preview}
                    </p>

                    <div className="mt-2 flex items-center justify-between gap-2">
                      <span
                        className={`inline-flex rounded-full px-2 py-0.5 text-[10.5px] font-semibold ${statusBadge.className}`}
                      >
                        {statusBadge.text}
                      </span>

                      {conv.unread_count > 0 && (
                        <span className="flex h-5 min-w-[20px] items-center justify-center rounded-full bg-[#4F6BFF] px-1.5 text-[10.5px] font-bold text-white tabular-nums">
                          {conv.unread_count}
                        </span>
                      )}
                    </div>
                  </div>
                </button>
              );
            })
          )}
        </div>
      </div>

      {/* Coluna Direita: Thread de Mensagens & Composer */}
      <div className="flex flex-col bg-[#F7FAF9] lg:col-span-8">
        {!activeConversation ? (
          <div className="flex flex-1 items-center justify-center p-8 text-[14px] text-[#687A73]">
            Selecione uma conversa ao lado para iniciar o atendimento.
          </div>
        ) : (
          <>
            {/* Top Bar da Conversa */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E5ECE9] bg-white px-5 py-3.5">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-full bg-[#DFF2CF] text-[12.5px] font-bold text-[#084734]">
                  {getInitials(activeConversation.contact_name)}
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="text-[15px] font-bold text-[#13251E]">
                      {activeConversation.contact_name}
                    </h2>
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-[#F3F8F6] px-2.5 py-0.5 text-[11px] font-semibold text-[#384B44]">
                      <span
                        className={`h-1.5 w-1.5 rounded-full ${CHANNEL_LABEL[activeConversation.channel].dot}`}
                      />
                      {CHANNEL_LABEL[activeConversation.channel].label}
                    </span>
                  </div>
                  <div className="text-[11.5px] text-[#70827B]">
                    {activeConversation.contact_phone ?? 'Contato'} •{' '}
                    {activeConversation.agent_name ?? activeConversation.assigned_user_name ?? activeConversation.queue_name}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2">
                {(activeConversation.status === 'human_assigned' ||
                  activeConversation.status === 'waiting_human') && (
                  <button
                    type="button"
                    onClick={() => void handleReturnToAi()}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-[#4F6BFF]/30 bg-[#EEF2FF] px-3 py-2 text-[12px] font-semibold text-[#4F6BFF] transition-colors hover:bg-[#E0E7FF]"
                  >
                    <Bot className="h-3.5 w-3.5" />
                    Devolver para IA
                  </button>
                )}

                {activeConversation.status !== 'human_assigned' &&
                  activeConversation.status !== 'closed' && (
                    <button
                      type="button"
                      onClick={handleTakeover}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-[#4F6BFF] px-3 py-2 text-[12px] font-semibold text-white transition-colors hover:bg-[#3E58E6]"
                    >
                      <UserCheck className="h-3.5 w-3.5" />
                      Assumir Chat
                    </button>
                  )}

                {activeConversation.status !== 'closed' && (
                  <button
                    type="button"
                    onClick={handleCloseConversation}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-[#E5E7EB] bg-[#F8F9FB] px-3 py-2 text-[12px] font-semibold text-[#374151] transition-colors hover:border-[#4F6BFF]/40 hover:bg-[#EEF2FF] hover:text-[#4F6BFF]"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5 text-[#4F6BFF]" />
                    Encerrar
                  </button>
                )}
              </div>
            </div>

            {/* Banner de Pausa Inteligente da IA (ai_paused_case) */}
            {activeConversation.status === 'ai_paused_case' && (
              <div className="mx-5 mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#FECACA] bg-[#FEF2F2] px-4 py-3">
                <div className="flex items-start gap-2.5">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#DC2626]" />
                  <div>
                    <div className="text-[12.5px] font-bold text-[#991B1B]">
                      IA Pausada aguardando orientação humana
                    </div>
                    <p className="mt-0.5 text-[12px] text-[#7F1D1D]">
                      {activeConversation.paused_question ??
                        'A IA abriu um caso para validação antes de responder ao cliente.'}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={onNavigateToCases}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#4F6BFF] px-3 py-1.5 text-[12px] font-semibold text-white transition-colors hover:bg-[#3E58E6]"
                >
                  Resolver em Casos da IA
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
            )}

            {/* Resumo de Contexto da IA */}
            {activeConversation.ai_summary && (
              <div className="mx-5 mt-3 flex items-center gap-2 rounded-xl border border-[#E5ECE9] bg-white px-3.5 py-2 text-[12px] text-[#4C5F58]">
                <Sparkles className="h-3.5 w-3.5 shrink-0 text-[#2CC990]" />
                <span>
                  <strong className="font-semibold text-[#13251E]">Resumo IA:</strong>{' '}
                  {activeConversation.ai_summary}
                </span>
              </div>
            )}

            {/* Mensagens */}
            <div className="flex-1 space-y-3 overflow-y-auto p-5">
              {activeConversation.messages.map((msg) => {
                if (msg.sender_type === 'system') {
                  return (
                    <div key={msg.id} className="flex justify-center">
                      <span className="rounded-full bg-[#EAF1EE] px-3.5 py-1 text-[11px] font-medium text-[#54665F]">
                        {msg.content} • {msg.created_at}
                      </span>
                    </div>
                  );
                }

                const isContact = msg.sender_type === 'contact';
                const isAi = msg.sender_type === 'ai';

                return (
                  <div
                    key={msg.id}
                    className={`flex flex-col ${isContact ? 'items-start' : 'items-end'}`}
                  >
                    <div className="mb-1 flex items-center gap-1.5 px-1 text-[11px] font-medium text-[#6C7E77]">
                      {isAi && <Bot className="h-3 w-3 text-[#22B57E]" />}
                      <span>
                        {msg.sender_name ??
                          (isContact ? activeConversation.contact_name : isAi ? 'Agente IA' : 'Atendente')}
                      </span>
                      <span className="tabular-nums">• {msg.created_at}</span>
                    </div>

                    <div
                      className={`max-w-[78%] rounded-2xl px-4 py-2.5 text-[13px] leading-relaxed shadow-xs ${
                        isContact
                          ? 'rounded-tl-sm border border-[#ECEEF2] bg-white text-[#111827]'
                          : isAi
                            ? 'rounded-tr-sm bg-[#EEF2FF] text-[#1E293B]'
                            : 'rounded-tr-sm bg-[#4F6BFF] text-white'
                      }`}
                    >
                      {msg.content}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Composer */}
            <div className="border-t border-[#E5ECE9] bg-white p-4">
              <div className="flex items-end gap-2.5">
                <textarea
                  rows={2}
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      void handleSendMessage();
                    }
                  }}
                  placeholder={
                    activeConversation.status === 'closed'
                      ? 'Conversa encerrada.'
                      : 'Digite sua resposta para o cliente (Enter para enviar)...'
                  }
                  disabled={activeConversation.status === 'closed'}
                  className="flex-1 resize-none rounded-xl border border-[#E5ECE9] bg-[#F7FAF9] px-3.5 py-2.5 text-[13px] text-[#13251E] placeholder-[#8A9B94] focus:border-[#2CC990] focus:bg-white focus:outline-none disabled:opacity-60"
                />
                <button
                  type="button"
                  onClick={() => void handleSendMessage()}
                  disabled={!draft.trim() || sending || activeConversation.status === 'closed'}
                  className="inline-flex h-11 items-center gap-2 rounded-xl bg-[#4F6BFF] px-4 text-[13px] font-semibold text-white shadow-sm transition-colors hover:bg-[#3E58E6] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <Send className="h-4 w-4" />
                  <span>Enviar</span>
                </button>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

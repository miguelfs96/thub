import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Search,
  Send,
  Bot,
  UserCheck,
  AlertTriangle,
  CheckCircle2,
  ArrowRight,
  Sparkles,
  Users,
  User,
  Tag,
  Plus,
  X,
  CheckCheck,
  StickyNote,
  Reply,
  SmilePlus,
  FileText,
  Download,
  Zap,
  Kanban,
} from 'lucide-react';
import type { ConversationStatus } from '@omnihub/shared';
import { apiFetch, getAuthToken, type InboxConversation, type InboxMessage } from '../../lib/api';
import { INITIAL_INBOX_CONVERSATIONS } from '../../data/mockInbox';
import { formatDayLabel, formatRichMessage, formatShortTime } from '../../lib/formatMessage';

interface InboxViewProps {
  globalSearch: string;
  realtimeTick?: number;
  initialConversationId?: string | null;
  onNavigateToCases: () => void;
}

type ScopeTab = 'personal' | 'groups' | 'all';
type StatusTab = 'ALL' | 'ai_active' | 'human' | 'ai_paused_case' | 'closed';

const STATUS_LABEL: Record<ConversationStatus, { text: string; className: string }> = {
  ai_active: { text: 'Automático', className: 'bg-[#EEF2FF] text-[#4F6BFF]' },
  ai_paused_case: { text: 'Pausado (Caso)', className: 'bg-[#FEE2E2] text-[#B91C1C]' },
  waiting_human: { text: 'Fila', className: 'bg-[#FEF3C7] text-[#B45309]' },
  human_assigned: { text: 'Humano', className: 'bg-[#DCFCE7] text-[#15803D]' },
  closed: { text: 'Fechada', className: 'bg-[#F3F4F6] text-[#6B7280]' },
};

const CHANNEL_LABEL: Record<'whatsapp' | 'instagram' | 'messenger', { label: string; dot: string }> = {
  whatsapp: { label: 'WhatsApp', dot: 'bg-[#22C55E]' },
  instagram: { label: 'Instagram', dot: 'bg-[#4F6BFF]' },
  messenger: { label: 'Messenger', dot: 'bg-[#64748B]' },
};

const SUGGESTED_TAGS = ['orçamento', 'dúvida', 'pós-venda', 'urgente', 'retorno'];
const QUICK_REACTIONS = ['👍', '❤️', '😂', '😮', '😢', '🙏'];

function resolveMediaUrl(rawUrl?: string | null): string | null {
  if (!rawUrl) return null;
  if (rawUrl.startsWith('/api/whatsapp/waha/media')) {
    const token = getAuthToken();
    if (!token) return rawUrl;
    const sep = rawUrl.includes('?') ? '&' : '?';
    return `${rawUrl}${sep}token=${encodeURIComponent(token)}`;
  }
  return rawUrl;
}

function MessageMedia({ msg, isHuman }: { msg: InboxMessage; isHuman: boolean }) {
  const url = resolveMediaUrl(msg.media_url);
  if (!url) return null;

  const mime = msg.metadata_json?.media_type ?? '';
  const filename = msg.metadata_json?.media_filename ?? 'Arquivo';

  if (mime.startsWith('audio/')) {
    return (
      <audio controls className="mb-2 max-w-full">
        <source src={url} type={mime} />
      </audio>
    );
  }

  if (mime.startsWith('video/')) {
    return (
      <video controls className="mb-2 max-h-60 rounded-xl">
        <source src={url} type={mime} />
      </video>
    );
  }

  if (!mime || mime.startsWith('image/')) {
    return (
      <a href={url} target="_blank" rel="noopener noreferrer" className="mb-2 block">
        <img
          src={url}
          alt={filename}
          className="max-h-60 rounded-xl object-cover transition-opacity hover:opacity-90"
        />
      </a>
    );
  }

  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      download={filename}
      className={`mb-2 flex items-center gap-2.5 rounded-xl border px-3 py-2 text-[12px] font-semibold transition-colors ${
        isHuman
          ? 'border-white/25 bg-white/15 text-white hover:bg-white/25'
          : 'border-[#E5E7EB] bg-[#F8F9FB] text-[#111827] hover:bg-[#EEF2FF]'
      }`}
    >
      <FileText className="h-4 w-4 shrink-0" />
      <span className="truncate">{filename}</span>
      <Download className="ml-auto h-3.5 w-3.5 shrink-0" />
    </a>
  );
}

function getInitials(name: string): string {
  return name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0].toUpperCase())
    .join('');
}

function ContactAvatar({
  name,
  avatarUrl,
  isGroup,
  channel,
  size = 'md',
}: {
  name: string;
  avatarUrl?: string | null;
  isGroup?: boolean;
  channel: 'whatsapp' | 'instagram' | 'messenger';
  size?: 'sm' | 'md' | 'lg';
}) {
  const [imgError, setImgError] = useState(false);
  const sizeClass =
    size === 'lg' ? 'h-12 w-12 text-[14px]' : size === 'sm' ? 'h-7 w-7 text-[10px]' : 'h-10 w-10 text-[12px]';
  const dotSize = size === 'lg' ? 'h-3 w-3' : 'h-2.5 w-2.5';

  return (
    <div
      className={`relative flex shrink-0 items-center justify-center rounded-full bg-[#EEF2FF] font-bold text-[#4F6BFF] ${sizeClass}`}
    >
      {avatarUrl && !imgError ? (
        <img
          src={avatarUrl}
          alt={name}
          onError={() => setImgError(true)}
          className="h-full w-full rounded-full object-cover"
        />
      ) : isGroup ? (
        <Users className="h-4 w-4 text-[#4F6BFF]" />
      ) : (
        <span>{getInitials(name || 'C')}</span>
      )}
      <span
        title={CHANNEL_LABEL[channel].label}
        className={`absolute right-0 bottom-0 rounded-full ring-2 ring-white ${dotSize} ${CHANNEL_LABEL[channel].dot}`}
      />
    </div>
  );
}

export function InboxView({
  globalSearch,
  realtimeTick = 0,
  initialConversationId,
  onNavigateToCases,
}: InboxViewProps) {
  const [conversations, setConversations] = useState<InboxConversation[]>(() =>
    getAuthToken() ? [] : INITIAL_INBOX_CONVERSATIONS
  );
  const [selectedId, setSelectedId] = useState<string>(
    () => initialConversationId || (getAuthToken() ? '' : INITIAL_INBOX_CONVERSATIONS[0].id)
  );
  const [scopeTab, setScopeTab] = useState<ScopeTab>('personal');
  const [statusTab, setStatusTab] = useState<StatusTab>('ALL');
  const [localSearch, setLocalSearch] = useState('');
  const [draft, setDraft] = useState('');
  const [composerMode, setComposerMode] = useState<'reply' | 'note'>('reply');
  const [replyingTo, setReplyingTo] = useState<InboxMessage | null>(null);
  const [reactPickerMsgId, setReactPickerMsgId] = useState<string | null>(null);
  const [newTag, setNewTag] = useState('');
  const [sending, setSending] = useState(false);
  const [quickReplies, setQuickReplies] = useState<Array<{ id: string; shortcut: string; title: string; content: string }>>([]);
  const [showQuickReplies, setShowQuickReplies] = useState(false);
  const [dealCreatedMsg, setDealCreatedMsg] = useState(false);
  const [aiControl, setAiControl] = useState<{ reply_personal: boolean; reply_groups: boolean }>({
    reply_personal: true,
    reply_groups: false,
  });
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!initialConversationId) return;
    setSelectedId(initialConversationId);
    const match = conversations.find((c) => c.id === initialConversationId);
    if (match) {
      setScopeTab(match.is_group ? 'groups' : 'personal');
      if (match.status === 'closed') setStatusTab('closed');
    }
  }, [initialConversationId, conversations]);

  useEffect(() => {
    if (!getAuthToken()) return;
    apiFetch<{ quickReplies: Array<{ id: string; shortcut: string; title: string; content: string }> }>('/quick-replies')
      .then((res) => setQuickReplies(res.quickReplies ?? []))
      .catch(() => {});
    apiFetch<{ reply_personal: boolean; reply_groups: boolean }>('/settings/ai-control')
      .then((res) => setAiControl(res))
      .catch(() => {});
  }, []);

  // Carrega conversas reais da API
  useEffect(() => {
    if (!getAuthToken()) return;

    apiFetch<{ conversations: InboxConversation[] }>('/conversations')
      .then((res) => {
        setConversations((prev) => {
          const prevMap = new Map(prev.map((c) => [c.id, c]));
          return (res.conversations ?? []).map((c) => ({
            ...c,
            messages: prevMap.get(c.id)?.messages ?? c.messages ?? [],
            contact_tags: Array.isArray(c.contact_tags) ? c.contact_tags : [],
            last_message_preview:
              c.last_message_preview ?? prevMap.get(c.id)?.last_message_preview ?? '',
            unread_count: c.unread_count ?? 0,
          }));
        });
        setSelectedId((curr) => curr || res.conversations?.[0]?.id || '');
      })
      .catch(() => {});
  }, [realtimeTick]);

  // Carrega mensagens da conversa selecionada (deduplicando por id)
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

  // Contagens por escopo (Pessoais vs Grupos)
  const personalCount = useMemo(
    () => conversations.filter((c) => !c.is_group).length,
    [conversations]
  );
  const groupsCount = useMemo(
    () => conversations.filter((c) => Boolean(c.is_group)).length,
    [conversations]
  );

  const scopedConversations = useMemo(() => {
    return conversations.filter((c) => {
      if (scopeTab === 'personal') return !c.is_group;
      if (scopeTab === 'groups') return Boolean(c.is_group);
      return true;
    });
  }, [conversations, scopeTab]);

  const filteredConversations = useMemo(() => {
    const q = (localSearch || globalSearch).trim().toLowerCase();
    return scopedConversations.filter((c) => {
      const matchesStatus =
        statusTab === 'ALL'
          ? c.status !== 'closed'
          : statusTab === 'human'
            ? c.status === 'human_assigned' || c.status === 'waiting_human'
            : c.status === statusTab;

      const matchesQuery =
        !q ||
        (c.contact_name ?? '').toLowerCase().includes(q) ||
        (c.contact_phone ?? '').toLowerCase().includes(q) ||
        (c.last_message_preview ?? '').toLowerCase().includes(q);

      return matchesStatus && matchesQuery;
    });
  }, [scopedConversations, statusTab, localSearch, globalSearch]);

  const activeConversation = useMemo(
    () =>
      conversations.find((c) => c.id === selectedId) ??
      filteredConversations[0] ??
      null,
    [conversations, selectedId, filteredConversations]
  );

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [activeConversation?.id, activeConversation?.messages.length]);

  async function handleSendMessage() {
    if (!activeConversation || !draft.trim() || sending) return;
    const text = draft.trim();
    const isInternalNote = composerMode === 'note';
    const quoted = replyingTo;
    setDraft('');
    setReplyingTo(null);
    setSending(true);

    const tempId = `local-${Date.now()}`;
    const newMsg: InboxMessage = {
      id: tempId,
      conversation_id: activeConversation.id,
      sender_type: isInternalNote ? 'system' : 'human',
      sender_name: 'Você',
      content: text,
      metadata_json: {
        ...(isInternalNote ? { internal_note: true } : {}),
        ...(quoted ? { quoted_message: { id: quoted.id, content: quoted.content } } : {}),
      },
      created_at: new Date().toISOString(),
    };

    setConversations((prev) =>
      prev.map((c) =>
        c.id === activeConversation.id
          ? {
              ...c,
              status: isInternalNote ? c.status : 'human_assigned',
              last_message_preview: isInternalNote ? c.last_message_preview : text,
              last_message_at: new Date().toISOString(),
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
          body: JSON.stringify({
            content: text,
            is_internal_note: isInternalNote,
            reply_to_message_id: !isInternalNote && quoted ? quoted.id : undefined,
          }),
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

  async function handleReactMessage(msgId: string, emoji: string) {
    if (!activeConversation) return;
    setReactPickerMsgId(null);

    setConversations((prev) =>
      prev.map((c) => {
        if (c.id !== activeConversation.id) return c;
        return {
          ...c,
          messages: c.messages.map((m) => {
            if (m.id !== msgId) return m;
            const current = m.metadata_json?.reactions ?? [];
            const filtered = current.filter((r) => r.from !== 'human');
            const nextReactions = [...filtered, { emoji, from: 'human' as const }];
            return {
              ...m,
              metadata_json: { ...(m.metadata_json ?? {}), reactions: nextReactions },
            };
          }),
        };
      })
    );

    if (getAuthToken()) {
      await apiFetch(`/conversations/${activeConversation.id}/messages/${msgId}/react`, {
        method: 'POST',
        body: JSON.stringify({ emoji }),
      }).catch(() => {});
    }
  }

  async function handleTakeover() {
    if (!activeConversation) return;
    setConversations((prev) =>
      prev.map((c) =>
        c.id === activeConversation.id
          ? { ...c, status: 'human_assigned', assigned_user_name: c.assigned_user_name ?? 'Atendente' }
          : c
      )
    );
  }

  async function handleReturnToAi() {
    if (!activeConversation) return;
    setConversations((prev) =>
      prev.map((c) =>
        c.id === activeConversation.id
          ? {
              ...c,
              status: 'ai_active',
              assigned_user_name: undefined,
              agent_name: c.agent_name ?? 'Triagem Geral',
            }
          : c
      )
    );

    if (getAuthToken()) {
      await apiFetch(`/conversations/${activeConversation.id}/return-to-ai`, {
        method: 'POST',
        body: '{}',
      }).catch(() => {});
    }
  }

  async function handleCloseConversation() {
    if (!activeConversation) return;
    setConversations((prev) =>
      prev.map((c) => (c.id === activeConversation.id ? { ...c, status: 'closed' } : c))
    );
    if (getAuthToken()) {
      await apiFetch(`/conversations/${activeConversation.id}/close`, {
        method: 'POST',
        body: '{}',
      }).catch(() => {});
    }
  }

  async function handleUpdateTags(nextTags: string[]) {
    if (!activeConversation) return;
    setConversations((prev) =>
      prev.map((c) => (c.id === activeConversation.id ? { ...c, contact_tags: nextTags } : c))
    );
    if (getAuthToken()) {
      await apiFetch(`/conversations/${activeConversation.id}/tags`, {
        method: 'POST',
        body: JSON.stringify({ tags: nextTags }),
      }).catch(() => {});
    }
  }

  function handleAddTag(tagValue: string) {
    if (!activeConversation) return;
    const clean = tagValue.trim().toLowerCase();
    if (!clean) return;
    const current = activeConversation.contact_tags ?? [];
    if (current.includes(clean)) return;
    void handleUpdateTags([...current, clean]);
    setNewTag('');
  }

  async function handleToggleGlobalAi(field: 'reply_personal' | 'reply_groups') {
    const next = { ...aiControl, [field]: !aiControl[field] };
    setAiControl(next);
    if (getAuthToken()) {
      await apiFetch('/settings/ai-control', {
        method: 'PATCH',
        body: JSON.stringify({ [field]: next[field] }),
      }).catch(() => {});
    }
  }

  async function handleToggleConversationAi(enabled: boolean) {
    if (!activeConversation) return;
    setConversations((prev) =>
      prev.map((c) =>
        c.id === activeConversation.id
          ? {
              ...c,
              ai_enabled: enabled,
              status: enabled ? 'ai_active' : c.status === 'ai_active' ? 'waiting_human' : c.status,
            }
          : c
      )
    );
    if (getAuthToken()) {
      await apiFetch(`/conversations/${activeConversation.id}/toggle-ai`, {
        method: 'POST',
        body: JSON.stringify({ enabled }),
      }).catch(() => {});
    }
  }

  async function handleSendToKanban() {
    if (!activeConversation || !getAuthToken()) return;
    try {
      const stRes = await apiFetch<{ stages: Array<{ id: string }> }>('/crm/stages');
      const firstStageId = stRes.stages?.[0]?.id;
      if (!firstStageId) return;

      await apiFetch('/crm/deals', {
        method: 'POST',
        body: JSON.stringify({
          stage_id: firstStageId,
          conversation_id: activeConversation.id,
          title: `Atendimento: ${activeConversation.contact_name}`,
          value_cents: 0,
        }),
      });
      setDealCreatedMsg(true);
      setTimeout(() => setDealCreatedMsg(false), 2500);
    } catch {
      // Ignora erro
    }
  }

  return (
    <div className="grid h-full min-h-0 w-full grid-cols-1 overflow-hidden bg-white lg:grid-cols-12">
      {/* COLUNA 1: Lista de Conversas (Pessoais vs Grupos) */}
      <div className="flex h-full min-h-0 flex-col border-b border-[#ECEEF2] bg-white lg:col-span-3 lg:border-r lg:border-b-0">
        <div className="space-y-3 border-b border-[#ECEEF2] p-3.5">
          {/* Busca */}
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[#9CA3AF]" />
            <input
              type="text"
              value={localSearch}
              onChange={(e) => setLocalSearch(e.target.value)}
              placeholder="Buscar contato ou mensagem..."
              className="h-9 w-full rounded-xl border border-[#E5E7EB] bg-[#F8F9FB] pr-3 pl-8.5 text-[12.5px] text-[#111827] placeholder-[#9CA3AF] focus:border-[#4F6BFF] focus:bg-white focus:outline-none"
            />
          </div>

          {/* Separação Pessoais vs Grupos */}
          <div className="grid grid-cols-3 gap-1 rounded-xl bg-[#F4F5F7] p-1">
            <button
              type="button"
              onClick={() => setScopeTab('personal')}
              className={`flex items-center justify-center gap-1 rounded-lg py-1.5 text-[11.5px] font-semibold transition-colors ${
                scopeTab === 'personal'
                  ? 'bg-white text-[#4F6BFF] shadow-xs'
                  : 'text-[#6B7280] hover:text-[#111827]'
              }`}
            >
              <User className="h-3 w-3" />
              <span>Pessoais ({personalCount})</span>
            </button>

            <button
              type="button"
              onClick={() => setScopeTab('groups')}
              className={`flex items-center justify-center gap-1 rounded-lg py-1.5 text-[11.5px] font-semibold transition-colors ${
                scopeTab === 'groups'
                  ? 'bg-white text-[#4F6BFF] shadow-xs'
                  : 'text-[#6B7280] hover:text-[#111827]'
              }`}
            >
              <Users className="h-3 w-3" />
              <span>Grupos ({groupsCount})</span>
            </button>

            <button
              type="button"
              onClick={() => setScopeTab('all')}
              className={`rounded-lg py-1.5 text-[11.5px] font-semibold transition-colors ${
                scopeTab === 'all'
                  ? 'bg-white text-[#4F6BFF] shadow-xs'
                  : 'text-[#6B7280] hover:text-[#111827]'
              }`}
            >
              Todos ({conversations.length})
            </button>
          </div>

          {/* Sub-filtros de Status */}
          <div className="flex flex-wrap gap-1">
            {(
              [
                { id: 'ALL', label: 'Abertas' },
                { id: 'ai_active', label: 'Automático' },
                { id: 'human', label: 'Humano' },
                { id: 'ai_paused_case', label: 'Casos' },
                { id: 'closed', label: 'Fechadas' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusTab(tab.id)}
                className={`rounded-lg px-2 py-1 text-[11px] font-semibold transition-colors ${
                  statusTab === tab.id
                    ? 'bg-[#4F6BFF] text-white'
                    : 'bg-[#F8F9FB] text-[#6B7280] hover:bg-[#EEF2FF] hover:text-[#4F6BFF]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* Controle Global da IA: Pessoais vs Grupos */}
          <div className="flex items-center justify-between gap-1.5 rounded-xl border border-[#ECEEF2] bg-[#F8F9FB] p-1 text-[11px]">
            <button
              type="button"
              onClick={() => void handleToggleGlobalAi('reply_personal')}
              title="Habilitar ou desabilitar IA automaticamente em chats pessoais"
              className={`flex flex-1 items-center justify-center gap-1 rounded-lg px-2 py-1 font-semibold transition-colors ${
                aiControl.reply_personal
                  ? 'bg-[#EEF2FF] text-[#4F6BFF]'
                  : 'bg-white text-[#9CA3AF]'
              }`}
            >
              <Bot className="h-3 w-3" />
              <span>Pessoais: {aiControl.reply_personal ? 'ON' : 'OFF'}</span>
            </button>

            <button
              type="button"
              onClick={() => void handleToggleGlobalAi('reply_groups')}
              title="Grupos ignorados por padrão. Clique para habilitar ou desabilitar IA em grupos"
              className={`flex flex-1 items-center justify-center gap-1 rounded-lg px-2 py-1 font-semibold transition-colors ${
                aiControl.reply_groups
                  ? 'bg-[#EEF2FF] text-[#4F6BFF]'
                  : 'bg-white text-[#9CA3AF]'
              }`}
            >
              <Users className="h-3 w-3" />
              <span>Grupos: {aiControl.reply_groups ? 'ON' : 'OFF'}</span>
            </button>
          </div>
        </div>

        {/* Lista */}
        <div className="min-h-0 flex-1 divide-y divide-[#F3F4F6] overflow-y-auto">
          {filteredConversations.length === 0 ? (
            <div className="p-8 text-center text-[12.5px] text-[#6B7280]">
              Nenhuma conversa em {scopeTab === 'groups' ? 'Grupos' : 'Pessoais'}.
            </div>
          ) : (
            filteredConversations.map((conv) => {
              const isSelected = activeConversation?.id === conv.id;
              const statusBadge = STATUS_LABEL[conv.status];

              return (
                <button
                  key={conv.id}
                  type="button"
                  onClick={() => setSelectedId(conv.id)}
                  className={`flex w-full items-start gap-2.5 border-l-2 p-3.5 text-left transition-colors ${
                    isSelected
                      ? 'border-l-[#4F6BFF] bg-[#EEF2FF]/60'
                      : 'border-l-transparent hover:bg-[#F9FAFB]'
                  }`}
                >
                  <ContactAvatar
                    name={conv.contact_name}
                    avatarUrl={conv.contact_avatar_url}
                    isGroup={conv.is_group}
                    channel={conv.channel}
                  />

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-1.5">
                      <span className="truncate text-[13px] font-bold text-[#111827]">
                        {conv.contact_name}
                      </span>
                      <span className="shrink-0 text-[10.5px] font-medium text-[#9CA3AF] tabular-nums">
                        {formatShortTime(conv.last_message_at)}
                      </span>
                    </div>

                    <p className="mt-0.5 truncate text-[12px] text-[#6B7280]">
                      {conv.last_message_preview || 'Sem mensagens'}
                    </p>

                    <div className="mt-1.5 flex items-center justify-between gap-1.5">
                      <span
                        className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-semibold ${statusBadge.className}`}
                      >
                        {statusBadge.text}
                      </span>

                      {conv.is_group && (
                        <span className="rounded bg-[#F3F4F6] px-1.5 py-0.5 text-[9.5px] font-semibold text-[#4B5563]">
                          Grupo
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

      {/* COLUNA 2: Chat Central Formatado */}
      <div className="flex h-full min-h-0 flex-col bg-[#F8F9FB] lg:col-span-6">
        {!activeConversation ? (
          <div className="flex flex-1 items-center justify-center p-8 text-[13.5px] text-[#6B7280]">
            Selecione uma conversa ao lado para iniciar o atendimento.
          </div>
        ) : (
          <>
            {/* Header do Chat */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#ECEEF2] bg-white px-4 py-3">
              <div className="flex items-center gap-3">
                <ContactAvatar
                  name={activeConversation.contact_name}
                  avatarUrl={activeConversation.contact_avatar_url}
                  isGroup={activeConversation.is_group}
                  channel={activeConversation.channel}
                />
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="text-[14.5px] font-bold text-[#111827]">
                      {activeConversation.contact_name}
                    </h2>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10.5px] font-semibold ${STATUS_LABEL[activeConversation.status].className}`}
                    >
                      {STATUS_LABEL[activeConversation.status].text}
                    </span>
                  </div>
                  <div className="text-[11.5px] text-[#6B7280]">
                    {activeConversation.is_group
                      ? 'Grupo WhatsApp'
                      : activeConversation.contact_phone ?? 'Contato'}{' '}
                    •{' '}
                    {activeConversation.assigned_user_name ??
                      activeConversation.agent_name ??
                      activeConversation.queue_name ??
                      'Triagem'}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-1.5">
                {activeConversation.status !== 'closed' && (() => {
                  const isAiOnForConv =
                    activeConversation.ai_enabled !== null &&
                    activeConversation.ai_enabled !== undefined
                      ? activeConversation.ai_enabled
                      : activeConversation.is_group
                        ? aiControl.reply_groups
                        : aiControl.reply_personal;
                  const activeAndRunning = isAiOnForConv && activeConversation.status === 'ai_active';

                  return (
                    <button
                      type="button"
                      onClick={() => void handleToggleConversationAi(!activeAndRunning)}
                      title={
                        activeAndRunning
                          ? 'IA ativa nesta conversa — clique para silenciar/pausar'
                          : 'IA desligada nesta conversa — clique para habilitar'
                      }
                      className={`inline-flex items-center gap-1 rounded-xl border px-2.5 py-1.5 text-[11.5px] font-semibold transition-colors ${
                        activeAndRunning
                          ? 'border-[#4F6BFF]/30 bg-[#EEF2FF] text-[#4F6BFF] hover:bg-[#E0E7FF]'
                          : 'border-[#E5E7EB] bg-[#F8F9FB] text-[#6B7280] hover:border-[#4F6BFF]/40 hover:text-[#4F6BFF]'
                      }`}
                    >
                      <Bot className="h-3.5 w-3.5" />
                      {activeAndRunning ? 'IA: Ligada' : 'IA: Desligada'}
                    </button>
                  );
                })()}

                {(activeConversation.status === 'human_assigned' ||
                  activeConversation.status === 'waiting_human') && (
                  <button
                    type="button"
                    onClick={() => void handleReturnToAi()}
                    className="inline-flex items-center gap-1 rounded-xl border border-[#4F6BFF]/30 bg-[#EEF2FF] px-2.5 py-1.5 text-[11.5px] font-semibold text-[#4F6BFF] hover:bg-[#E0E7FF]"
                  >
                    <Bot className="h-3.5 w-3.5" />
                    Devolver IA
                  </button>
                )}

                {activeConversation.status !== 'human_assigned' &&
                  activeConversation.status !== 'closed' && (
                    <button
                      type="button"
                      onClick={() => void handleTakeover()}
                      className="inline-flex items-center gap-1 rounded-xl bg-[#4F6BFF] px-2.5 py-1.5 text-[11.5px] font-semibold text-white hover:bg-[#3E58E6]"
                    >
                      <UserCheck className="h-3.5 w-3.5" />
                      Assumir
                    </button>
                  )}

                {activeConversation.status !== 'closed' && (
                  <button
                    type="button"
                    onClick={() => void handleCloseConversation()}
                    className="inline-flex items-center gap-1 rounded-xl border border-[#E5E7EB] bg-white px-2.5 py-1.5 text-[11.5px] font-semibold text-[#374151] hover:bg-[#F3F4F6]"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5 text-[#4F6BFF]" />
                    Fechar
                  </button>
                )}
              </div>
            </div>

            {/* Banner Pausa IA */}
            {activeConversation.status === 'ai_paused_case' && (
              <div className="mx-4 mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-2.5">
                <div className="flex items-start gap-2">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#DC2626]" />
                  <div>
                    <div className="text-[12px] font-bold text-[#991B1B]">
                      IA Pausada aguardando orientação
                    </div>
                    <p className="text-[11.5px] text-[#7F1D1D]">
                      {activeConversation.paused_question ??
                        'Caso aberto para validação humana.'}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onNavigateToCases}
                  className="inline-flex items-center gap-1 rounded-lg bg-[#4F6BFF] px-2.5 py-1 text-[11.5px] font-semibold text-white hover:bg-[#3E58E6]"
                >
                  Abrir Caso <ArrowRight className="h-3 w-3" />
                </button>
              </div>
            )}

            {/* Thread de Mensagens Formatadas */}
            <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-4">
              {activeConversation.messages.map((msg, idx) => {
                const prevMsg = idx > 0 ? activeConversation.messages[idx - 1] : null;
                const currentDay = formatDayLabel(msg.created_at);
                const prevDay = prevMsg ? formatDayLabel(prevMsg.created_at) : null;
                const showDayDivider = idx === 0 || currentDay !== prevDay;

                const isInternalNote = Boolean(msg.metadata_json?.internal_note);
                const isSystem = msg.sender_type === 'system' && !isInternalNote;
                const isContact = msg.sender_type === 'contact';
                const isAi = msg.sender_type === 'ai';
                const isHuman = msg.sender_type === 'human';

                return (
                  <div key={msg.id}>
                    {showDayDivider && (
                      <div className="my-3 flex items-center justify-center">
                        <span className="rounded-full bg-[#E5E7EB]/80 px-3 py-0.5 text-[10.5px] font-semibold text-[#4B5563]">
                          {currentDay}
                        </span>
                      </div>
                    )}

                    {isSystem ? (
                      <div className="flex justify-center py-1">
                        <span className="rounded-full bg-[#EEF2FF] px-3 py-1 text-[11px] font-medium text-[#4F6BFF]">
                          {msg.content} • {formatShortTime(msg.created_at)}
                        </span>
                      </div>
                    ) : isInternalNote ? (
                      <div className="flex justify-end">
                        <div className="max-w-[82%] rounded-2xl border border-[#FDE68A] bg-[#FEF3C7] px-3.5 py-2.5 text-[12.5px] text-[#92400E] shadow-xs">
                          <div className="mb-1 flex items-center gap-1 text-[10.5px] font-bold uppercase">
                            <StickyNote className="h-3 w-3" /> Nota Interna
                          </div>
                          <div>{formatRichMessage(msg.content)}</div>
                          <div className="mt-1 text-right text-[10px] opacity-75 tabular-nums">
                            {formatShortTime(msg.created_at)}
                          </div>
                        </div>
                      </div>
                    ) : (
                      <div
                        className={`group relative flex items-center gap-2 ${
                          isContact ? 'justify-start' : 'justify-end'
                        }`}
                      >
                        {isContact && (
                          <ContactAvatar
                            name={activeConversation.contact_name}
                            avatarUrl={activeConversation.contact_avatar_url}
                            isGroup={activeConversation.is_group}
                            channel={activeConversation.channel}
                            size="sm"
                          />
                        )}

                        {/* Ações ao lado esquerdo para mensagens enviadas (IA / Humano) */}
                        {!isContact && (
                          <div className="relative flex shrink-0 items-center gap-1 opacity-0 transition-opacity group-hover:opacity-100">
                            <button
                              type="button"
                              onClick={() =>
                                setReactPickerMsgId((curr) => (curr === msg.id ? null : msg.id))
                              }
                              title="Reagir com emoji"
                              className="rounded-lg border border-[#E5E7EB] bg-white p-1.5 text-[#6B7280] shadow-xs hover:text-[#4F6BFF]"
                            >
                              <SmilePlus className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setReplyingTo(msg)}
                              title="Responder mensagem"
                              className="rounded-lg border border-[#E5E7EB] bg-white p-1.5 text-[#6B7280] shadow-xs hover:text-[#4F6BFF]"
                            >
                              <Reply className="h-3.5 w-3.5" />
                            </button>

                            {reactPickerMsgId === msg.id && (
                              <div className="absolute right-0 bottom-9 z-20 flex items-center gap-1 rounded-full border border-[#E5E7EB] bg-white px-2 py-1 shadow-md">
                                {QUICK_REACTIONS.map((emoji) => (
                                  <button
                                    key={emoji}
                                    type="button"
                                    onClick={() => void handleReactMessage(msg.id, emoji)}
                                    className="rounded-full px-1 text-[15px] transition-transform hover:scale-125"
                                  >
                                    {emoji}
                                  </button>
                                ))}
                              </div>
                            )}
                          </div>
                        )}

                        <div className="relative flex max-w-[74%] flex-col">
                          <div
                            className={`rounded-2xl px-3.5 py-2.5 text-[13px] leading-relaxed shadow-xs ${
                              isContact
                                ? 'rounded-bl-sm border border-[#ECEEF2] bg-white text-[#111827]'
                                : isAi
                                  ? 'rounded-br-sm bg-[#EEF2FF] text-[#1E293B] ring-1 ring-[#C7D2FE]'
                                  : 'rounded-br-sm bg-[#4F6BFF] text-white'
                            }`}
                          >
                            {(isAi || isHuman) && (
                              <div
                                className={`mb-1 flex items-center gap-1 text-[10.5px] font-bold ${
                                  isAi ? 'text-[#4F6BFF]' : 'text-white/85'
                                }`}
                              >
                                {isAi && <Bot className="h-3 w-3" />}
                                <span>
                                  {msg.sender_name ??
                                    (isAi
                                      ? activeConversation.agent_name ?? 'IA'
                                      : 'Atendente')}
                                </span>
                              </div>
                            )}

                            {msg.metadata_json?.quoted_message && (
                              <div
                                className={`mb-2 rounded-lg border-l-2 px-2.5 py-1.5 text-[11.5px] ${
                                  isHuman
                                    ? 'border-white/70 bg-white/15 text-white/90'
                                    : 'border-[#4F6BFF] bg-[#F8F9FB] text-[#4B5563]'
                                }`}
                              >
                                <div className="line-clamp-2">
                                  {msg.metadata_json.quoted_message.content}
                                </div>
                              </div>
                            )}

                            <MessageMedia msg={msg} isHuman={isHuman} />

                            <div className="break-words">
                              {formatRichMessage(msg.content, isHuman)}
                            </div>

                            <div
                              className={`mt-1 flex items-center justify-end gap-1 text-[10px] tabular-nums ${
                                isHuman ? 'text-white/80' : 'text-[#9CA3AF]'
                              }`}
                            >
                              <span>{formatShortTime(msg.created_at)}</span>
                              {!isContact && <CheckCheck className="h-3 w-3" />}
                            </div>
                          </div>

                          {/* Reações aplicadas (cliente ou atendente) */}
                          {(msg.metadata_json?.reactions?.length ?? 0) > 0 && (
                            <div
                              className={`mt-1 flex flex-wrap gap-1 ${
                                isContact ? 'justify-start' : 'justify-end'
                              }`}
                            >
                              {msg.metadata_json?.reactions?.map((r, rIdx) => (
                                <span
                                  key={`${r.from}-${rIdx}`}
                                  className="inline-flex items-center gap-1 rounded-full border border-[#E5E7EB] bg-white px-2 py-0.5 text-[11px] shadow-2xs"
                                  title={r.from === 'client' ? 'Reação do cliente' : 'Sua reação'}
                                >
                                  <span>{r.emoji}</span>
                                </span>
                              ))}
                            </div>
                          )}
                        </div>

                        {/* Ações ao lado direito para mensagens recebidas do cliente */}
                        {isContact && (
                          <div className="relative flex shrink-0 items-center gap-1 opacity-0 transition-opacity group-hover:opacity-100">
                            <button
                              type="button"
                              onClick={() => setReplyingTo(msg)}
                              title="Responder mensagem"
                              className="rounded-lg border border-[#E5E7EB] bg-white p-1.5 text-[#6B7280] shadow-xs hover:text-[#4F6BFF]"
                            >
                              <Reply className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setReactPickerMsgId((curr) => (curr === msg.id ? null : msg.id))
                              }
                              title="Reagir com emoji"
                              className="rounded-lg border border-[#E5E7EB] bg-white p-1.5 text-[#6B7280] shadow-xs hover:text-[#4F6BFF]"
                            >
                              <SmilePlus className="h-3.5 w-3.5" />
                            </button>

                            {reactPickerMsgId === msg.id && (
                              <div className="absolute bottom-9 left-0 z-20 flex items-center gap-1 rounded-full border border-[#E5E7EB] bg-white px-2 py-1 shadow-md">
                                {QUICK_REACTIONS.map((emoji) => (
                                  <button
                                    key={emoji}
                                    type="button"
                                    onClick={() => void handleReactMessage(msg.id, emoji)}
                                    className="rounded-full px-1 text-[15px] transition-transform hover:scale-125"
                                  >
                                    {emoji}
                                  </button>
                                ))}
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
              <div ref={messagesEndRef} />
            </div>

            {/* Composer estilo Deskcomm (Responder / Nota interna) */}
            <div className="border-t border-[#ECEEF2] bg-white p-3.5">
              {replyingTo && (
                <div className="mb-2 flex items-center justify-between gap-2 rounded-xl border-l-2 border-[#4F6BFF] bg-[#EEF2FF]/70 px-3 py-2 text-[12px]">
                  <div className="min-w-0">
                    <div className="font-bold text-[#4F6BFF]">
                      Respondendo a mensagem
                    </div>
                    <div className="truncate text-[#374151]">{replyingTo.content}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setReplyingTo(null)}
                    className="text-[#6B7280] hover:text-[#111827]"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              )}

              <div className="mb-2 flex items-center justify-between gap-1.5">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setComposerMode('reply')}
                    className={`rounded-lg px-3 py-1 text-[11.5px] font-semibold transition-colors ${
                      composerMode === 'reply'
                        ? 'bg-[#4F6BFF] text-white'
                        : 'bg-[#F4F5F7] text-[#6B7280] hover:text-[#111827]'
                    }`}
                  >
                    Responder
                  </button>
                  <button
                    type="button"
                    onClick={() => setComposerMode('note')}
                    className={`rounded-lg px-3 py-1 text-[11.5px] font-semibold transition-colors ${
                      composerMode === 'note'
                        ? 'bg-[#FEF3C7] text-[#92400E] ring-1 ring-[#FDE68A]'
                        : 'bg-[#F4F5F7] text-[#6B7280] hover:text-[#111827]'
                    }`}
                  >
                    Nota interna
                  </button>
                </div>

                {quickReplies.length > 0 && (
                  <div className="relative">
                    <button
                      type="button"
                      onClick={() => setShowQuickReplies((v) => !v)}
                      className="inline-flex items-center gap-1 rounded-lg border border-[#E5E7EB] bg-[#F8F9FB] px-2.5 py-1 text-[11.5px] font-semibold text-[#4F6BFF] hover:bg-[#EEF2FF]"
                    >
                      <Zap className="h-3.5 w-3.5" /> Respostas Rápidas
                    </button>

                    {showQuickReplies && (
                      <div className="absolute right-0 bottom-9 z-30 w-72 rounded-2xl border border-[#E5E7EB] bg-white p-2 shadow-lg">
                        <div className="mb-1 px-2 text-[10.5px] font-bold uppercase text-[#9CA3AF]">
                          Inserir atalho
                        </div>
                        <div className="max-h-48 space-y-1 overflow-y-auto">
                          {quickReplies.map((qr) => (
                            <button
                              key={qr.id}
                              type="button"
                              onClick={() => {
                                setDraft(qr.content);
                                setShowQuickReplies(false);
                              }}
                              className="flex w-full flex-col rounded-xl px-2.5 py-1.5 text-left hover:bg-[#EEF2FF]"
                            >
                              <span className="font-mono text-[11px] font-bold text-[#4F6BFF]">
                                {qr.shortcut} — {qr.title}
                              </span>
                              <span className="line-clamp-1 text-[11.5px] text-[#4B5563]">
                                {qr.content}
                              </span>
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>

              <div className="flex items-end gap-2">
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
                    composerMode === 'note'
                      ? 'Escreva uma nota interna (visível apenas para a equipe)...'
                      : 'Escreva uma mensagem (*negrito*, _itálico_, Enter para enviar)...'
                  }
                  disabled={activeConversation.status === 'closed'}
                  className={`flex-1 resize-none rounded-xl border px-3.5 py-2 text-[13px] text-[#111827] placeholder-[#9CA3AF] focus:outline-none disabled:opacity-60 ${
                    composerMode === 'note'
                      ? 'border-[#FDE68A] bg-[#FFFBEB]'
                      : 'border-[#E5E7EB] bg-[#F8F9FB] focus:border-[#4F6BFF] focus:bg-white'
                  }`}
                />
                <button
                  type="button"
                  onClick={() => void handleSendMessage()}
                  disabled={!draft.trim() || sending || activeConversation.status === 'closed'}
                  className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-[#4F6BFF] px-4 text-[12.5px] font-semibold text-white shadow-xs transition-colors hover:bg-[#3E58E6] disabled:opacity-50"
                >
                  <Send className="h-4 w-4" />
                  <span>Enviar</span>
                </button>
              </div>
            </div>
          </>
        )}
      </div>

      {/* COLUNA 3: Painel Direito (Detalhes do Contato & Tags) */}
      <div className="hidden h-full min-h-0 flex-col gap-4 overflow-y-auto border-l border-[#ECEEF2] bg-white p-4 lg:col-span-3 lg:flex">
        {activeConversation ? (
          <>
            {/* Card Contato */}
            <div className="rounded-2xl border border-[#ECEEF2] bg-[#F8F9FB] p-4">
              <div className="text-[11px] font-bold uppercase tracking-wider text-[#9CA3AF]">
                Contato
              </div>
              <div className="mt-3 flex items-center gap-3">
                <ContactAvatar
                  name={activeConversation.contact_name}
                  avatarUrl={activeConversation.contact_avatar_url}
                  isGroup={activeConversation.is_group}
                  channel={activeConversation.channel}
                  size="lg"
                />
                <div className="min-w-0">
                  <div className="truncate text-[14.5px] font-bold text-[#111827]">
                    {activeConversation.contact_name}
                  </div>
                  <div className="truncate text-[12px] text-[#6B7280]">
                    {activeConversation.contact_phone ?? 'Sem número'}
                  </div>
                </div>
              </div>

              <div className="mt-3.5 space-y-1.5 border-t border-[#ECEEF2] pt-3 text-[12px]">
                <div className="flex justify-between">
                  <span className="text-[#6B7280]">Tipo:</span>
                  <span className="font-semibold text-[#111827]">
                    {activeConversation.is_group ? 'Grupo' : 'Contato Pessoal'}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#6B7280]">Canal:</span>
                  <span className="font-semibold text-[#111827]">
                    {CHANNEL_LABEL[activeConversation.channel].label}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#6B7280]">Agente / Fila:</span>
                  <span className="font-semibold text-[#4F6BFF]">
                    {activeConversation.agent_name ?? activeConversation.queue_name ?? 'Triagem'}
                  </span>
                </div>
              </div>

              <button
                type="button"
                onClick={() => void handleSendToKanban()}
                className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-xl border border-[#4F6BFF]/30 bg-white py-2 text-[12px] font-semibold text-[#4F6BFF] transition-colors hover:bg-[#EEF2FF]"
              >
                <Kanban className="h-3.5 w-3.5" />
                {dealCreatedMsg ? 'Enviado para o Kanban!' : 'Enviar para o Funil (Kanban)'}
              </button>
            </div>

            {/* Resumo IA */}
            {activeConversation.ai_summary && (
              <div className="rounded-2xl border border-[#E0E7FF] bg-[#EEF2FF]/60 p-4">
                <div className="flex items-center gap-1.5 text-[11.5px] font-bold text-[#2E44C4]">
                  <Sparkles className="h-3.5 w-3.5 text-[#4F6BFF]" />
                  Resumo da IA
                </div>
                <p className="mt-1.5 text-[12px] leading-relaxed text-[#374151]">
                  {activeConversation.ai_summary}
                </p>
              </div>
            )}

            {/* Tags da Conversa */}
            <div className="rounded-2xl border border-[#ECEEF2] bg-white p-4">
              <div className="flex items-center gap-1.5 text-[12.5px] font-bold text-[#111827]">
                <Tag className="h-3.5 w-3.5 text-[#4F6BFF]" />
                Tags da conversa
              </div>

              <div className="mt-2.5 flex flex-wrap gap-1.5">
                {(activeConversation.contact_tags ?? []).length === 0 ? (
                  <span className="text-[11.5px] text-[#9CA3AF]">Sem tags aplicadas.</span>
                ) : (
                  (activeConversation.contact_tags ?? []).map((tag) => (
                    <span
                      key={tag}
                      className="inline-flex items-center gap-1 rounded-full bg-[#EEF2FF] px-2.5 py-1 text-[11px] font-semibold text-[#4F6BFF]"
                    >
                      {tag}
                      <button
                        type="button"
                        onClick={() =>
                          void handleUpdateTags(
                            (activeConversation.contact_tags ?? []).filter((t) => t !== tag)
                          )
                        }
                        className="hover:text-[#DC2626]"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </span>
                  ))
                )}
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleAddTag(newTag);
                }}
                className="mt-3 flex items-center gap-1.5"
              >
                <input
                  type="text"
                  value={newTag}
                  onChange={(e) => setNewTag(e.target.value)}
                  placeholder="Nova tag..."
                  className="h-8 flex-1 rounded-xl border border-[#E5E7EB] bg-[#F8F9FB] px-2.5 text-[12px] focus:border-[#4F6BFF] focus:bg-white focus:outline-none"
                />
                <button
                  type="submit"
                  className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#4F6BFF] text-white hover:bg-[#3E58E6]"
                >
                  <Plus className="h-3.5 w-3.5" />
                </button>
              </form>

              <div className="mt-2.5 flex flex-wrap gap-1">
                {SUGGESTED_TAGS.map((tag) => (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => handleAddTag(tag)}
                    className="rounded-lg border border-[#E5E7EB] bg-[#F8F9FB] px-2 py-0.5 text-[10.5px] font-medium text-[#4B5563] hover:border-[#4F6BFF]/40 hover:bg-[#EEF2FF] hover:text-[#4F6BFF]"
                  >
                    + {tag}
                  </button>
                ))}
              </div>
            </div>
          </>
        ) : (
          <div className="text-[12.5px] text-[#9CA3AF]">
            Nenhum contato selecionado.
          </div>
        )}
      </div>
    </div>
  );
}

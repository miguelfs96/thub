import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Calendar,
  Plus,
  Bot,
  Users,
  AlertTriangle,
  Search,
  SlidersHorizontal,
  ArrowUpRight,
  ArrowDownRight,
  Inbox,
  Wrench,
  Sparkles,
  RefreshCw,
  QrCode,
  Clock,
  MessageSquare,
} from 'lucide-react';
import type { ConversationStatus } from '@omnihub/shared';
import { apiFetch, getAuthToken } from '../../lib/api';
import type { ModuleId } from '../../types/navigation';

interface DashboardViewProps {
  globalSearch: string;
  realtimeTick?: number;
  onNavigate: (module: ModuleId) => void;
}

interface DashboardSummaryResponse {
  counts: {
    ai_active: number;
    human_assigned: number;
    waiting_human: number;
    ai_paused_case: number;
    closed: number;
    total_conversations: number;
    open_cases: number;
    total_messages: number;
    active_inbox: number;
  };
  recentConversations: Array<{
    id: string;
    channel: 'whatsapp' | 'instagram' | 'messenger';
    status: ConversationStatus;
    last_message_at: string;
    contact_name: string | null;
    contact_phone: string | null;
    agent_name: string | null;
    queue_name: string | null;
    assigned_user_name: string | null;
  }>;
}

const EMPTY_COUNTS: DashboardSummaryResponse['counts'] = {
  ai_active: 0,
  human_assigned: 0,
  waiting_human: 0,
  ai_paused_case: 0,
  closed: 0,
  total_conversations: 0,
  open_cases: 0,
  total_messages: 0,
  active_inbox: 0,
};

const STATUS_BADGE: Record<ConversationStatus, { label: string; className: string }> = {
  ai_active: { label: 'IA Ativa', className: 'bg-[#ECFDF5] text-[#047857]' },
  ai_paused_case: { label: 'Pausado (Caso)', className: 'bg-[#FEF2F2] text-[#B91C1C]' },
  waiting_human: { label: 'Aguardando', className: 'bg-[#FFFBEB] text-[#B45309]' },
  human_assigned: { label: 'Humano', className: 'bg-[#EEF2FF] text-[#4F6BFF]' },
  closed: { label: 'Encerrada', className: 'bg-[#F3F4F6] text-[#4B5563]' },
};

const CHANNEL_INFO: Record<'whatsapp' | 'instagram' | 'messenger', { label: string; dot: string }> = {
  whatsapp: { label: 'WhatsApp', dot: 'bg-[#22C55E]' },
  instagram: { label: 'Instagram', dot: 'bg-[#4F6BFF]' },
  messenger: { label: 'Messenger', dot: 'bg-[#64748B]' },
};

function getInitials(label: string): string {
  return (
    label
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() ?? '')
      .join('') || 'CT'
  );
}

function formatRelativeTime(iso: string): string {
  const diffMin = Math.floor((Date.now() - new Date(iso).getTime()) / 60_000);
  if (diffMin < 1) return 'Agora';
  if (diffMin < 60) return `${diffMin}m atrás`;
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return `${diffHours}h atrás`;
  return new Date(iso).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
}

export function DashboardView({ globalSearch, realtimeTick = 0, onNavigate }: DashboardViewProps) {
  const [statusFilter, setStatusFilter] = useState<'ALL' | ConversationStatus>('ALL');
  const [localSearch, setLocalSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [summary, setSummary] = useState<DashboardSummaryResponse>({
    counts: EMPTY_COUNTS,
    recentConversations: [],
  });

  const loadSummary = useCallback(async () => {
    if (!getAuthToken()) {
      setLoading(false);
      return;
    }
    setError(null);
    try {
      const res = await apiFetch<DashboardSummaryResponse>('/dashboard/summary');
      setSummary(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível carregar o resumo do dashboard.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadSummary();
  }, [loadSummary, realtimeTick]);

  const todayLabel = useMemo(
    () =>
      new Date().toLocaleDateString('pt-BR', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      }),
    []
  );

  const filteredRows = useMemo(() => {
    const q = (localSearch || globalSearch).trim().toLowerCase();
    return summary.recentConversations
      .filter((row) => {
        const matchesStatus = statusFilter === 'ALL' || row.status === statusFilter;
        const contact = (row.contact_name ?? row.contact_phone ?? '').toLowerCase();
        const agentOrQueue = (row.agent_name ?? row.assigned_user_name ?? row.queue_name ?? '').toLowerCase();
        const matchesQuery =
          !q ||
          contact.includes(q) ||
          agentOrQueue.includes(q) ||
          row.channel.toLowerCase().includes(q);
        return matchesStatus && matchesQuery;
      })
      .slice(0, 6);
  }, [summary.recentConversations, globalSearch, localSearch, statusFilter]);

  const humanCount = summary.counts.human_assigned + summary.counts.waiting_human;
  const totalConv = summary.counts.total_conversations;
  const resolutionRate =
    totalConv > 0 ? Math.round((summary.counts.ai_active / totalConv) * 1000) / 10 : 0;

  const statusBreakdown = useMemo(
    () => [
      { key: 'ai_active', label: 'IA Ativa', value: summary.counts.ai_active, bar: 'bg-[#4F6BFF]' },
      { key: 'human_assigned', label: 'Atendimento Humano', value: summary.counts.human_assigned, bar: 'bg-[#10B981]' },
      { key: 'waiting_human', label: 'Aguardando Fila', value: summary.counts.waiting_human, bar: 'bg-[#F59E0B]' },
      { key: 'ai_paused_case', label: 'Pausado (Caso)', value: summary.counts.ai_paused_case, bar: 'bg-[#EF4444]' },
      { key: 'closed', label: 'Encerradas', value: summary.counts.closed, bar: 'bg-[#9CA3AF]' },
    ],
    [summary.counts]
  );

  const recentActivity = useMemo(
    () =>
      summary.recentConversations.slice(0, 4).map((conv) => {
        const title = conv.contact_name ?? conv.contact_phone ?? 'Contato';
        const statusMeta = STATUS_BADGE[conv.status];
        const channelMeta = CHANNEL_INFO[conv.channel];
        return {
          id: conv.id,
          title,
          subtitle: `${statusMeta.label} • ${channelMeta.label}`,
          time: formatRelativeTime(conv.last_message_at),
          initials: getInitials(title),
          badgeClass: statusMeta.className,
        };
      }),
    [summary.recentConversations]
  );

  return (
    <div className="animate-view-in space-y-5">
      {/* Cabeçalho da página */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-[22px] font-bold tracking-tight text-[#111827]">
            Dashboard
          </h1>
          <p className="text-[12.5px] text-[#6B7280]">
            Visão geral em tempo real dos atendimentos, canais e automações
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <div className="inline-flex h-9 items-center gap-2 rounded-xl border border-[#E5E7EB] bg-white px-3.5 text-[12.5px] font-medium text-[#374151] capitalize">
            <Calendar className="h-3.5 w-3.5 text-[#6B7280]" aria-hidden="true" />
            <span>{todayLabel}</span>
          </div>

          <button
            type="button"
            onClick={() => void loadSummary()}
            aria-label="Atualizar dashboard"
            title="Atualizar dados"
            className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-[#E5E7EB] bg-white text-[#4B5563] transition-colors hover:bg-[#F3F4F6] hover:text-[#111827]"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
          </button>

          <button
            type="button"
            onClick={() => onNavigate('agents')}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#4F6BFF] px-4 text-[12.5px] font-semibold text-white shadow-sm transition-colors hover:bg-[#3E58E6]"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>Novo Agente</span>
          </button>
        </div>
      </div>

      {/* Erro recuperável (nunca falha silenciosamente) */}
      {error && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-[13px] text-[#991B1B]"
        >
          <span>{error}</span>
          <button
            type="button"
            onClick={() => void loadSummary()}
            className="rounded-lg bg-white px-3 py-1 text-[12px] font-semibold text-[#991B1B] ring-1 ring-[#FCA5A5] transition-colors hover:bg-[#FEE2E2]"
          >
            Tentar novamente
          </button>
        </div>
      )}

      {/* Grid Principal 2 Colunas (8 + 4) */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        {/* Coluna Esquerda (8 cols) */}
        <div className="space-y-5 xl:col-span-8">
          {/* 3 KPI Cards */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <button
              type="button"
              onClick={() => onNavigate('inbox')}
              className="card-surface card-surface-interactive rounded-2xl p-4.5 text-left"
            >
              <div className="flex items-center justify-between">
                <span className="text-[13px] font-medium text-[#6B7280]">IA Ativa</span>
                <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#EEF2FF] text-[#4F6BFF]">
                  <Bot className="h-4 w-4" aria-hidden="true" />
                </span>
              </div>
              <div className="mt-2.5 text-[28px] font-bold tracking-tight text-[#111827] tabular-nums">
                {loading ? '—' : summary.counts.ai_active}
              </div>
              <div className="mt-2 flex items-center justify-between text-[11.5px]">
                <span className="text-[#6B7280]">Conversas ativas</span>
                <span className="inline-flex items-center gap-0.5 font-semibold text-[#047857]">
                  <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" /> Tempo real
                </span>
              </div>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('inbox')}
              className="card-surface card-surface-interactive rounded-2xl p-4.5 text-left"
            >
              <div className="flex items-center justify-between">
                <span className="text-[13px] font-medium text-[#6B7280]">Atendimento Humano</span>
                <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#ECFDF5] text-[#047857]">
                  <Users className="h-4 w-4" aria-hidden="true" />
                </span>
              </div>
              <div className="mt-2.5 text-[28px] font-bold tracking-tight text-[#111827] tabular-nums">
                {loading ? '—' : humanCount}
              </div>
              <div className="mt-2 flex items-center justify-between text-[11.5px]">
                <span className="text-[#6B7280]">Em fila / atribuídas</span>
                <span className="inline-flex items-center gap-0.5 font-semibold text-[#4F6BFF]">
                  <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" /> Inbox
                </span>
              </div>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('ai-cases')}
              className="card-surface card-surface-interactive rounded-2xl p-4.5 text-left"
            >
              <div className="flex items-center justify-between">
                <span className="text-[13px] font-medium text-[#6B7280]">Casos Pausados (IA)</span>
                <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#FEF2F2] text-[#DC2626]">
                  <AlertTriangle className="h-4 w-4" aria-hidden="true" />
                </span>
              </div>
              <div className="mt-2.5 text-[28px] font-bold tracking-tight text-[#111827] tabular-nums">
                {loading ? '—' : summary.counts.open_cases}
              </div>
              <div className="mt-2 flex items-center justify-between text-[11.5px]">
                <span className="text-[#6B7280]">Aguardando revisão</span>
                <span className="inline-flex items-center gap-0.5 font-semibold text-[#B91C1C]">
                  <ArrowDownRight className="h-3.5 w-3.5" aria-hidden="true" /> Revisar
                </span>
              </div>
            </button>
          </div>

          {/* Distribuição real por status */}
          <div className="card-surface rounded-2xl p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="text-[13px] font-medium text-[#6B7280]">
                  Distribuição das conversas
                </div>
                <div className="mt-1 flex items-baseline gap-2.5">
                  <span className="text-[28px] font-bold tracking-tight text-[#111827] tabular-nums">
                    {loading ? '—' : summary.counts.total_messages}
                  </span>
                  <span className="text-[12px] font-semibold text-[#047857] tabular-nums">
                    mensagens em {summary.counts.total_conversations} conversas
                  </span>
                </div>
              </div>

              <span className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5E7EB] bg-[#F9FAFB] px-2.5 py-1 text-[11.5px] font-semibold text-[#374151]">
                <MessageSquare className="h-3.5 w-3.5 text-[#4F6BFF]" aria-hidden="true" />
                Dados reais
              </span>
            </div>

            <div className="mt-5 space-y-3">
              {statusBreakdown.map((item) => {
                const pct = totalConv > 0 ? Math.round((item.value / totalConv) * 100) : 0;
                return (
                  <div key={item.key} className="space-y-1">
                    <div className="flex items-center justify-between text-[12px]">
                      <span className="font-medium text-[#374151]">{item.label}</span>
                      <span className="font-semibold text-[#111827] tabular-nums">
                        {item.value} <span className="font-normal text-[#6B7280]">({pct}%)</span>
                      </span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-[#F1F3F6]">
                      <div
                        className={`h-full rounded-full ${item.bar} transition-all duration-300`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Tabela Atendimentos Recentes */}
          <div className="card-surface rounded-2xl p-5">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-[15px] font-bold text-[#111827]">
                Atendimentos Recentes
              </h2>

              <div className="flex items-center gap-2">
                <div className="relative">
                  <Search
                    className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[#9CA3AF]"
                    aria-hidden="true"
                  />
                  <input
                    type="search"
                    value={localSearch}
                    onChange={(e) => setLocalSearch(e.target.value)}
                    placeholder="Buscar..."
                    aria-label="Filtrar atendimentos recentes"
                    className="h-8 w-[160px] rounded-xl border border-[#E5E7EB] bg-[#F8F9FB] pr-3 pl-8 text-[12px] text-[#111827] placeholder-[#9CA3AF] focus:border-[#4F6BFF] focus:bg-white focus:outline-none"
                  />
                </div>

                <div className="relative">
                  <SlidersHorizontal
                    className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[#4B5563]"
                    aria-hidden="true"
                  />
                  <select
                    aria-label="Filtrar status"
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(e.target.value as 'ALL' | ConversationStatus)}
                    className="h-8 cursor-pointer appearance-none rounded-xl border border-[#E5E7EB] bg-white pr-6 pl-8 text-[12px] font-semibold text-[#374151] focus:border-[#4F6BFF] focus:outline-none"
                  >
                    <option value="ALL">Todos</option>
                    <option value="ai_active">IA Ativa</option>
                    <option value="ai_paused_case">Pausado (Caso)</option>
                    <option value="human_assigned">Humano</option>
                    <option value="waiting_human">Aguardando</option>
                  </select>
                </div>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full min-w-[580px] border-collapse text-left">
                <thead>
                  <tr className="border-b border-[#F1F3F6] text-[11.5px] font-semibold text-[#6B7280]">
                    <th className="py-2.5 pr-3">Contato</th>
                    <th className="px-3 py-2.5">Última Mensagem</th>
                    <th className="px-3 py-2.5">Canal</th>
                    <th className="px-3 py-2.5">Agente / Fila</th>
                    <th className="py-2.5 pl-3 text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F3F4F6] text-[13px]">
                  {loading ? (
                    Array.from({ length: 3 }).map((_, idx) => (
                      <tr key={idx}>
                        <td colSpan={5} className="py-3">
                          <div className="h-6 w-full animate-pulse rounded-lg bg-[#F1F3F6]" />
                        </td>
                      </tr>
                    ))
                  ) : filteredRows.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-10 text-center">
                        <p className="text-[13px] font-medium text-[#374151]">
                          Nenhuma conversa encontrada ainda.
                        </p>
                        <p className="mt-1 text-[12px] text-[#6B7280]">
                          Conecte seu WhatsApp para começar a receber atendimentos.
                        </p>
                        <button
                          type="button"
                          onClick={() => onNavigate('channels')}
                          className="mt-3 inline-flex items-center gap-1.5 rounded-xl bg-[#EEF2FF] px-3.5 py-1.5 text-[12px] font-semibold text-[#4F6BFF] transition-colors hover:bg-[#E0E7FF]"
                        >
                          <QrCode className="h-3.5 w-3.5" aria-hidden="true" />
                          Conectar canal
                        </button>
                      </td>
                    </tr>
                  ) : (
                    filteredRows.map((row) => {
                      const statusMeta = STATUS_BADGE[row.status];
                      const channelMeta = CHANNEL_INFO[row.channel];
                      const dateStr = new Date(row.last_message_at).toLocaleString('pt-BR', {
                        day: '2-digit',
                        month: '2-digit',
                        hour: '2-digit',
                        minute: '2-digit',
                      });

                      return (
                        <tr
                          key={row.id}
                          onClick={() => onNavigate('inbox')}
                          className="cursor-pointer transition-colors hover:bg-[#F9FAFB]"
                        >
                          <td className="py-3 pr-3">
                            <div className="font-semibold text-[#111827]">
                              {row.contact_name ?? row.contact_phone ?? 'Contato'}
                            </div>
                            <div className="text-[11px] text-[#6B7280]">
                              {row.contact_phone ?? row.id.slice(0, 8)}
                            </div>
                          </td>
                          <td className="px-3 py-3 text-[12.5px] text-[#4B5563] tabular-nums">
                            {dateStr}
                          </td>
                          <td className="px-3 py-3">
                            <span className="inline-flex items-center gap-1.5 text-[12.5px] font-medium text-[#374151]">
                              <span className={`h-2 w-2 rounded-full ${channelMeta.dot}`} aria-hidden="true" />
                              {channelMeta.label}
                            </span>
                          </td>
                          <td className="px-3 py-3 text-[12.5px] text-[#4B5563]">
                            {row.assigned_user_name ?? row.agent_name ?? row.queue_name ?? 'Triagem'}
                          </td>
                          <td className="py-3 pl-3 text-right">
                            <span
                              className={`inline-flex rounded-full px-2.5 py-1 text-[11px] font-semibold ${statusMeta.className}`}
                            >
                              {statusMeta.label}
                            </span>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        {/* Coluna Direita (4 cols) */}
        <div className="space-y-5 xl:col-span-4">
          {/* Card Hero Operação IA */}
          <div className="card-surface rounded-2xl p-5">
            <div className="mb-3.5 flex items-center justify-between">
              <h2 className="text-[15px] font-bold text-[#111827]">Operação IA</h2>
              <button
                type="button"
                onClick={() => onNavigate('providers')}
                className="rounded-lg border border-[#E5E7EB] px-2.5 py-1 text-[11.5px] font-semibold text-[#374151] transition-colors hover:bg-[#F3F4F6]"
              >
                Configurar IA
              </button>
            </div>

            <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-[#5B7BFF] via-[#4F6BFF] to-[#2F44C8] p-5 text-white shadow-[0_12px_28px_-8px_rgba(79,107,255,0.45)]">
              <div className="pointer-events-none absolute -top-10 -right-10 h-36 w-36 rounded-full bg-white/10 blur-xl" />
              <div className="flex items-center justify-between text-[12px] text-white/85">
                <span>Taxa de Conversas com IA</span>
                <Sparkles className="h-4 w-4 text-white/90" aria-hidden="true" />
              </div>
              <div className="mt-2 text-[32px] font-bold tracking-tight tabular-nums">
                {loading ? '—' : `${resolutionRate}%`}
              </div>
              <div className="mt-5 flex items-end justify-between text-[12px]">
                <div>
                  <div className="text-white/75">Inbox Ativa</div>
                  <div className="mt-0.5 font-semibold tabular-nums">{summary.counts.active_inbox} conversas</div>
                </div>
                <div className="text-right">
                  <div className="text-white/75">Casos Abertos</div>
                  <div className="mt-0.5 font-semibold tabular-nums">{summary.counts.open_cases}</div>
                </div>
              </div>
            </div>

            {/* Ações Rápidas */}
            <div className="mt-4 grid grid-cols-4 gap-2">
              {[
                { label: 'Inbox', icon: Inbox, target: 'inbox' as ModuleId },
                { label: 'Canais', icon: QrCode, target: 'channels' as ModuleId },
                { label: 'Follow-up', icon: Clock, target: 'followups' as ModuleId },
                { label: 'Tools', icon: Wrench, target: 'tools' as ModuleId },
              ].map((btn) => {
                const Icon = btn.icon;
                return (
                  <button
                    key={btn.label}
                    type="button"
                    onClick={() => onNavigate(btn.target)}
                    className="flex flex-col items-center justify-center gap-1 rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] py-2.5 text-[11px] font-semibold text-[#374151] transition-colors hover:border-[#4F6BFF]/40 hover:bg-[#EEF2FF] hover:text-[#4F6BFF]"
                  >
                    <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{btn.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Atividade Recente real */}
          <div className="card-surface rounded-2xl p-5">
            <div className="mb-3.5 flex items-center justify-between">
              <h2 className="text-[14.5px] font-bold text-[#111827]">Atividade Recente</h2>
              <button
                type="button"
                onClick={() => onNavigate('inbox')}
                className="text-[12px] font-semibold text-[#4F6BFF] hover:underline"
              >
                Ver tudo
              </button>
            </div>

            {recentActivity.length === 0 ? (
              <p className="py-4 text-center text-[12.5px] text-[#6B7280]">
                As últimas movimentações aparecerão aqui assim que chegarem mensagens.
              </p>
            ) : (
              <div className="space-y-3">
                {recentActivity.map((act) => (
                  <button
                    key={act.id}
                    type="button"
                    onClick={() => onNavigate('inbox')}
                    className="flex w-full items-center justify-between gap-3 rounded-xl p-1.5 text-left transition-colors hover:bg-[#F8F9FB]"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <div
                        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[11.5px] font-bold ${act.badgeClass}`}
                      >
                        {act.initials}
                      </div>
                      <div className="min-w-0">
                        <div className="truncate text-[13px] font-semibold text-[#111827]">
                          {act.title}
                        </div>
                        <div className="truncate text-[11.5px] text-[#6B7280]">
                          {act.subtitle}
                        </div>
                      </div>
                    </div>
                    <span className="shrink-0 text-[11px] font-medium text-[#6B7280] tabular-nums">
                      {act.time}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

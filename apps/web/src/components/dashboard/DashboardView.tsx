import { useEffect, useMemo, useState } from 'react';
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
  Cpu,
  Wrench,
  Sparkles,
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

const YEAR_VOLUME = [
  { month: 'Jan', ai: 420, human: 180 },
  { month: 'Fev', ai: 310, human: 240 },
  { month: 'Mar', ai: 540, human: 160 },
  { month: 'Abr', ai: 480, human: 210 },
  { month: 'Mai', ai: 460, human: 195 },
  { month: 'Jun', ai: 390, human: 260 },
  { month: 'Jul', ai: 680, human: 220 },
  { month: 'Ago', ai: 890, human: 250 },
  { month: 'Set', ai: 590, human: 280 },
  { month: 'Out', ai: 470, human: 210 },
  { month: 'Nov', ai: 820, human: 240 },
  { month: 'Dez', ai: 430, human: 190 },
];

const RECENT_ACTIVITY = [
  {
    id: 'a1',
    title: 'Ethan Ribeiro',
    subtitle: 'Caso aberto pela IA (no_knowledge)',
    time: 'Agora',
    initials: 'ER',
    bg: 'bg-[#FEE2E2] text-[#B91C1C]',
  },
  {
    id: 'a2',
    title: 'Olivia Mendes',
    subtitle: 'Proposta enviada via WhatsApp',
    time: '15 min atrás',
    initials: 'OM',
    bg: 'bg-[#EEF2FF] text-[#4F6BFF]',
  },
  {
    id: 'a3',
    title: 'Rafael Costa',
    subtitle: 'Atendimento assumido por Davis',
    time: '38 min atrás',
    initials: 'RC',
    bg: 'bg-[#DCFCE7] text-[#15803D]',
  },
  {
    id: 'a4',
    title: 'Regra Follow-up #1',
    subtitle: '3 mensagens disparadas (24h)',
    time: '1h atrás',
    initials: 'FU',
    bg: 'bg-[#F3F4F6] text-[#374151]',
  },
];

const STATUS_BADGE: Record<ConversationStatus, { label: string; className: string }> = {
  ai_active: { label: 'IA Ativa', className: 'bg-[#DCFCE7] text-[#15803D]' },
  ai_paused_case: { label: 'Pausado (Caso)', className: 'bg-[#FEE2E2] text-[#B91C1C]' },
  waiting_human: { label: 'Aguardando', className: 'bg-[#F3F4F6] text-[#4B5563]' },
  human_assigned: { label: 'Humano', className: 'bg-[#EEF2FF] text-[#4F6BFF]' },
  closed: { label: 'Encerrada', className: 'bg-[#E5E7EB] text-[#4B5563]' },
};

const CHANNEL_INFO: Record<'whatsapp' | 'instagram' | 'messenger', { label: string; dot: string }> = {
  whatsapp: { label: 'WhatsApp', dot: 'bg-[#22C55E]' },
  instagram: { label: 'Instagram', dot: 'bg-[#4F6BFF]' },
  messenger: { label: 'Messenger', dot: 'bg-[#64748B]' },
};

export function DashboardView({ globalSearch, realtimeTick = 0, onNavigate }: DashboardViewProps) {
  const [statusFilter, setStatusFilter] = useState<'ALL' | ConversationStatus>('ALL');
  const [localSearch, setLocalSearch] = useState('');
  const [hoveredMonth, setHoveredMonth] = useState<string | null>('Abr');
  const [summary, setSummary] = useState<DashboardSummaryResponse>({
    counts: {
      ai_active: 0,
      human_assigned: 0,
      waiting_human: 0,
      ai_paused_case: 0,
      closed: 0,
      total_conversations: 0,
      open_cases: 0,
      total_messages: 0,
      active_inbox: 0,
    },
    recentConversations: [],
  });

  useEffect(() => {
    if (!getAuthToken()) return;
    apiFetch<DashboardSummaryResponse>('/dashboard/summary')
      .then((res) => setSummary(res))
      .catch(() => {});
  }, [realtimeTick]);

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
  const resolutionRate =
    summary.counts.total_conversations > 0
      ? Math.round((summary.counts.ai_active / summary.counts.total_conversations) * 1000) / 10
      : 0;

  const maxVal = 1000;

  return (
    <div className="space-y-5">
      {/* Sub-header da página (estilo PayFlow) */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-[22px] font-bold tracking-tight text-[#111827]">
          Dashboard
        </h1>

        <div className="flex items-center gap-2.5">
          <div className="inline-flex h-9 items-center gap-2 rounded-xl border border-[#E5E7EB] bg-white px-3.5 text-[12.5px] font-medium text-[#374151]">
            <Calendar className="h-3.5 w-3.5 text-[#6B7280]" />
            <span>10 Dez 2026</span>
          </div>

          <button
            type="button"
            onClick={() => onNavigate('agents')}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#4F6BFF] px-4 text-[12.5px] font-semibold text-white shadow-sm transition-colors hover:bg-[#3E58E6]"
          >
            <Plus className="h-4 w-4" />
            <span>Novo Agente</span>
          </button>
        </div>
      </div>

      {/* Grid Principal 2 Colunas (8 + 4) */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        {/* Coluna Esquerda (8 cols) */}
        <div className="space-y-5 xl:col-span-8">
          {/* 3 KPI Cards */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="rounded-2xl border border-[#ECEEF2] bg-white p-4.5">
              <div className="flex items-center justify-between">
                <span className="text-[13px] font-medium text-[#6B7280]">
                  IA Ativa
                </span>
                <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#EEF2FF] text-[#4F6BFF]">
                  <Bot className="h-4 w-4" />
                </span>
              </div>
              <div className="mt-2.5 text-[28px] font-bold tracking-tight text-[#111827] tabular-nums">
                {summary.counts.ai_active}
              </div>
              <div className="mt-2 flex items-center justify-between text-[11.5px]">
                <span className="text-[#9CA3AF]">Conversas ativas</span>
                <span className="inline-flex items-center gap-0.5 font-semibold text-[#16A34A] tabular-nums">
                  <ArrowUpRight className="h-3.5 w-3.5" /> Tempo real
                </span>
              </div>
            </div>

            <div className="rounded-2xl border border-[#ECEEF2] bg-white p-4.5">
              <div className="flex items-center justify-between">
                <span className="text-[13px] font-medium text-[#6B7280]">
                  Atendimento Humano
                </span>
                <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#EFF6FF] text-[#2563EB]">
                  <Users className="h-4 w-4" />
                </span>
              </div>
              <div className="mt-2.5 text-[28px] font-bold tracking-tight text-[#111827] tabular-nums">
                {humanCount}
              </div>
              <div className="mt-2 flex items-center justify-between text-[11.5px]">
                <span className="text-[#9CA3AF]">Em fila / atribuídas</span>
                <span className="inline-flex items-center gap-0.5 font-semibold text-[#4F6BFF] tabular-nums">
                  <ArrowUpRight className="h-3.5 w-3.5" /> Inbox
                </span>
              </div>
            </div>

            <div
              onClick={() => onNavigate('ai-cases')}
              className="cursor-pointer rounded-2xl border border-[#ECEEF2] bg-white p-4.5 transition-colors hover:border-[#4F6BFF]/40"
            >
              <div className="flex items-center justify-between">
                <span className="text-[13px] font-medium text-[#6B7280]">
                  Casos Pausados (IA)
                </span>
                <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#FEF2F2] text-[#DC2626]">
                  <AlertTriangle className="h-4 w-4" />
                </span>
              </div>
              <div className="mt-2.5 text-[28px] font-bold tracking-tight text-[#111827] tabular-nums">
                {summary.counts.open_cases}
              </div>
              <div className="mt-2 flex items-center justify-between text-[11.5px]">
                <span className="text-[#9CA3AF]">Aguardando revisão</span>
                <span className="inline-flex items-center gap-0.5 font-semibold text-[#DC2626] tabular-nums">
                  <ArrowDownRight className="h-3.5 w-3.5" /> Casos
                </span>
              </div>
            </div>
          </div>

          {/* Gráfico 12 Meses (Dual Bar Chart estilo PayFlow) */}
          <div className="rounded-2xl border border-[#ECEEF2] bg-white p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="text-[13px] font-medium text-[#6B7280]">
                  Total de mensagens processadas
                </div>
                <div className="mt-1 flex items-baseline gap-2.5">
                  <span className="text-[28px] font-bold tracking-tight text-[#111827] tabular-nums">
                    {summary.counts.total_messages}
                  </span>
                  <span className="inline-flex items-center gap-0.5 text-[12px] font-semibold text-[#16A34A] tabular-nums">
                    <ArrowUpRight className="h-3.5 w-3.5" /> {summary.counts.total_conversations} conversas
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-4 text-[12px] font-medium text-[#4B5563]">
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full bg-[#4F6BFF]" />
                  IA Autônoma
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full bg-[#E5E7EB]" />
                  Humano
                </span>
                <span className="rounded-lg border border-[#E5E7EB] bg-[#F9FAFB] px-2.5 py-1 text-[11.5px] font-semibold text-[#374151]">
                  Este Ano
                </span>
              </div>
            </div>

            <div className="mt-6 flex items-end gap-3">
              {/* Eixo Y */}
              <div className="flex h-[170px] flex-col justify-between pb-6 text-[11px] font-medium text-[#9CA3AF] tabular-nums">
                <span>1.000</span>
                <span>750</span>
                <span>500</span>
                <span>250</span>
                <span>0</span>
              </div>

              {/* Barras 12 meses */}
              <div className="grid flex-1 grid-cols-12 items-end gap-2">
                {YEAR_VOLUME.map((pt) => {
                  const isHovered = hoveredMonth === pt.month;
                  return (
                    <div
                      key={pt.month}
                      onMouseEnter={() => setHoveredMonth(pt.month)}
                      className="relative flex flex-col items-center gap-2"
                    >
                      {isHovered && (
                        <div className="pointer-events-none absolute -top-11 z-10 whitespace-nowrap rounded-xl border border-[#E5E7EB] bg-white px-2.5 py-1.5 text-[11px] shadow-md">
                          <span className="font-semibold text-[#4F6BFF] tabular-nums">
                            IA: {pt.ai}
                          </span>{' '}
                          <span className="text-[#9CA3AF]">•</span>{' '}
                          <span className="font-semibold text-[#4B5563] tabular-nums">
                            Hum: {pt.human}
                          </span>
                        </div>
                      )}

                      <div className="flex h-[146px] items-end gap-1">
                        <div
                          style={{ height: `${Math.round((pt.ai / maxVal) * 100)}%` }}
                          className="w-2.5 rounded-t-md bg-[#4F6BFF] transition-all duration-200 hover:bg-[#3E58E6] sm:w-3"
                        />
                        <div
                          style={{ height: `${Math.round((pt.human / maxVal) * 100)}%` }}
                          className="w-2.5 rounded-t-md bg-[#E5E7EB] transition-all duration-200 sm:w-3"
                        />
                      </div>

                      <span
                        className={`text-[11px] font-medium ${
                          isHovered ? 'font-bold text-[#4F6BFF]' : 'text-[#9CA3AF]'
                        }`}
                      >
                        {pt.month}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Tabela Atendimentos Recentes */}
          <div className="rounded-2xl border border-[#ECEEF2] bg-white p-5">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-[15px] font-bold text-[#111827]">
                Atendimentos Recentes
              </h2>

              <div className="flex items-center gap-2">
                <div className="relative">
                  <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[#9CA3AF]" />
                  <input
                    type="text"
                    value={localSearch}
                    onChange={(e) => setLocalSearch(e.target.value)}
                    placeholder="Buscar..."
                    className="h-8 w-[160px] rounded-xl border border-[#E5E7EB] bg-[#F8F9FB] pr-3 pl-8 text-[12px] text-[#111827] placeholder-[#9CA3AF] focus:border-[#4F6BFF] focus:bg-white focus:outline-none"
                  />
                </div>

                <div className="relative">
                  <SlidersHorizontal className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[#4B5563]" />
                  <select
                    aria-label="Filtrar status"
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(e.target.value as 'ALL' | ConversationStatus)}
                    className="h-8 cursor-pointer appearance-none rounded-xl border border-[#E5E7EB] bg-white pr-6 pl-8 text-[12px] font-semibold text-[#374151] focus:border-[#4F6BFF] focus:outline-none"
                  >
                    <option value="ALL">Filtrar</option>
                    <option value="ai_active">IA Ativa</option>
                    <option value="ai_paused_case">Pausado (Caso)</option>
                    <option value="human_assigned">Humano</option>
                    <option value="waiting_human">Aguardando</option>
                  </select>
                </div>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full min-w-[600px] border-collapse text-left">
                <thead>
                  <tr className="border-b border-[#F1F3F6] text-[11.5px] font-semibold text-[#9CA3AF]">
                    <th className="py-2.5 pr-3">Contato</th>
                    <th className="px-3 py-2.5">Última Mensagem</th>
                    <th className="px-3 py-2.5">Canal</th>
                    <th className="px-3 py-2.5">Agente / Fila</th>
                    <th className="py-2.5 pl-3 text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F3F4F6] text-[13px]">
                  {filteredRows.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-8 text-center text-[13px] text-[#6B7280]">
                        Nenhuma conversa registrada ainda.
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
                            <div className="text-[11px] text-[#9CA3AF]">
                              {row.contact_phone ?? row.id.slice(0, 8)}
                            </div>
                          </td>
                          <td className="px-3 py-3 text-[12.5px] text-[#4B5563] tabular-nums">
                            {dateStr}
                          </td>
                          <td className="px-3 py-3">
                            <span className="inline-flex items-center gap-1.5 text-[12.5px] font-medium text-[#374151]">
                              <span className={`h-2 w-2 rounded-full ${channelMeta.dot}`} />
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
          {/* Card Azul Gradiente Hero (estilo "My Card" do PayFlow) */}
          <div className="rounded-2xl border border-[#ECEEF2] bg-white p-5">
            <div className="mb-3.5 flex items-center justify-between">
              <h2 className="text-[15px] font-bold text-[#111827]">
                Operação IA
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('providers')}
                className="rounded-lg border border-[#E5E7EB] px-2.5 py-1 text-[11.5px] font-semibold text-[#374151] transition-colors hover:bg-[#F3F4F6]"
              >
                + Provider
              </button>
            </div>

            <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-[#5B7BFF] via-[#4F6BFF] to-[#2F44C8] p-5 text-white shadow-[0_12px_28px_-8px_rgba(79,107,255,0.45)]">
              <div className="pointer-events-none absolute -top-10 -right-10 h-36 w-36 rounded-full bg-white/10 blur-xl" />
              <div className="flex items-center justify-between text-[12px] text-white/80">
                <span>Taxa de Resolução IA</span>
                <Sparkles className="h-4 w-4 text-white/90" />
              </div>
              <div className="mt-2 text-[32px] font-bold tracking-tight tabular-nums">
                {resolutionRate}%
              </div>
              <div className="mt-5 flex items-end justify-between text-[12px]">
                <div>
                  <div className="text-white/70">Provider Principal</div>
                  <div className="mt-0.5 font-semibold">OpenAI • gpt-4o-mini</div>
                </div>
                <div className="text-right">
                  <div className="text-white/70">Fallback</div>
                  <div className="mt-0.5 font-semibold">Ativo</div>
                </div>
              </div>
            </div>

            {/* 4 Quick Actions (estilo Top Up / Transfer / Request) */}
            <div className="mt-4 grid grid-cols-4 gap-2">
              {[
                { label: 'Inbox', icon: Inbox, target: 'inbox' as ModuleId },
                { label: 'Casos', icon: AlertTriangle, target: 'ai-cases' as ModuleId },
                { label: 'Agentes', icon: Bot, target: 'agents' as ModuleId },
                { label: 'Tools', icon: Wrench, target: 'tools' as ModuleId },
              ].map((btn) => {
                const Icon = btn.icon;
                return (
                  <button
                    key={btn.label}
                    type="button"
                    onClick={() => onNavigate(btn.target)}
                    className="flex flex-col items-center justify-center gap-1 rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] py-2.5 text-[11.5px] font-semibold text-[#374151] transition-colors hover:border-[#4F6BFF]/40 hover:bg-[#EEF2FF] hover:text-[#4F6BFF]"
                  >
                    <Icon className="h-3.5 w-3.5" />
                    <span>{btn.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Card Progresso (estilo "Daily Limit" do PayFlow) */}
          <div className="rounded-2xl border border-[#ECEEF2] bg-white p-5">
            <div className="flex items-center justify-between">
              <h2 className="text-[14.5px] font-bold text-[#111827]">
                Limite Diário de Tokens
              </h2>
              <Cpu className="h-4 w-4 text-[#9CA3AF]" />
            </div>

            <div className="mt-3 flex items-center justify-between text-[12px]">
              <span className="text-[#6B7280]">10 Dez 2026</span>
              <span className="font-bold text-[#4F6BFF] tabular-nums">57%</span>
            </div>

            <div className="mt-2 h-2.5 w-full overflow-hidden rounded-full bg-[#EEF2FF]">
              <div className="h-full w-[57%] rounded-full bg-gradient-to-r from-[#5B7BFF] to-[#4F6BFF]" />
            </div>

            <div className="mt-2.5 flex items-center justify-between text-[11.5px] text-[#6B7280] tabular-nums">
              <span>Usado: 570k tokens</span>
              <span>Limite: 1.000k</span>
            </div>
          </div>

          {/* Card Atividade Recente (estilo "Recent Activity" do PayFlow) */}
          <div className="rounded-2xl border border-[#ECEEF2] bg-white p-5">
            <div className="mb-3.5 flex items-center justify-between">
              <h2 className="text-[14.5px] font-bold text-[#111827]">
                Atividade Recente
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('inbox')}
                className="text-[12px] font-semibold text-[#4F6BFF] hover:underline"
              >
                Ver tudo
              </button>
            </div>

            <div className="space-y-3.5">
              {RECENT_ACTIVITY.map((act) => (
                <div key={act.id} className="flex items-center justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-3">
                    <div
                      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[11.5px] font-bold ${act.bg}`}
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
                  <span className="shrink-0 text-[11px] font-medium text-[#9CA3AF]">
                    {act.time}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

import type { ChannelType } from '@omnihub/shared';

export type TableStatus = 'IA Ativa' | 'Pausado (Caso)' | 'Aguardando' | 'Humano';

export interface AttendanceRow {
  id: string;
  contactName: string;
  contactCode: string;
  avatarBg: string;
  initials: string;
  agentOrQueue: string;
  department: string;
  date: string;
  channel: ChannelType;
  channelLabel: 'WhatsApp' | 'Instagram' | 'Messenger';
  windowTime: string;
  duration: string;
  tokensOrSteps: string;
  status: TableStatus;
}

export interface MonthlyChartPoint {
  month: string;
  aiPercent: number;
  humanPercent: number;
  pausedPercent: number;
}

export const MONTHLY_OVERVIEW: MonthlyChartPoint[] = [
  { month: 'Fev', aiPercent: 52, humanPercent: 26, pausedPercent: 14 },
  { month: 'Mar', aiPercent: 58, humanPercent: 22, pausedPercent: 15 },
  { month: 'Abr', aiPercent: 54, humanPercent: 28, pausedPercent: 13 },
  { month: 'Mai', aiPercent: 48, humanPercent: 24, pausedPercent: 18 },
  { month: 'Jun', aiPercent: 56, humanPercent: 25, pausedPercent: 14 },
  { month: 'Jul', aiPercent: 60, humanPercent: 23, pausedPercent: 12 },
];

export const RECENT_CONVERSATIONS: AttendanceRow[] = [
  {
    id: '1',
    contactName: 'Olivia Mendes',
    contactCode: 'CNV-0234',
    avatarBg: '#D8F1DF',
    initials: 'OM',
    agentOrQueue: 'Agente Comercial',
    department: 'Vendas & Orçamentos',
    date: '10 Dez 2026',
    channel: 'whatsapp',
    channelLabel: 'WhatsApp',
    windowTime: '08:55 - 09:05',
    duration: '10m 14s',
    tokensOrSteps: '4 steps',
    status: 'IA Ativa',
  },
  {
    id: '2',
    contactName: 'Ethan Ribeiro',
    contactCode: 'CNV-0178',
    avatarBg: '#E2E8F0',
    initials: 'ER',
    agentOrQueue: 'Agente Suporte N1',
    department: 'Suporte Técnico',
    date: '10 Dez 2026',
    channel: 'instagram',
    channelLabel: 'Instagram',
    windowTime: '09:14 - 09:20',
    duration: '6m 08s',
    tokensOrSteps: '3 steps',
    status: 'Pausado (Caso)',
  },
  {
    id: '3',
    contactName: 'Lina Almeida',
    contactCode: 'CNV-0312',
    avatarBg: '#FCE7F3',
    initials: 'LA',
    agentOrQueue: 'Fila Pós-venda',
    department: 'Relacionamento',
    date: '10 Dez 2026',
    channel: 'whatsapp',
    channelLabel: 'WhatsApp',
    windowTime: '09:22 - --:--',
    duration: '—',
    tokensOrSteps: '—',
    status: 'Aguardando',
  },
  {
    id: '4',
    contactName: 'Rafael Costa',
    contactCode: 'CNV-0115',
    avatarBg: '#DCFCE7',
    initials: 'RC',
    agentOrQueue: 'Davis Levin (Humano)',
    department: 'Financeiro',
    date: '10 Dez 2026',
    channel: 'messenger',
    channelLabel: 'Messenger',
    windowTime: '08:40 - 09:12',
    duration: '32m 00s',
    tokensOrSteps: 'Takeover',
    status: 'Humano',
  },
  {
    id: '5',
    contactName: 'Mia Torres',
    contactCode: 'CNV-0289',
    avatarBg: '#E0F2FE',
    initials: 'MT',
    agentOrQueue: 'Triagem Geral',
    department: 'Atendimento Inicial',
    date: '10 Dez 2026',
    channel: 'whatsapp',
    channelLabel: 'WhatsApp',
    windowTime: '08:59 - 09:10',
    duration: '11m 02s',
    tokensOrSteps: '5 steps',
    status: 'IA Ativa',
  },
  {
    id: '6',
    contactName: 'Sara Kim',
    contactCode: 'CNV-0366',
    avatarBg: '#FEF3C7',
    initials: 'SK',
    agentOrQueue: 'Agente Suporte N1',
    department: 'Suporte Técnico',
    date: '10 Dez 2026',
    channel: 'whatsapp',
    channelLabel: 'WhatsApp',
    windowTime: '09:02 - 09:08',
    duration: '5m 58s',
    tokensOrSteps: '2 steps',
    status: 'Pausado (Caso)',
  },
  {
    id: '7',
    contactName: 'Daniel Nogueira',
    contactCode: 'CNV-0291',
    avatarBg: '#EDE9FE',
    initials: 'DN',
    agentOrQueue: 'Agente Comercial',
    department: 'Vendas & Orçamentos',
    date: '10 Dez 2026',
    channel: 'instagram',
    channelLabel: 'Instagram',
    windowTime: '08:48 - 09:00',
    duration: '12m 15s',
    tokensOrSteps: '6 steps',
    status: 'IA Ativa',
  },
  {
    id: '8',
    contactName: 'Anya Rodrigues',
    contactCode: 'CNV-0275',
    avatarBg: '#FFE4E6',
    initials: 'AR',
    agentOrQueue: 'Agente Pós-venda',
    department: 'Trocas & Garantias',
    date: '10 Dez 2026',
    channel: 'messenger',
    channelLabel: 'Messenger',
    windowTime: '09:10 - 09:15',
    duration: '5m 10s',
    tokensOrSteps: '3 steps',
    status: 'Pausado (Caso)',
  },
  {
    id: '9',
    contactName: 'Kelvin Martins',
    contactCode: 'CNV-0159',
    avatarBg: '#D1FAE5',
    initials: 'KM',
    agentOrQueue: 'Triagem Geral',
    department: 'Atendimento Inicial',
    date: '10 Dez 2026',
    channel: 'whatsapp',
    channelLabel: 'WhatsApp',
    windowTime: '08:45 - 08:50',
    duration: '5m 02s',
    tokensOrSteps: '2 steps',
    status: 'IA Ativa',
  },
  {
    id: '10',
    contactName: 'Farah Nabila',
    contactCode: 'CNV-0320',
    avatarBg: '#F1F5F9',
    initials: 'FN',
    agentOrQueue: 'Agente Comercial',
    department: 'Vendas & Orçamentos',
    date: '10 Dez 2026',
    channel: 'whatsapp',
    channelLabel: 'WhatsApp',
    windowTime: '09:00 - 09:05',
    duration: '5m 40s',
    tokensOrSteps: '4 steps',
    status: 'IA Ativa',
  },
];

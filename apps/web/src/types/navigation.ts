export type ModuleId =
  | 'dashboard'
  | 'inbox'
  | 'ai-cases'
  | 'kanban'
  | 'contacts'
  | 'catalog'
  | 'tasks'
  | 'quick-replies'
  | 'agents'
  | 'routers'
  | 'followups'
  | 'tools'
  | 'knowledge'
  | 'team'
  | 'providers'
  | 'channels';

export interface NavItem {
  id: ModuleId;
  label: string;
  breadcrumb: string;
  description: string;
  badge?: number;
}

export const NAV_ITEMS: NavItem[] = [
  {
    id: 'dashboard',
    label: 'Dashboard',
    breadcrumb: 'Visão Geral',
    description: 'Métricas em tempo real de atendimentos, agentes de IA e escalonamentos.',
  },
  {
    id: 'inbox',
    label: 'Inbox',
    breadcrumb: 'Atendimentos',
    description: 'Atendimento multiatendente omnichannel (WhatsApp, Instagram e Messenger).',
  },
  {
    id: 'ai-cases',
    label: 'Casos da IA',
    breadcrumb: 'Escalonamentos',
    description: 'Fila de conversas pausadas pela IA aguardando orientação ou takeover humano.',
  },
  {
    id: 'kanban',
    label: 'Funis (Kanban)',
    breadcrumb: 'Pipeline CRM',
    description: 'Acompanhamento visual de oportunidades e negócios em colunas.',
  },
  {
    id: 'contacts',
    label: 'Contatos',
    breadcrumb: 'Base de Clientes',
    description: 'Gestão completa de clientes salvos automaticamente ou cadastrados manualmente.',
  },
  {
    id: 'catalog',
    label: 'Catálogo & Ramo',
    breadcrumb: 'Multi-Ecossistema',
    description:
      'Configuração do ramo da empresa e catálogo estruturado (exames, serviços, cardápio ou produtos) para a IA.',
  },
  {
    id: 'tasks',
    label: 'Agenda & Tarefas',
    breadcrumb: 'Compromissos',
    description: 'Retornos, reuniões e pendências comerciais.',
  },
  {
    id: 'quick-replies',
    label: 'Respostas Rápidas',
    breadcrumb: 'Atalhos',
    description: 'Modelos de mensagens com atalho / para agilizar o Inbox.',
  },
  {
    id: 'agents',
    label: 'Agentes de IA',
    breadcrumb: 'Studio de Agentes',
    description: 'Criação de agentes, system prompts, critérios de pausa e vínculo com RAG/Tools.',
  },
  {
    id: 'routers',
    label: 'Roteadores',
    breadcrumb: 'Regras de Entrada',
    description: 'Regras por canal, horário comercial, palavra-chave ou intenção por IA.',
  },
  {
    id: 'followups',
    label: 'Follow-ups',
    breadcrumb: 'Cadências',
    description: 'Acompanhamento automático com janela de 24h e cancelamento inteligente.',
  },
  {
    id: 'tools',
    label: 'Tools & MCP',
    breadcrumb: 'Integrações',
    description: 'Ferramentas nativas, webhooks HTTP customizados e servidores MCP.',
  },
  {
    id: 'knowledge',
    label: 'Base RAG',
    breadcrumb: 'Conhecimento',
    description: 'Coleções vetoriais no pgvector para respostas sem alucinação.',
  },
  {
    id: 'team',
    label: 'Atendentes & Filas',
    breadcrumb: 'Operação',
    description: 'Gestão de usuários (ADMIN / AGENT), setores e filas de atendimento.',
  },
  {
    id: 'providers',
    label: 'Providers de IA',
    breadcrumb: 'Modelos & Chaves',
    description: 'OpenAI, Anthropic, Gemini, Groq, DeepSeek, Mistral e fallback criptografado.',
  },
  {
    id: 'channels',
    label: 'Canais WhatsApp',
    breadcrumb: 'WAHA QR & Oficial',
    description: 'Conecte via WAHA (QR Code) ou WhatsApp Cloud API Oficial (Meta).',
  },
];

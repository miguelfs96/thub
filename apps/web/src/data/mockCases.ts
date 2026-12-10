import type { AiCaseReason, AiCaseStatus, ChannelType } from '@omnihub/shared';

export interface AiCaseItem {
  id: string;
  conversation_id: string;
  contact_name: string;
  contact_phone: string;
  channel: ChannelType;
  agent_name: string;
  queue_name: string;
  reason: AiCaseReason;
  context_summary: string;
  agent_question: string;
  suggested_reply?: string;
  status: AiCaseStatus;
  human_instruction?: string;
  saved_to_knowledge: boolean;
  created_at: string;
}

export const INITIAL_AI_CASES: AiCaseItem[] = [
  {
    id: 'case-1',
    conversation_id: 'conv-1',
    contact_name: 'Ethan Ribeiro',
    contact_phone: '+55 11 98765-4321',
    channel: 'instagram',
    agent_name: 'Agente Suporte N1',
    queue_name: 'Suporte Técnico',
    reason: 'no_knowledge',
    context_summary:
      'Cliente precisa receber um pedido ainda hoje até às 12h no CEP 04538-132 (Itaim Bibi, SP).',
    agent_question:
      'Cliente perguntou se fazemos entrega expressa no CEP 04538-132 em até 2 horas. Não encontrei essa regra na Base RAG. Como devo prosseguir?',
    suggested_reply:
      'Sim! Para a região do Itaim Bibi (CEP 04538-132) temos entrega expressa via motoboy em até 2 horas para pedidos confirmados até as 15h, com taxa fixa de R$ 24,90.',
    status: 'open',
    saved_to_knowledge: false,
    created_at: '09:15',
  },
  {
    id: 'case-2',
    conversation_id: 'conv-6',
    contact_name: 'Sara Kim',
    contact_phone: '+55 11 98111-2233',
    channel: 'whatsapp',
    agent_name: 'Agente Comercial',
    queue_name: 'Comercial',
    reason: 'cannot_complete_task',
    context_summary:
      'Cliente quer fechar pacote anual para 25 usuários solicitando 22% de desconto à vista.',
    agent_question:
      'A política configurada permite até 15% de desconto no anual. O cliente pediu 22% para fechar hoje. Posso conceder esse desconto excepcional?',
    suggested_reply:
      'Conseguimos aprovar uma condição especial de 20% de desconto no pagamento à vista anual para 25 usuários, válido até hoje às 18h.',
    status: 'open',
    saved_to_knowledge: false,
    created_at: '09:04',
  },
  {
    id: 'case-3',
    conversation_id: 'conv-8',
    contact_name: 'Anya Rodrigues',
    contact_phone: 'Messenger #44201',
    channel: 'messenger',
    agent_name: 'Agente Pós-venda',
    queue_name: 'Pós-venda',
    reason: 'tool_error',
    context_summary:
      'Cliente solicitou rastreio atualizado do pedido #90412, mas a API da transportadora retornou timeout após 3 tentativas.',
    agent_question:
      'A tool consultar_rastreio_erp falhou com timeout (504). Preciso do código de rastreio atualizado ou confirmação para orientar o cliente.',
    status: 'open',
    saved_to_knowledge: false,
    created_at: '08:52',
  },
];

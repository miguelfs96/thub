import { ArrowLeft, Layers, CheckCircle2 } from 'lucide-react';
import { NAV_ITEMS, type ModuleId } from '../../types/navigation';

interface ModulePlaceholderProps {
  moduleId: ModuleId;
  onBackToDashboard: () => void;
}

const MODULE_NEXT_STEPS: Partial<Record<Exclude<ModuleId, 'dashboard'>, string[]>> = {
  inbox: [
    'Listagem em tempo real de conversas (WhatsApp, Instagram, Messenger)',
    'Indicador visual de pausa da IA (ai_paused_case) e resumo de contexto',
    'Transferência entre agentes de IA, filas humanas e encerramento',
  ],
  'ai-cases': [
    'Fila dedicada de casos abertos por pause_and_open_case',
    'Exibição da dúvida específica da IA e sugestão de resposta',
    'Ações: Orientar e Retomar IA, Assumir Chat Humano ou Salvar no RAG',
  ],
  agents: [
    'CRUD completo de agentes com system prompt e critérios de pausa',
    'Seleção de provider/modelo, temperatura e limite de steps',
    'Vínculo com coleções RAG (pgvector) e tools dinâmicas',
  ],
  routers: [
    'Regras por canal, horário comercial e palavras-chave',
    'Classificação semântica de intenção por IA na entrada',
    'Direcionamento para agente especializado ou fila humana',
  ],
  followups: [
    'Cadências em múltiplos passos com BullMQ delayed jobs',
    'Respeito à janela de 24h e templates aprovados do WhatsApp',
    'Cancelamento automático quando o cliente responde ou humano assume',
  ],
  tools: [
    'Tools nativas (pause_and_open_case, transfer, close, tags)',
    'Construtor de webhooks HTTP com JSON Schema e botão Testar Tool',
    'Conexão com servidores MCP (@modelcontextprotocol/sdk)',
  ],
  knowledge: [
    'Upload e ingestão de documentos para PostgreSQL + pgvector',
    'Gerenciamento de coleções vinculadas por agente',
    'Aprovação direta de orientações de casos para a base RAG',
  ],
  team: [
    'Gestão de atendentes e administradores (ADMIN / AGENT)',
    'Cadastro de setores/filas e membros por fila',
    'Controle de disponibilidade e capacidade de atendimento',
  ],
  providers: [
    'Cadastro de OpenAI, Anthropic, Gemini, Groq, DeepSeek, Mistral e OpenRouter/Ollama',
    'Criptografia AES-256-GCM das chaves no PostgreSQL',
    'Botão Testar Conexão e configuração de fallback automático',
  ],
  channels: [
    'Conexão via WAHA (QR Code) ou WhatsApp Cloud API Oficial (Meta)',
  ],
};

export function ModulePlaceholder({ moduleId, onBackToDashboard }: ModulePlaceholderProps) {
  if (moduleId === 'dashboard') return null;

  const info = NAV_ITEMS.find((item) => item.id === moduleId);
  const items = MODULE_NEXT_STEPS[moduleId] ?? [];

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-[#E5ECE9] bg-white p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#EEF2FF] text-[#4F6BFF]">
              <Layers className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-[18px] font-bold text-[#111827]">
                Módulo {info?.label}
              </h2>
              <p className="mt-1 max-w-2xl text-[13.5px] text-[#6B7280]">
                {info?.description}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onBackToDashboard}
            className="inline-flex items-center gap-2 rounded-xl border border-[#E5E7EB] bg-[#F8F9FB] px-3.5 py-2 text-[12.5px] font-semibold text-[#111827] transition-colors hover:border-[#4F6BFF]/40 hover:bg-[#EEF2FF] hover:text-[#4F6BFF]"
          >
            <ArrowLeft className="h-4 w-4" />
            Voltar ao Dashboard
          </button>
        </div>

        <div className="mt-6 rounded-2xl bg-[#F8F9FB] p-5">
          <div className="text-[12px] font-bold uppercase tracking-wider text-[#4F6BFF]">
            Escopo planejado para este módulo
          </div>
          <ul className="mt-3 space-y-2.5">
            {items.map((step) => (
              <li key={step} className="flex items-start gap-2.5 text-[13.5px] text-[#374151]">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#4F6BFF]" />
                <span>{step}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}

import { useState } from 'react';
import { Clock, Plus, ShieldCheck } from 'lucide-react';

interface FollowupRuleItem {
  id: string;
  name: string;
  agent_name: string;
  respect_business_hours: boolean;
  steps: Array<{ delay: string; mode: string; preview: string }>;
}

const INITIAL_FOLLOWUPS: FollowupRuleItem[] = [
  {
    id: 'fu-1',
    name: 'Recuperação de Orçamento Comercial',
    agent_name: 'Agente Comercial',
    respect_business_hours: true,
    steps: [
      { delay: '15 min', mode: 'IA Dinâmica', preview: 'Retomar dúvida sobre a proposta enviada.' },
      { delay: '2 horas', mode: 'Texto Fixo', preview: 'Conseguiu avaliar as condições do plano anual?' },
      { delay: '23 horas', mode: 'Template Oficial', preview: 'followup_proposta_24h (janela Meta)' },
    ],
  },
  {
    id: 'fu-2',
    name: 'Confirmação Pós-Atendimento',
    agent_name: 'Triagem Geral',
    respect_business_hours: true,
    steps: [
      { delay: '30 min', mode: 'IA Dinâmica', preview: 'Verificar se a dúvida foi totalmente resolvida.' },
    ],
  },
];

export function FollowupsView() {
  const [rules, setRules] = useState<FollowupRuleItem[]>(INITIAL_FOLLOWUPS);
  const [newName, setNewName] = useState('');

  function handleCreate() {
    if (!newName.trim()) return;
    setRules((prev) => [
      {
        id: `fu-${Date.now()}`,
        name: newName.trim(),
        agent_name: 'Triagem Geral',
        respect_business_hours: true,
        steps: [{ delay: '20 min', mode: 'IA Dinâmica', preview: 'Mensagem contextual automática.' }],
      },
      ...prev,
    ]);
    setNewName('');
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-[22px] font-bold tracking-tight text-[#111827]">
            Regras de Follow-up
          </h1>
          <p className="mt-0.5 text-[13px] text-[#6B7280]">
            Cadências automáticas via BullMQ com cancelamento instantâneo se o cliente responder ou um humano assumir.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <input
            type="text"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="Nome da cadência..."
            className="h-9 rounded-xl border border-[#E5E7EB] bg-white px-3 text-[12.5px]"
          />
          <button
            type="button"
            onClick={handleCreate}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#4F6BFF] px-4 text-[12.5px] font-semibold text-white hover:bg-[#3E58E6]"
          >
            <Plus className="h-4 w-4" /> Nova Cadência
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {rules.map((rule) => (
          <div
            key={rule.id}
            className="rounded-2xl border border-[#ECEEF2] bg-white p-5"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#EEF2FF] text-[#4F6BFF]">
                  <Clock className="h-4 w-4" />
                </span>
                <div>
                  <h3 className="text-[15px] font-bold text-[#111827]">{rule.name}</h3>
                  <span className="text-[12px] text-[#6B7280]">{rule.agent_name}</span>
                </div>
              </div>
              {rule.respect_business_hours && (
                <span className="inline-flex items-center gap-1 rounded-full bg-[#DCFCE7] px-2.5 py-0.5 text-[11px] font-semibold text-[#15803D]">
                  <ShieldCheck className="h-3 w-3" /> Horário Comercial
                </span>
              )}
            </div>

            <div className="mt-4 space-y-2">
              {rule.steps.map((s, idx) => (
                <div
                  key={idx}
                  className="flex items-center justify-between gap-3 rounded-xl bg-[#F8F9FB] px-3.5 py-2.5 text-[12.5px]"
                >
                  <div>
                    <span className="font-bold text-[#4F6BFF]">Passo {idx + 1} ({s.delay})</span>
                    <div className="text-[#4B5563]">{s.preview}</div>
                  </div>
                  <span className="shrink-0 rounded-lg bg-white px-2 py-1 text-[11px] font-semibold text-[#374151] ring-1 ring-[#E5E7EB]">
                    {s.mode}
                  </span>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

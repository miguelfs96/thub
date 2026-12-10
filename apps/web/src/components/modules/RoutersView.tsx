import { useEffect, useState } from 'react';
import { GitBranch, Plus, Trash2 } from 'lucide-react';
import { apiFetch, getAuthToken } from '../../lib/api';

interface RoutingRuleItem {
  id: string;
  name: string;
  priority: number;
  condition_type: 'channel' | 'business_hours' | 'keyword' | 'contact_tag' | 'ai_intent';
  condition_summary: string;
  target_type: 'ai_agent' | 'human_queue';
  target_label: string;
  is_active: boolean;
}

const INITIAL_RULES: RoutingRuleItem[] = [
  {
    id: 'r-1',
    name: 'Palavras-chave Financeiro / Boleto',
    priority: 10,
    condition_type: 'keyword',
    condition_summary: 'boleto, nota fiscal, segunda via, fatura',
    target_type: 'human_queue',
    target_label: 'Fila Financeiro',
    is_active: true,
  },
  {
    id: 'r-2',
    name: 'Leads Instagram Direct -> Comercial',
    priority: 20,
    condition_type: 'channel',
    condition_summary: 'Canal: instagram',
    target_type: 'ai_agent',
    target_label: 'Agente Comercial',
    is_active: true,
  },
  {
    id: 'r-3',
    name: 'Atendimento Fora do Horário',
    priority: 30,
    condition_type: 'business_hours',
    condition_summary: 'Fora de Seg–Sex 08:00–18:00',
    target_type: 'ai_agent',
    target_label: 'Triagem Geral',
    is_active: true,
  },
];

export function RoutersView() {
  const [rules, setRules] = useState<RoutingRuleItem[]>(INITIAL_RULES);
  const [name, setName] = useState('');
  const [conditionType, setConditionType] = useState<RoutingRuleItem['condition_type']>('keyword');
  const [conditionSummary, setConditionSummary] = useState('');
  const [targetLabel, setTargetLabel] = useState('Triagem Geral');

  useEffect(() => {
    if (!getAuthToken()) return;
    apiFetch<{ rules: RoutingRuleItem[] }>('/routing-rules')
      .then((res) => {
        if (res.rules?.length) setRules(res.rules);
      })
      .catch(() => {});
  }, []);

  function handleAdd(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim() || !conditionSummary.trim()) return;
    setRules((prev) => [
      ...prev,
      {
        id: `r-${Date.now()}`,
        name: name.trim(),
        priority: (prev.length + 1) * 10,
        condition_type: conditionType,
        condition_summary: conditionSummary.trim(),
        target_type: 'ai_agent',
        target_label: targetLabel,
        is_active: true,
      },
    ]);
    setName('');
    setConditionSummary('');
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-[22px] font-bold tracking-tight text-[#111827]">
          Roteadores Inteligentes
        </h1>
        <p className="mt-0.5 text-[13px] text-[#6B7280]">
          Regras ordenadas por prioridade para direcionar conversas ao agente de IA ou fila humana certa.
        </p>
      </div>

      <form
        onSubmit={handleAdd}
        className="grid grid-cols-1 gap-3 rounded-2xl border border-[#ECEEF2] bg-white p-4 sm:grid-cols-12"
      >
        <input
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Nome da regra"
          className="h-9 rounded-xl border border-[#E5E7EB] bg-[#F8F9FB] px-3 text-[12.5px] sm:col-span-3"
        />
        <select
          value={conditionType}
          onChange={(e) => setConditionType(e.target.value as RoutingRuleItem['condition_type'])}
          className="h-9 rounded-xl border border-[#E5E7EB] bg-[#F8F9FB] px-3 text-[12.5px] sm:col-span-2"
        >
          <option value="keyword">Palavra-chave</option>
          <option value="channel">Canal</option>
          <option value="business_hours">Horário</option>
          <option value="contact_tag">Tag do Contato</option>
          <option value="ai_intent">Intenção IA</option>
        </select>
        <input
          type="text"
          value={conditionSummary}
          onChange={(e) => setConditionSummary(e.target.value)}
          placeholder="Condição (ex.: orçamento, preço)"
          className="h-9 rounded-xl border border-[#E5E7EB] bg-[#F8F9FB] px-3 text-[12.5px] sm:col-span-3"
        />
        <select
          value={targetLabel}
          onChange={(e) => setTargetLabel(e.target.value)}
          className="h-9 rounded-xl border border-[#E5E7EB] bg-[#F8F9FB] px-3 text-[12.5px] sm:col-span-2"
        >
          <option value="Triagem Geral">Triagem Geral</option>
          <option value="Agente Comercial">Agente Comercial</option>
          <option value="Agente Suporte N1">Agente Suporte N1</option>
          <option value="Fila Financeiro">Fila Financeiro</option>
        </select>
        <button
          type="submit"
          className="inline-flex h-9 items-center justify-center gap-1 rounded-xl bg-[#4F6BFF] px-3 text-[12.5px] font-semibold text-white hover:bg-[#3E58E6] sm:col-span-2"
        >
          <Plus className="h-4 w-4" /> Adicionar
        </button>
      </form>

      <div className="space-y-2.5">
        {rules.map((r) => (
          <div
            key={r.id}
            className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#ECEEF2] bg-white p-4"
          >
            <div className="flex items-center gap-3">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#EEF2FF] text-[12px] font-bold text-[#4F6BFF] tabular-nums">
                #{r.priority}
              </span>
              <div>
                <div className="flex items-center gap-2 text-[14px] font-bold text-[#111827]">
                  <GitBranch className="h-3.5 w-3.5 text-[#4F6BFF]" />
                  {r.name}
                </div>
                <div className="mt-0.5 text-[12px] text-[#6B7280]">
                  Condição: <strong>{r.condition_summary}</strong> → Destino:{' '}
                  <strong className="text-[#4F6BFF]">{r.target_label}</strong>
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setRules((prev) => prev.filter((item) => item.id !== r.id))}
              className="rounded-lg p-2 text-[#9CA3AF] hover:bg-[#FEE2E2] hover:text-[#DC2626]"
              title="Remover regra"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}

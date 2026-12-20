import { useEffect, useState } from 'react';
import { Clock, Plus, ShieldCheck, Trash2, Save, AlertCircle, Loader2 } from 'lucide-react';
import { apiFetch } from '../../lib/api';

type Mode = 'ai_generated' | 'fixed_text' | 'whatsapp_template';
interface Step { delay_minutes: number; mode: Mode; content?: string; template_name?: string; }
interface Rule { id: string; name: string; agent_id: string | null; steps_json: Step[]; respect_business_hours: boolean; is_active: boolean; }
const EMPTY_STEP: Step = { delay_minutes: 20, mode: 'ai_generated' };
const MODE_LABEL: Record<Mode, string> = { ai_generated: 'Mensagem da IA', fixed_text: 'Texto fixo', whatsapp_template: 'Template WhatsApp' };

export function FollowupsView() {
  const [rules, setRules] = useState<Rule[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [name, setName] = useState('');
  const [steps, setSteps] = useState<Step[]>([{ ...EMPTY_STEP }]);
  const [respectHours, setRespectHours] = useState(true);
  const [editing, setEditing] = useState<string | null>(null);

  async function load() {
    setLoading(true); setError('');
    try {
      const response = await apiFetch<{ rules: Rule[] }>('/followup-rules');
      setRules(response.rules ?? []);
    } catch (err) { setError(err instanceof Error ? err.message : 'Não foi possível carregar as cadências.'); }
    finally { setLoading(false); }
  }
  useEffect(() => { void load(); }, []);

  function resetForm() { setName(''); setSteps([{ ...EMPTY_STEP }]); setRespectHours(true); setEditing(null); }
  function editRule(rule: Rule) { setEditing(rule.id); setName(rule.name); setSteps(rule.steps_json.map((s) => ({ ...s }))); setRespectHours(rule.respect_business_hours); }

  function updateStep(index: number, patch: Partial<Step>) {
    setSteps((current) => current.map((step, i) => i === index ? { ...step, ...patch } : step));
  }

  async function saveRule(event: React.FormEvent) {
    event.preventDefault();
    setSaving(true); setError('');
    try {
      const body = { name: name.trim(), agent_id: null, queue_id: null, steps_json: steps, respect_business_hours: respectHours, is_active: true };
      if (editing) await apiFetch(`/followup-rules/${editing}`, { method: 'PATCH', body: JSON.stringify(body) });
      else await apiFetch('/followup-rules', { method: 'POST', body: JSON.stringify(body) });
      resetForm(); await load();
    } catch (err) { setError(err instanceof Error ? err.message : 'Não foi possível salvar a regra.'); }
    finally { setSaving(false); }
  }

  async function deleteRule(id: string) {
    setError('');
    try { await apiFetch(`/followup-rules/${id}`, { method: 'DELETE' }); setRules((current) => current.filter((r) => r.id !== id)); if (editing === id) resetForm(); }
    catch (err) { setError(err instanceof Error ? err.message : 'Não foi possível remover a regra.'); }
  }

  return <div className="space-y-5">
    <header>
      <h1 className="text-[22px] font-bold tracking-tight text-[#111827]">Regras de Follow-up</h1>
      <p className="mt-1 max-w-3xl text-[13px] text-[#6B7280]">Configure cadências persistidas por empresa. Eventos clínicos de agenda/prontuário ainda exigem um conector validado antes de disparar mensagens.</p>
    </header>

    {error && <div role="alert" className="flex items-start gap-2 rounded-xl border border-[#FECACA] bg-[#FEF2F2] p-3 text-[13px] text-[#B91C1C]"><AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />{error}</div>}

    <form onSubmit={(event) => void saveRule(event)} className="space-y-4 rounded-2xl border border-[#DCE5E2] bg-white p-5">
      <div className="flex flex-wrap items-end gap-3">
        <label className="min-w-[220px] flex-1 text-[12px] font-semibold text-[#34423D]">Nome da cadência
          <input id="followup-name" required minLength={2} value={name} onChange={(e) => setName(e.target.value)} className="mt-1 block h-10 w-full rounded-lg border border-[#CDD8D3] px-3 text-[13px]" placeholder="Ex.: Retorno após procedimento" />
        </label>
        <label className="flex items-center gap-2 pb-2 text-[12px] text-[#34423D]"><input id="followup-hours" type="checkbox" checked={respectHours} onChange={(e) => setRespectHours(e.target.checked)} />Enviar em horário comercial</label>
        {editing && <button type="button" onClick={resetForm} className="h-10 rounded-lg border border-[#CDD8D3] px-3 text-[12px]">Cancelar edição</button>}
        <button disabled={saving} className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#126B55] px-4 text-[13px] font-semibold text-white disabled:opacity-60">{saving ? <Loader2 className="h-4 w-4 animate-spin" /> : editing ? <Save className="h-4 w-4" /> : <Plus className="h-4 w-4" />}{editing ? 'Salvar alterações' : 'Criar cadência'}</button>
      </div>
      <div className="space-y-3">
        {steps.map((step, index) => <div key={index} className="grid grid-cols-1 gap-3 rounded-xl bg-[#F4F7F5] p-3 sm:grid-cols-[110px_190px_1fr_auto] sm:items-end">
          <label className="text-[11px] font-semibold text-[#52615B]">Aguardar (min)
            <input id={`step-delay-${index}`} type="number" min={1} required value={step.delay_minutes} onChange={(e) => updateStep(index, { delay_minutes: Number(e.target.value) })} className="mt-1 h-9 w-full rounded-md border border-[#CDD8D3] bg-white px-2 text-[13px]" />
          </label>
          <label className="text-[11px] font-semibold text-[#52615B]">Tipo de mensagem
            <select id={`step-mode-${index}`} value={step.mode} onChange={(e) => updateStep(index, { mode: e.target.value as Mode, content: '', template_name: '' })} className="mt-1 h-9 w-full rounded-md border border-[#CDD8D3] bg-white px-2 text-[12px]">
              {Object.entries(MODE_LABEL).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </label>
          {step.mode === 'fixed_text' ? <label className="text-[11px] font-semibold text-[#52615B]">Texto
            <input id={`step-content-${index}`} required value={step.content ?? ''} onChange={(e) => updateStep(index, { content: e.target.value })} className="mt-1 h-9 w-full rounded-md border border-[#CDD8D3] bg-white px-2 text-[12px]" placeholder="Mensagem aprovada" />
          </label> : step.mode === 'whatsapp_template' ? <label className="text-[11px] font-semibold text-[#52615B]">Nome do template aprovado
            <input id={`step-template-${index}`} required value={step.template_name ?? ''} onChange={(e) => updateStep(index, { template_name: e.target.value })} className="mt-1 h-9 w-full rounded-md border border-[#CDD8D3] bg-white px-2 text-[12px]" placeholder="followup_retorno" />
          </label> : <div className="pb-2 text-[12px] text-[#53635D]">A IA deve usar contexto autorizado, sem diagnóstico ou aconselhamento clínico.</div>}
          <button type="button" disabled={steps.length === 1} onClick={() => setSteps((current) => current.filter((_, i) => i !== index))} aria-label="Remover etapa" className="h-9 rounded-md px-2 text-[#9A3F3F] disabled:opacity-40"><Trash2 className="h-4 w-4" /></button>
        </div>)}
        <button type="button" onClick={() => setSteps((current) => [...current, { ...EMPTY_STEP }])} className="inline-flex items-center gap-2 text-[12px] font-semibold text-[#126B55]"><Plus className="h-4 w-4" />Adicionar etapa</button>
      </div>
    </form>

    {loading ? <div className="flex items-center gap-2 rounded-xl border border-[#E1E8E4] bg-white p-5 text-[13px] text-[#52615B]"><Loader2 className="h-4 w-4 animate-spin" />Carregando cadências…</div> : rules.length === 0 ? <div className="rounded-xl border border-dashed border-[#B8C8C0] bg-white p-8 text-center"><Clock className="mx-auto h-6 w-6 text-[#6A8076]" /><h2 className="mt-2 text-[14px] font-semibold text-[#26352E]">Nenhuma cadência cadastrada</h2><p className="mt-1 text-[12px] text-[#64746C]">Crie uma regra acima. Nenhuma mensagem será disparada sem um evento associado e integração configurada.</p></div> : <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">{rules.map((rule) => <article key={rule.id} className="rounded-xl border border-[#DCE5E2] bg-white p-4">
      <div className="flex items-start justify-between gap-3"><div><h2 className="text-[14px] font-bold text-[#1F3028]">{rule.name}</h2><div className="mt-1 flex items-center gap-1 text-[11px] text-[#64746C]">{rule.respect_business_hours && <><ShieldCheck className="h-3.5 w-3.5 text-[#126B55]" />Horário comercial · </>}{rule.is_active ? 'Ativa' : 'Pausada'}</div></div><div className="flex gap-1"><button type="button" onClick={() => editRule(rule)} className="rounded-md border border-[#DCE5E2] px-2.5 py-1.5 text-[11px] font-semibold">Editar</button><button type="button" onClick={() => void deleteRule(rule.id)} className="rounded-md px-2 py-1.5 text-[#9A3F3F]" aria-label={`Remover ${rule.name}`}><Trash2 className="h-4 w-4" /></button></div></div>
      <ol className="mt-3 space-y-2">{rule.steps_json.map((step, index) => <li key={index} className="rounded-lg bg-[#F4F7F5] p-2.5"><div className="text-[11px] font-semibold text-[#126B55]">Etapa {index + 1} · +{step.delay_minutes} min · {MODE_LABEL[step.mode]}</div><div className="mt-1 text-[12px] text-[#43534B]">{step.content || step.template_name || (step.mode === 'ai_generated' ? 'Texto contextual pela IA' : '—')}</div></li>)}</ol>
    </article>)}</div>}
  </div>;
}

import { useEffect, useMemo, useState } from 'react';
import {
  Kanban,
  Plus,
  Trash2,
  MessageSquare,
  Flame,
  Loader2,
  DollarSign,
  Pencil,
  Check,
  X,
  Bot,
} from 'lucide-react';
import { apiFetch, getAuthToken } from '../../lib/api';

interface StageItem {
  id: string;
  name: string;
  position: number;
  color: string;
  ai_criteria?: string | null;
  is_won: boolean;
  is_lost: boolean;
}

interface DealItem {
  id: string;
  stage_id: string;
  contact_id: string | null;
  conversation_id: string | null;
  title: string;
  value_cents: number;
  notes: string | null;
  contact_name: string | null;
  contact_phone: string | null;
  contact_channel: string | null;
  last_customer_message_at: string | null;
  assigned_user_name: string | null;
  updated_at: string;
}

interface KanbanViewProps {
  onOpenConversation: (conversationId: string) => void;
}

const STAGE_COLORS = ['#126B55', '#0EA5E9', '#16A34A', '#F59E0B', '#8B5CF6', '#DC2626'];

function formatBRL(cents: number): string {
  return (cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

function isColdLead(lastMsgAt: string | null): boolean {
  if (!lastMsgAt) return false;
  const diffHours = (Date.now() - new Date(lastMsgAt).getTime()) / (1000 * 60 * 60);
  return diffHours >= 24;
}

export function KanbanView({ onOpenConversation }: KanbanViewProps) {
  const [stages, setStages] = useState<StageItem[]>([]);
  const [deals, setDeals] = useState<DealItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [dragDealId, setDragDealId] = useState<string | null>(null);

  const [newDealTitle, setNewDealTitle] = useState('');
  const [newDealValue, setNewDealValue] = useState('');
  const [newDealStageId, setNewDealStageId] = useState('');

  const [newStageName, setNewStageName] = useState('');
  const [newStageColor, setNewStageColor] = useState('#126B55');
  const [newStageCriteria, setNewStageCriteria] = useState('');
  const [showStageForm, setShowStageForm] = useState(false);

  const [editingStageId, setEditingStageId] = useState<string | null>(null);
  const [editStageName, setEditStageName] = useState('');
  const [editStageColor, setEditStageColor] = useState('#126B55');
  const [editStageCriteria, setEditStageCriteria] = useState('');

  async function loadKanban() {
    if (!getAuthToken()) {
      setLoading(false);
      return;
    }
    try {
      const [stRes, dealRes] = await Promise.all([
        apiFetch<{ stages: StageItem[] }>('/crm/stages'),
        apiFetch<{ deals: DealItem[] }>('/crm/deals'),
      ]);
      const stList = stRes.stages ?? [];
      setStages(stList);
      setDeals(dealRes.deals ?? []);
      if (stList.length > 0 && !newDealStageId) {
        setNewDealStageId(stList[0].id);
      }
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadKanban();
  }, []);

  const totalPipelineCents = useMemo(
    () => deals.reduce((acc, d) => acc + (d.value_cents ?? 0), 0),
    [deals]
  );

  async function handleCreateDeal(e: React.FormEvent) {
    e.preventDefault();
    if (!newDealTitle.trim() || !newDealStageId) return;
    const cents = Math.round(Number(newDealValue.replace(',', '.') || 0) * 100);

    const res = await apiFetch<{ deal: DealItem }>('/crm/deals', {
      method: 'POST',
      body: JSON.stringify({
        stage_id: newDealStageId,
        title: newDealTitle.trim(),
        value_cents: Number.isFinite(cents) && cents >= 0 ? cents : 0,
      }),
    });
    setDeals((prev) => [res.deal, ...prev]);
    setNewDealTitle('');
    setNewDealValue('');
  }

  async function handleMoveDeal(dealId: string, targetStageId: string) {
    const target = deals.find((d) => d.id === dealId);
    if (!target || target.stage_id === targetStageId) return;

    setDeals((prev) =>
      prev.map((d) => (d.id === dealId ? { ...d, stage_id: targetStageId } : d))
    );

    await apiFetch(`/crm/deals/${dealId}`, {
      method: 'PATCH',
      body: JSON.stringify({ stage_id: targetStageId }),
    }).catch(() => {});
  }

  async function handleDeleteDeal(dealId: string) {
    await apiFetch(`/crm/deals/${dealId}`, { method: 'DELETE' });
    setDeals((prev) => prev.filter((d) => d.id !== dealId));
  }

  async function handleCreateStage(e: React.FormEvent) {
    e.preventDefault();
    if (!newStageName.trim()) return;
    const res = await apiFetch<{ stage: StageItem }>('/crm/stages', {
      method: 'POST',
      body: JSON.stringify({
        name: newStageName.trim(),
        color: newStageColor,
        ai_criteria: newStageCriteria.trim() || null,
      }),
    });
    setStages((prev) => [...prev, res.stage]);
    setNewStageName('');
    setNewStageCriteria('');
    setShowStageForm(false);
  }

  async function handleSaveStageEdit(stageId: string) {
    if (!editStageName.trim()) return;
    const res = await apiFetch<{ stage: StageItem }>(`/crm/stages/${stageId}`, {
      method: 'PATCH',
      body: JSON.stringify({
        name: editStageName.trim(),
        color: editStageColor,
        ai_criteria: editStageCriteria.trim() || null,
      }),
    });
    setStages((prev) => prev.map((s) => (s.id === stageId ? res.stage : s)));
    setEditingStageId(null);
  }

  async function handleDeleteStage(stageId: string) {
    await apiFetch(`/crm/stages/${stageId}`, { method: 'DELETE' });
    setStages((prev) => prev.filter((s) => s.id !== stageId));
    setDeals((prev) => prev.filter((d) => d.stage_id !== stageId));
  }

  return (
    <div className="flex h-full min-h-0 flex-col space-y-4">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-[22px] font-bold tracking-tight text-[#111827]">
            Funis &amp; Kanban CRM
          </h1>
          <p className="mt-0.5 text-[13px] text-[#6B7280]">
            Arraste e solte os cards entre as etapas • Total no funil:{' '}
            <strong className="text-[#126B55] tabular-nums">{formatBRL(totalPipelineCents)}</strong>
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowStageForm((v) => !v)}
          className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[#E5E7EB] bg-white px-3.5 text-[12.5px] font-semibold text-[#374151] hover:border-[#126B55]/40 hover:bg-[#E9F3F0] hover:text-[#126B55]"
        >
          <Plus className="h-4 w-4" /> Nova Etapa
        </button>
      </div>

      {/* Formulário Nova Etapa */}
      {showStageForm && (
        <form
          onSubmit={(e) => void handleCreateStage(e)}
          className="space-y-2.5 rounded-2xl border border-[#B8D6CB] bg-[#E9F3F0]/60 p-3.5"
        >
          <div className="flex flex-wrap items-center gap-2.5">
            <input
              type="text"
              value={newStageName}
              onChange={(e) => setNewStageName(e.target.value)}
              placeholder="Nome da nova etapa (ex.: Aguardando Pagamento)"
              className="h-9 flex-1 min-w-[220px] rounded-xl border border-[#E5E7EB] bg-white px-3 text-[12.5px]"
            />
            <div className="flex items-center gap-1.5">
              {STAGE_COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setNewStageColor(c)}
                  style={{ backgroundColor: c }}
                  className={`h-6 w-6 rounded-full transition-transform ${
                    newStageColor === c ? 'scale-110 ring-2 ring-[#111827] ring-offset-1' : ''
                  }`}
                />
              ))}
            </div>
            <button
              type="submit"
              className="h-9 rounded-xl bg-[#126B55] px-4 text-[12.5px] font-semibold text-white hover:bg-[#0E5644]"
            >
              Criar Etapa
            </button>
          </div>
          <input
            type="text"
            value={newStageCriteria}
            onChange={(e) => setNewStageCriteria(e.target.value)}
            placeholder="Critério para a IA mover para esta etapa (ex.: Cliente pediu orçamento ou link de pagamento)"
            className="h-9 w-full rounded-xl border border-[#E5E7EB] bg-white px-3 text-[12.5px]"
          />
        </form>
      )}

      {/* Formulário Novo Card */}
      <form
        onSubmit={(e) => void handleCreateDeal(e)}
        className="grid grid-cols-1 gap-2.5 rounded-2xl border border-[#DCE5E2] bg-white p-3.5 sm:grid-cols-12"
      >
        <input
          type="text"
          value={newDealTitle}
          onChange={(e) => setNewDealTitle(e.target.value)}
          placeholder="Título do negócio / lead (ex.: Plano Anual Burger da Praça)"
          className="h-9 rounded-xl border border-[#E5E7EB] bg-[#F6F8F7] px-3 text-[12.5px] sm:col-span-5"
        />
        <div className="relative sm:col-span-2">
          <DollarSign className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[#9CA3AF]" />
          <input
            type="text"
            value={newDealValue}
            onChange={(e) => setNewDealValue(e.target.value)}
            placeholder="Valor (R$)"
            className="h-9 w-full rounded-xl border border-[#E5E7EB] bg-[#F6F8F7] pr-3 pl-7 text-[12.5px]"
          />
        </div>
        <select
          value={newDealStageId}
          onChange={(e) => setNewDealStageId(e.target.value)}
          className="h-9 rounded-xl border border-[#E5E7EB] bg-[#F6F8F7] px-3 text-[12.5px] sm:col-span-3"
        >
          {stages.map((st) => (
            <option key={st.id} value={st.id}>
              {st.name}
            </option>
          ))}
        </select>
        <button
          type="submit"
          className="inline-flex h-9 items-center justify-center gap-1.5 rounded-xl bg-[#126B55] px-4 text-[12.5px] font-semibold text-white hover:bg-[#0E5644] sm:col-span-2"
        >
          <Plus className="h-4 w-4" /> Novo Card
        </button>
      </form>

      {/* Board Kanban */}
      {loading ? (
        <div className="flex flex-1 items-center justify-center rounded-2xl border border-[#DCE5E2] bg-white p-10 text-[13px] text-[#6B7280]">
          <Loader2 className="mr-2 h-4 w-4 animate-spin text-[#126B55]" /> Carregando Kanban...
        </div>
      ) : (
        <div className="flex min-h-0 flex-1 gap-4 overflow-x-auto pb-2">
          {stages.map((stage) => {
            const stageDeals = deals.filter((d) => d.stage_id === stage.id);
            const stageSum = stageDeals.reduce((acc, d) => acc + (d.value_cents ?? 0), 0);
            const isEditing = editingStageId === stage.id;

            return (
              <div
                key={stage.id}
                onDragOver={(e) => e.preventDefault()}
                onDrop={() => {
                  if (dragDealId) {
                    void handleMoveDeal(dragDealId, stage.id);
                    setDragDealId(null);
                  }
                }}
                className="flex h-full min-h-[420px] w-[290px] shrink-0 flex-col rounded-2xl border border-[#DCE5E2] bg-[#EFF3F1] p-3"
              >
                {/* Cabeçalho da Coluna com Editar / Remover Etapa */}
                {isEditing ? (
                  <div className="mb-3 space-y-2 rounded-xl bg-white p-2.5 shadow-xs">
                    <input
                      type="text"
                      value={editStageName}
                      onChange={(e) => setEditStageName(e.target.value)}
                      placeholder="Nome da etapa"
                      className="h-8 w-full rounded-lg border border-[#E5E7EB] px-2.5 text-[12.5px] font-semibold"
                    />
                    <textarea
                      rows={2}
                      value={editStageCriteria}
                      onChange={(e) => setEditStageCriteria(e.target.value)}
                      placeholder="Critério para a IA estar nesta etapa..."
                      className="w-full rounded-lg border border-[#E5E7EB] p-2 text-[11.5px] text-[#374151]"
                    />
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-1">
                        {STAGE_COLORS.map((c) => (
                          <button
                            key={c}
                            type="button"
                            onClick={() => setEditStageColor(c)}
                            style={{ backgroundColor: c }}
                            className={`h-4 w-4 rounded-full ${
                              editStageColor === c ? 'ring-2 ring-[#111827] ring-offset-1' : ''
                            }`}
                          />
                        ))}
                      </div>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => void handleSaveStageEdit(stage.id)}
                          className="rounded-lg bg-[#126B55] p-1 text-white"
                          title="Salvar"
                        >
                          <Check className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingStageId(null)}
                          className="rounded-lg bg-[#F3F4F6] p-1 text-[#4B5563]"
                          title="Cancelar"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="group mb-3 flex items-center justify-between gap-1 px-1">
                    <div className="flex min-w-0 items-center gap-2">
                      <span
                        style={{ backgroundColor: stage.color }}
                        className="h-2.5 w-2.5 shrink-0 rounded-full"
                      />
                      <span className="truncate text-[13.5px] font-bold text-[#111827]">
                        {stage.name}
                      </span>
                      {stage.ai_criteria && (
                        <span title={`Critério IA: ${stage.ai_criteria}`} className="text-[#126B55]">
                          <Bot className="h-3.5 w-3.5" />
                        </span>
                      )}
                      <span className="rounded-full bg-white px-2 py-0.5 text-[11px] font-bold text-[#4B5563] tabular-nums">
                        {stageDeals.length}
                      </span>
                    </div>

                    <div className="flex items-center gap-1">
                      <span className="text-[11px] font-semibold text-[#6B7280] tabular-nums group-hover:hidden">
                        {formatBRL(stageSum)}
                      </span>
                      <div className="hidden items-center gap-0.5 group-hover:flex">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingStageId(stage.id);
                            setEditStageName(stage.name);
                            setEditStageColor(stage.color);
                            setEditStageCriteria(stage.ai_criteria ?? '');
                          }}
                          title="Editar / Renomear etapa"
                          className="rounded p-1 text-[#6B7280] hover:bg-white hover:text-[#126B55]"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDeleteStage(stage.id)}
                          title="Remover etapa"
                          className="rounded p-1 text-[#6B7280] hover:bg-[#FEE2E2] hover:text-[#DC2626]"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                {/* Cards (apenas Drag & Drop + botão para conversa) */}
                <div className="min-h-0 flex-1 space-y-2.5 overflow-y-auto pr-0.5">
                  {stageDeals.length === 0 ? (
                    <div className="flex h-24 items-center justify-center rounded-xl border border-dashed border-[#D1D5DB] text-[12px] text-[#9CA3AF]">
                      Arraste um card aqui
                    </div>
                  ) : (
                    stageDeals.map((deal) => {
                      const cold = isColdLead(deal.last_customer_message_at);
                      return (
                        <div
                          key={deal.id}
                          draggable
                          onDragStart={() => setDragDealId(deal.id)}
                          className="cursor-grab rounded-xl border border-[#DCE5E2] bg-white p-3.5 shadow-2xs transition-all hover:border-[#126B55]/40 hover:shadow-xs active:cursor-grabbing"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="text-[13.5px] font-bold text-[#111827]">
                              {deal.title}
                            </div>
                            <button
                              type="button"
                              onClick={() => void handleDeleteDeal(deal.id)}
                              className="text-[#9CA3AF] hover:text-[#DC2626]"
                              title="Excluir card"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>

                          {deal.contact_name && (
                            <div className="mt-1 text-[12px] text-[#6B7280]">
                              {deal.contact_name}{' '}
                              {deal.contact_phone ? `• ${deal.contact_phone}` : ''}
                            </div>
                          )}

                          <div className="mt-3 flex items-center justify-between">
                            <span className="rounded-lg bg-[#E9F3F0] px-2 py-0.5 text-[11.5px] font-bold text-[#126B55] tabular-nums">
                              {formatBRL(deal.value_cents)}
                            </span>

                            <div className="flex items-center gap-1.5">
                              {cold && (
                                <span
                                  title="Radar: Lead sem resposta há +24h"
                                  className="inline-flex items-center gap-0.5 rounded-full bg-[#FEF3C7] px-2 py-0.5 text-[10px] font-bold text-[#B45309]"
                                >
                                  <Flame className="h-3 w-3" /> Esfriou
                                </span>
                              )}

                              {deal.conversation_id && (
                                <button
                                  type="button"
                                  onClick={() => onOpenConversation(deal.conversation_id!)}
                                  title="Abrir conversa deste contato"
                                  className="inline-flex items-center gap-1 rounded-lg border border-[#E5E7EB] bg-[#F6F8F7] px-2 py-1 text-[11px] font-semibold text-[#126B55] hover:bg-[#E9F3F0]"
                                >
                                  <MessageSquare className="h-3.5 w-3.5" />
                                  <span>Chat</span>
                                </button>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {!loading && stages.length === 0 && (
        <div className="flex items-center justify-center gap-2 rounded-2xl border border-[#DCE5E2] bg-white p-8 text-[13px] text-[#6B7280]">
          <Kanban className="h-4 w-4 text-[#126B55]" />
          Nenhuma etapa cadastrada.
        </div>
      )}
    </div>
  );
}

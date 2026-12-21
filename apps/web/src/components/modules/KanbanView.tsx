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
  Phone,
  Mail,
  Building2,
  UserRound,
  AlertCircle,
  FileText,
  Clock,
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
  contact_email: string | null;
  contact_company: string | null;
  contact_notes: string | null;
  contact_avatar_url: string | null;
  contact_channel: string | null;
  contact_tags: string[] | null;
  conversation_status: string | null;
  last_customer_message_at: string | null;
  last_message_at: string | null;
  last_message_preview: string | null;
  assigned_user_name: string | null;
  updated_at: string;
}

interface ContactOption {
  id: string;
  name: string | null;
  phone: string | null;
  company: string | null;
  email: string | null;
  channel: string;
}

interface KanbanViewProps {
  realtimeTick?: number;
  onOpenConversation: (conversationId: string) => void;
}

const STAGE_COLORS = ['#126B55', '#0EA5E9', '#16A34A', '#F59E0B', '#8B5CF6', '#DC2626'];

function formatBRL(cents: number): string {
  return (cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

function formatPhone(phone: string | null): string {
  if (!phone) return '';
  const digits = phone.replace(/\D/g, '');
  if (digits.length === 13 && digits.startsWith('55')) {
    return `+55 (${digits.slice(2, 4)}) ${digits.slice(4, 9)}-${digits.slice(9)}`;
  }
  if (digits.length === 12 && digits.startsWith('55')) {
    return `+55 (${digits.slice(2, 4)}) ${digits.slice(4, 8)}-${digits.slice(8)}`;
  }
  if (digits.length === 11) {
    return `(${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7)}`;
  }
  if (digits.length === 10) {
    return `(${digits.slice(0, 2)}) ${digits.slice(2, 6)}-${digits.slice(6)}`;
  }
  return phone;
}

function formatRelativeTime(iso: string | null): string {
  if (!iso) return '';
  const diffMs = Date.now() - new Date(iso).getTime();
  if (Number.isNaN(diffMs) || diffMs < 0) return 'agora';
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return 'agora';
  if (mins < 60) return `há ${mins}m`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `há ${hours}h`;
  const days = Math.floor(hours / 24);
  return `há ${days}d`;
}

function getInitials(label: string | null): string {
  if (!label) return 'CL';
  const parts = label.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'CL';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function isColdLead(lastMsgAt: string | null): boolean {
  if (!lastMsgAt) return false;
  const diffHours = (Date.now() - new Date(lastMsgAt).getTime()) / (1000 * 60 * 60);
  return diffHours >= 24;
}

function channelLabel(channel: string | null): string {
  if (channel === 'instagram') return 'Instagram';
  if (channel === 'messenger') return 'Messenger';
  return 'WhatsApp';
}

export function KanbanView({ realtimeTick = 0, onOpenConversation }: KanbanViewProps) {
  const [stages, setStages] = useState<StageItem[]>([]);
  const [deals, setDeals] = useState<DealItem[]>([]);
  const [contacts, setContacts] = useState<ContactOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [dragDealId, setDragDealId] = useState<string | null>(null);
  const [brokenAvatars, setBrokenAvatars] = useState<Record<string, boolean>>({});
  const [openingChatDealId, setOpeningChatDealId] = useState<string | null>(null);

  // Novo Card
  const [showDealForm, setShowDealForm] = useState(false);
  const [newDealTitle, setNewDealTitle] = useState('');
  const [newDealValue, setNewDealValue] = useState('');
  const [newDealStageId, setNewDealStageId] = useState('');
  const [newDealContactId, setNewDealContactId] = useState('');
  const [newDealNotes, setNewDealNotes] = useState('');
  const [savingDeal, setSavingDeal] = useState(false);

  // Editar Card
  const [editingDeal, setEditingDeal] = useState<DealItem | null>(null);
  const [editDealTitle, setEditDealTitle] = useState('');
  const [editDealValue, setEditDealValue] = useState('');
  const [editDealContactId, setEditDealContactId] = useState('');
  const [editDealNotes, setEditDealNotes] = useState('');
  const [updatingDeal, setUpdatingDeal] = useState(false);

  // Nova Etapa
  const [newStageName, setNewStageName] = useState('');
  const [newStageColor, setNewStageColor] = useState('#126B55');
  const [newStageCriteria, setNewStageCriteria] = useState('');
  const [showStageForm, setShowStageForm] = useState(false);
  const [savingStage, setSavingStage] = useState(false);

  // Editar Etapa
  const [editingStageId, setEditingStageId] = useState<string | null>(null);
  const [editStageName, setEditStageName] = useState('');
  const [editStageColor, setEditStageColor] = useState('#126B55');
  const [editStageCriteria, setEditStageCriteria] = useState('');

  // Modal Excluir Etapa
  const [stageToDelete, setStageToDelete] = useState<StageItem | null>(null);
  const [deleteStageAction, setDeleteStageAction] = useState<'move' | 'delete_all'>('move');
  const [moveTargetStageId, setMoveTargetStageId] = useState('');
  const [deletingStage, setDeletingStage] = useState(false);

  async function loadKanban() {
    if (!getAuthToken()) {
      setLoading(false);
      return;
    }
    try {
      setErrorMsg(null);
      const [stRes, dealRes, ctRes] = await Promise.all([
        apiFetch<{ stages: StageItem[] }>('/crm/stages'),
        apiFetch<{ deals: DealItem[] }>('/crm/deals'),
        apiFetch<{ contacts: ContactOption[] }>('/contacts?type=personal').catch(() => ({
          contacts: [],
        })),
      ]);
      const stList = stRes.stages ?? [];
      setStages(stList);
      setDeals(dealRes.deals ?? []);
      setContacts(ctRes.contacts ?? []);
      if (stList.length > 0 && (!newDealStageId || !stList.some((s) => s.id === newDealStageId))) {
        setNewDealStageId(stList[0].id);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erro ao carregar o funil.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadKanban();
  }, [realtimeTick]);

  const totalPipelineCents = useMemo(
    () => deals.reduce((acc, d) => acc + (d.value_cents ?? 0), 0),
    [deals]
  );

  async function handleCreateDeal(e: React.FormEvent) {
    e.preventDefault();
    if (!newDealTitle.trim() || !newDealStageId) return;
    const cents = Math.round(Number(newDealValue.replace(',', '.') || 0) * 100);

    try {
      setSavingDeal(true);
      setErrorMsg(null);
      const res = await apiFetch<{ deal: DealItem }>('/crm/deals', {
        method: 'POST',
        body: JSON.stringify({
          stage_id: newDealStageId,
          contact_id: newDealContactId || null,
          title: newDealTitle.trim(),
          value_cents: Number.isFinite(cents) && cents >= 0 ? cents : 0,
          notes: newDealNotes.trim() || null,
        }),
      });
      setDeals((prev) => [res.deal, ...prev]);
      setNewDealTitle('');
      setNewDealValue('');
      setNewDealContactId('');
      setNewDealNotes('');
      setShowDealForm(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erro ao criar card.');
    } finally {
      setSavingDeal(false);
    }
  }

  function openEditDealModal(deal: DealItem) {
    setEditingDeal(deal);
    setEditDealTitle(deal.title);
    setEditDealValue(deal.value_cents ? (deal.value_cents / 100).toFixed(2).replace('.', ',') : '');
    setEditDealContactId(deal.contact_id ?? '');
    setEditDealNotes(deal.notes ?? '');
  }

  async function handleUpdateDeal(e: React.FormEvent) {
    e.preventDefault();
    if (!editingDeal || !editDealTitle.trim()) return;
    const cents = Math.round(
      Number(editDealValue.replace(/\./g, '').replace(',', '.') || 0) * 100
    );

    try {
      setUpdatingDeal(true);
      setErrorMsg(null);
      const res = await apiFetch<{ deal: DealItem }>(`/crm/deals/${editingDeal.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          title: editDealTitle.trim(),
          value_cents: Number.isFinite(cents) && cents >= 0 ? cents : 0,
          contact_id: editDealContactId || null,
          notes: editDealNotes.trim() || null,
        }),
      });
      setDeals((prev) => prev.map((d) => (d.id === editingDeal.id ? res.deal : d)));
      setEditingDeal(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erro ao atualizar card.');
    } finally {
      setUpdatingDeal(false);
    }
  }

  async function handleMoveDeal(dealId: string, targetStageId: string) {
    const target = deals.find((d) => d.id === dealId);
    if (!target || target.stage_id === targetStageId) return;

    const previousStageId = target.stage_id;
    setDeals((prev) =>
      prev.map((d) => (d.id === dealId ? { ...d, stage_id: targetStageId } : d))
    );

    try {
      const res = await apiFetch<{ deal: DealItem }>(`/crm/deals/${dealId}`, {
        method: 'PATCH',
        body: JSON.stringify({ stage_id: targetStageId }),
      });
      setDeals((prev) => prev.map((d) => (d.id === dealId ? res.deal : d)));
    } catch (err) {
      setDeals((prev) =>
        prev.map((d) => (d.id === dealId ? { ...d, stage_id: previousStageId } : d))
      );
      setErrorMsg(err instanceof Error ? err.message : 'Erro ao mover card.');
    }
  }

  async function handleDeleteDeal(dealId: string) {
    try {
      setErrorMsg(null);
      await apiFetch(`/crm/deals/${dealId}`, { method: 'DELETE' });
      setDeals((prev) => prev.filter((d) => d.id !== dealId));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erro ao excluir card.');
    }
  }

  async function handleOpenDealChat(deal: DealItem) {
    if (deal.conversation_id) {
      onOpenConversation(deal.conversation_id);
      return;
    }
    if (!deal.contact_id) return;

    try {
      setOpeningChatDealId(deal.id);
      const res = await apiFetch<{ conversationId: string }>(
        `/contacts/${deal.contact_id}/conversation`,
        { method: 'POST' }
      );
      onOpenConversation(res.conversationId);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Não foi possível abrir a conversa.');
    } finally {
      setOpeningChatDealId(null);
    }
  }

  async function handleCreateStage(e: React.FormEvent) {
    e.preventDefault();
    if (!newStageName.trim()) return;
    try {
      setSavingStage(true);
      setErrorMsg(null);
      const res = await apiFetch<{ stage: StageItem }>('/crm/stages', {
        method: 'POST',
        body: JSON.stringify({
          name: newStageName.trim(),
          color: newStageColor,
          ai_criteria: newStageCriteria.trim() || null,
        }),
      });
      setStages((prev) => [...prev, res.stage]);
      if (!newDealStageId) {
        setNewDealStageId(res.stage.id);
      }
      setNewStageName('');
      setNewStageCriteria('');
      setShowStageForm(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erro ao criar etapa.');
    } finally {
      setSavingStage(false);
    }
  }

  async function handleSaveStageEdit(stageId: string) {
    if (!editStageName.trim()) return;
    try {
      setErrorMsg(null);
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
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erro ao editar etapa.');
    }
  }

  function requestDeleteStage(stage: StageItem) {
    const otherStages = stages.filter((s) => s.id !== stage.id);
    const countInStage = deals.filter((d) => d.stage_id === stage.id).length;
    setStageToDelete(stage);
    if (countInStage > 0 && otherStages.length > 0) {
      setDeleteStageAction('move');
      setMoveTargetStageId(otherStages[0].id);
    } else {
      setDeleteStageAction('delete_all');
      setMoveTargetStageId(otherStages[0]?.id ?? '');
    }
  }

  async function confirmDeleteStage() {
    if (!stageToDelete) return;
    const stageId = stageToDelete.id;
    const countInStage = deals.filter((d) => d.stage_id === stageId).length;
    const shouldMove =
      countInStage > 0 && deleteStageAction === 'move' && Boolean(moveTargetStageId);

    try {
      setDeletingStage(true);
      setErrorMsg(null);
      const querySuffix = shouldMove
        ? `?moveToStageId=${encodeURIComponent(moveTargetStageId)}`
        : '';
      await apiFetch(`/crm/stages/${stageId}${querySuffix}`, { method: 'DELETE' });

      const remainingStages = stages.filter((s) => s.id !== stageId);
      setStages(remainingStages);

      if (shouldMove) {
        setDeals((prev) =>
          prev.map((d) => (d.stage_id === stageId ? { ...d, stage_id: moveTargetStageId } : d))
        );
      } else {
        setDeals((prev) => prev.filter((d) => d.stage_id !== stageId));
      }

      if (newDealStageId === stageId) {
        setNewDealStageId(remainingStages[0]?.id ?? '');
      }
      setStageToDelete(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Não foi possível excluir a etapa.');
    } finally {
      setDeletingStage(false);
    }
  }

  return (
    <div className="flex h-full min-h-0 flex-col space-y-3.5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-[22px] font-bold tracking-tight text-[#111827]">
            Funis &amp; Kanban CRM
          </h1>
          <p className="mt-0.5 text-[13px] text-[#6B7280]">
            Arraste e solte os cards entre as etapas • {deals.length} oportunidade(s) • Total:{' '}
            <strong className="text-[#126B55] tabular-nums">{formatBRL(totalPipelineCents)}</strong>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setShowStageForm((v) => !v);
              setShowDealForm(false);
            }}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[#DCE5E2] bg-white px-3.5 text-[12.5px] font-semibold text-[#374151] transition-colors hover:border-[#126B55]/40 hover:bg-[#E9F3F0] hover:text-[#126B55]"
          >
            <Plus className="h-4 w-4" /> Nova Etapa
          </button>

          <button
            type="button"
            onClick={() => {
              setShowDealForm((v) => !v);
              setShowStageForm(false);
            }}
            disabled={stages.length === 0}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#126B55] px-4 text-[12.5px] font-semibold text-white shadow-2xs transition-colors hover:bg-[#0E5644] disabled:opacity-50"
          >
            <Plus className="h-4 w-4" /> Novo Card
          </button>
        </div>
      </div>

      {/* Banner de Erro */}
      {errorMsg && (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-2.5 text-[12.5px] text-[#B91C1C]">
          <div className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
          <button
            type="button"
            onClick={() => setErrorMsg(null)}
            className="rounded p-0.5 text-[#B91C1C] hover:bg-[#FEE2E2]"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Formulário Nova Etapa */}
      {showStageForm && (
        <form
          onSubmit={(e) => void handleCreateStage(e)}
          className="space-y-2.5 rounded-2xl border border-[#B8D6CB] bg-[#E9F3F0]/70 p-3.5"
        >
          <div className="flex flex-wrap items-center gap-2.5">
            <input
              type="text"
              value={newStageName}
              onChange={(e) => setNewStageName(e.target.value)}
              placeholder="Nome da nova etapa (ex.: Aguardando Pagamento)"
              className="h-9 min-w-[220px] flex-1 rounded-xl border border-[#DCE5E2] bg-white px-3 text-[12.5px]"
              required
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
              disabled={savingStage}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#126B55] px-4 text-[12.5px] font-semibold text-white hover:bg-[#0E5644] disabled:opacity-60"
            >
              {savingStage && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Criar Etapa
            </button>
            <button
              type="button"
              onClick={() => setShowStageForm(false)}
              className="h-9 rounded-xl border border-[#DCE5E2] bg-white px-3 text-[12.5px] font-medium text-[#4B5563] hover:bg-[#F3F4F6]"
            >
              Cancelar
            </button>
          </div>
          <input
            type="text"
            value={newStageCriteria}
            onChange={(e) => setNewStageCriteria(e.target.value)}
            placeholder="Critério para a IA mover para esta etapa (ex.: Cliente pediu orçamento ou link de pagamento)"
            className="h-9 w-full rounded-xl border border-[#DCE5E2] bg-white px-3 text-[12.5px]"
          />
        </form>
      )}

      {/* Formulário Novo Card com Vínculo de Cliente */}
      {showDealForm && (
        <form
          onSubmit={(e) => void handleCreateDeal(e)}
          className="space-y-2.5 rounded-2xl border border-[#DCE5E2] bg-white p-3.5 shadow-2xs"
        >
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-12">
            <select
              value={newDealContactId}
              onChange={(e) => {
                const cid = e.target.value;
                setNewDealContactId(cid);
                if (cid && !newDealTitle.trim()) {
                  const found = contacts.find((c) => c.id === cid);
                  if (found) {
                    const label = found.company
                      ? `${found.name ?? found.phone ?? 'Cliente'} — ${found.company}`
                      : (found.name ?? found.phone ?? '');
                    if (label) setNewDealTitle(label);
                  }
                }
              }}
              className="h-9 rounded-xl border border-[#E5E7EB] bg-[#F6F8F7] px-3 text-[12.5px] sm:col-span-4"
            >
              <option value="">Vincular cliente salvo (opcional)...</option>
              {contacts.map((ct) => (
                <option key={ct.id} value={ct.id}>
                  {ct.name || formatPhone(ct.phone) || 'Sem nome'}
                  {ct.company ? ` • ${ct.company}` : ''}
                  {ct.phone ? ` (${formatPhone(ct.phone)})` : ''}
                </option>
              ))}
            </select>

            <input
              type="text"
              value={newDealTitle}
              onChange={(e) => setNewDealTitle(e.target.value)}
              placeholder="Título da oportunidade (ex.: Plano Anual Burger da Praça)"
              className="h-9 rounded-xl border border-[#E5E7EB] bg-[#F6F8F7] px-3 text-[12.5px] sm:col-span-4"
              required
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
              className="h-9 rounded-xl border border-[#E5E7EB] bg-[#F6F8F7] px-3 text-[12.5px] sm:col-span-2"
            >
              {stages.map((st) => (
                <option key={st.id} value={st.id}>
                  {st.name}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <input
              type="text"
              value={newDealNotes}
              onChange={(e) => setNewDealNotes(e.target.value)}
              placeholder="Observações ou resumo do pedido / interesse do cliente (opcional)"
              className="h-9 min-w-[220px] flex-1 rounded-xl border border-[#E5E7EB] bg-[#F6F8F7] px-3 text-[12.5px]"
            />
            <button
              type="submit"
              disabled={savingDeal}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#126B55] px-4 text-[12.5px] font-semibold text-white hover:bg-[#0E5644] disabled:opacity-60"
            >
              {savingDeal ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Plus className="h-4 w-4" />
              )}
              Salvar Card
            </button>
            <button
              type="button"
              onClick={() => setShowDealForm(false)}
              className="h-9 rounded-xl border border-[#DCE5E2] bg-white px-3 text-[12.5px] font-medium text-[#4B5563] hover:bg-[#F3F4F6]"
            >
              Fechar
            </button>
          </div>
        </form>
      )}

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
                className="flex h-full min-h-[420px] w-[312px] shrink-0 flex-col rounded-2xl border border-[#DCE5E2] bg-[#EFF3F1] p-3"
              >
                {/* Cabeçalho da Coluna com Editar / Remover sempre acessíveis */}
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
                          className="rounded-lg bg-[#126B55] p-1.5 text-white hover:bg-[#0E5644]"
                          title="Salvar"
                        >
                          <Check className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingStageId(null)}
                          className="rounded-lg bg-[#F3F4F6] p-1.5 text-[#4B5563] hover:bg-[#E5E7EB]"
                          title="Cancelar"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="mb-3 space-y-1 px-1">
                    <div className="flex items-center justify-between gap-1.5">
                      <div className="flex min-w-0 items-center gap-2">
                        <span
                          style={{ backgroundColor: stage.color }}
                          className="h-2.5 w-2.5 shrink-0 rounded-full"
                        />
                        <span className="truncate text-[13.5px] font-bold text-[#111827]">
                          {stage.name}
                        </span>
                        {stage.ai_criteria && (
                          <span
                            title={`Critério IA: ${stage.ai_criteria}`}
                            className="shrink-0 text-[#126B55]"
                          >
                            <Bot className="h-3.5 w-3.5" />
                          </span>
                        )}
                        <span className="shrink-0 rounded-full bg-white px-2 py-0.5 text-[11px] font-bold text-[#4B5563] tabular-nums">
                          {stageDeals.length}
                        </span>
                      </div>

                      <div className="flex shrink-0 items-center gap-0.5">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setEditingStageId(stage.id);
                            setEditStageName(stage.name);
                            setEditStageColor(stage.color);
                            setEditStageCriteria(stage.ai_criteria ?? '');
                          }}
                          title="Editar / Renomear etapa"
                          className="rounded-lg p-1 text-[#6B7280] transition-colors hover:bg-white hover:text-[#126B55]"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            requestDeleteStage(stage);
                          }}
                          title="Excluir etapa"
                          className="rounded-lg p-1 text-[#6B7280] transition-colors hover:bg-[#FEE2E2] hover:text-[#DC2626]"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>

                    <div className="flex items-center justify-between text-[11px] text-[#6B7280]">
                      <span className="font-semibold tabular-nums">{formatBRL(stageSum)}</span>
                      {stage.ai_criteria && (
                        <span className="max-w-[180px] truncate text-[10.5px] text-[#126B55]/80">
                          IA: {stage.ai_criteria}
                        </span>
                      )}
                    </div>
                  </div>
                )}

                {/* Cards Detalhados (Movimentação via Drag & Drop) */}
                <div className="min-h-0 flex-1 space-y-2.5 overflow-y-auto pr-0.5">
                  {stageDeals.length === 0 ? (
                    <div className="flex h-24 items-center justify-center rounded-xl border border-dashed border-[#CBD5E1] text-[12px] text-[#9CA3AF]">
                      Arraste um card aqui
                    </div>
                  ) : (
                    stageDeals.map((deal) => {
                      const cold = isColdLead(deal.last_customer_message_at);
                      const tags = Array.isArray(deal.contact_tags) ? deal.contact_tags : [];
                      const hasClientDetails = Boolean(
                        deal.contact_name ||
                          deal.contact_phone ||
                          deal.contact_email ||
                          deal.contact_company
                      );
                      const summaryNote = deal.notes || deal.contact_notes;
                      const showAvatarImg =
                        Boolean(deal.contact_avatar_url) && !brokenAvatars[deal.id];

                      return (
                        <div
                          key={deal.id}
                          draggable
                          onDragStart={() => setDragDealId(deal.id)}
                          className="cursor-grab rounded-xl border border-[#DCE5E2] bg-white p-3.5 shadow-2xs transition-all hover:border-[#126B55]/45 hover:shadow-xs active:cursor-grabbing"
                        >
                          {/* Topo do Card: Título + Ações */}
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0 flex-1">
                              <div className="line-clamp-2 text-[13.5px] leading-snug font-bold text-[#111827]">
                                {deal.title}
                              </div>
                            </div>
                            <div className="flex shrink-0 items-center gap-0.5">
                              <button
                                type="button"
                                onClick={() => openEditDealModal(deal)}
                                className="rounded p-1 text-[#9CA3AF] hover:bg-[#F3F4F6] hover:text-[#126B55]"
                                title="Editar detalhes do card"
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleDeleteDeal(deal.id)}
                                className="rounded p-1 text-[#9CA3AF] hover:bg-[#FEE2E2] hover:text-[#DC2626]"
                                title="Excluir card"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>

                          {/* Bloco Rico de Detalhes do Cliente */}
                          {hasClientDetails && (
                            <div className="mt-2.5 rounded-xl border border-[#EEF2F0] bg-[#F8FAF9] p-2.5">
                              <div className="flex items-center gap-2.5">
                                {showAvatarImg ? (
                                  <img
                                    src={deal.contact_avatar_url!}
                                    alt={deal.contact_name ?? 'Cliente'}
                                    onError={() =>
                                      setBrokenAvatars((prev) => ({ ...prev, [deal.id]: true }))
                                    }
                                    className="h-8 w-8 shrink-0 rounded-full object-cover ring-1 ring-[#D6EAE3]"
                                  />
                                ) : (
                                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#D6EAE3] text-[11px] font-bold text-[#126B55]">
                                    {getInitials(deal.contact_name)}
                                  </div>
                                )}

                                <div className="min-w-0 flex-1">
                                  <div className="flex items-center justify-between gap-1">
                                    <span className="truncate text-[12.5px] font-semibold text-[#111827]">
                                      {deal.contact_name ?? 'Cliente sem nome'}
                                    </span>
                                    {deal.contact_channel && (
                                      <span className="shrink-0 rounded-md bg-[#E9F3F0] px-1.5 py-0.5 text-[10px] font-semibold text-[#126B55]">
                                        {channelLabel(deal.contact_channel)}
                                      </span>
                                    )}
                                  </div>

                                  {deal.contact_company && (
                                    <div className="mt-0.5 flex items-center gap-1 truncate text-[11px] font-medium text-[#4B5563]">
                                      <Building2 className="h-3 w-3 shrink-0 text-[#6B7280]" />
                                      <span className="truncate">{deal.contact_company}</span>
                                    </div>
                                  )}
                                </div>
                              </div>

                              {/* Telefone & E-mail */}
                              {(deal.contact_phone || deal.contact_email) && (
                                <div className="mt-2 space-y-1 border-t border-[#E6ECE9] pt-1.5 text-[11px] text-[#4B5563]">
                                  {deal.contact_phone && (
                                    <div className="flex items-center gap-1.5 truncate">
                                      <Phone className="h-3 w-3 shrink-0 text-[#126B55]" />
                                      <span className="truncate tabular-nums">
                                        {formatPhone(deal.contact_phone)}
                                      </span>
                                    </div>
                                  )}
                                  {deal.contact_email && (
                                    <div className="flex items-center gap-1.5 truncate">
                                      <Mail className="h-3 w-3 shrink-0 text-[#6B7280]" />
                                      <span className="truncate">{deal.contact_email}</span>
                                    </div>
                                  )}
                                </div>
                              )}
                            </div>
                          )}

                          {/* Tags do Cliente */}
                          {tags.length > 0 && (
                            <div className="mt-2 flex flex-wrap gap-1">
                              {tags.slice(0, 4).map((tag) => (
                                <span
                                  key={tag}
                                  className="rounded-full bg-[#EFF3F1] px-2 py-0.5 text-[10px] font-semibold text-[#374151]"
                                >
                                  #{tag}
                                </span>
                              ))}
                              {tags.length > 4 && (
                                <span className="rounded-full bg-[#EFF3F1] px-1.5 py-0.5 text-[10px] font-semibold text-[#6B7280]">
                                  +{tags.length - 4}
                                </span>
                              )}
                            </div>
                          )}

                          {/* Observações ou Prévia da Última Mensagem */}
                          {summaryNote ? (
                            <div className="mt-2 flex items-start gap-1.5 rounded-lg bg-[#FFFBEB] px-2 py-1.5 text-[11px] text-[#92400E]">
                              <FileText className="mt-0.5 h-3 w-3 shrink-0 text-[#D97706]" />
                              <span className="line-clamp-2">{summaryNote}</span>
                            </div>
                          ) : deal.last_message_preview ? (
                            <div className="mt-2 line-clamp-2 rounded-lg bg-[#F6F8F7] px-2 py-1.5 text-[11px] text-[#6B7280]">
                              “{deal.last_message_preview}”
                            </div>
                          ) : null}

                          {/* Metadados: Responsável + Última interação */}
                          {(deal.assigned_user_name || deal.last_message_at) && (
                            <div className="mt-2 flex items-center justify-between gap-2 text-[10.5px] text-[#6B7280]">
                              {deal.assigned_user_name ? (
                                <span className="inline-flex items-center gap-1 truncate">
                                  <UserRound className="h-3 w-3 shrink-0 text-[#9CA3AF]" />
                                  <span className="truncate">{deal.assigned_user_name}</span>
                                </span>
                              ) : (
                                <span />
                              )}
                              {deal.last_message_at && (
                                <span className="inline-flex shrink-0 items-center gap-1 text-[#9CA3AF]">
                                  <Clock className="h-2.5 w-2.5" />
                                  {formatRelativeTime(deal.last_message_at)}
                                </span>
                              )}
                            </div>
                          )}

                          {/* Rodapé: Valor + Radar + Botão Chat */}
                          <div className="mt-2.5 flex items-center justify-between border-t border-[#F1F5F3] pt-2.5">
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

                              {(deal.conversation_id || deal.contact_id) && (
                                <button
                                  type="button"
                                  disabled={openingChatDealId === deal.id}
                                  onClick={() => void handleOpenDealChat(deal)}
                                  title="Abrir conversa deste cliente"
                                  className="inline-flex items-center gap-1 rounded-lg border border-[#DCE5E2] bg-[#F6F8F7] px-2.5 py-1 text-[11px] font-semibold text-[#126B55] transition-colors hover:bg-[#E9F3F0] disabled:opacity-60"
                                >
                                  {openingChatDealId === deal.id ? (
                                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                  ) : (
                                    <MessageSquare className="h-3.5 w-3.5" />
                                  )}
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
          Nenhuma etapa cadastrada. Clique em &ldquo;Nova Etapa&rdquo; para começar.
        </div>
      )}

      {/* Modal: Editar Card */}
      {editingDeal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-md rounded-2xl border border-[#DCE5E2] bg-white p-5 shadow-xl">
            <div className="flex items-center justify-between">
              <h3 className="text-[16px] font-bold text-[#111827]">Editar Oportunidade</h3>
              <button
                type="button"
                onClick={() => setEditingDeal(null)}
                className="rounded-lg p-1 text-[#6B7280] hover:bg-[#F3F4F6]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={(e) => void handleUpdateDeal(e)} className="mt-4 space-y-3">
              <div>
                <label className="mb-1 block text-[12px] font-semibold text-[#374151]">
                  Título do card *
                </label>
                <input
                  type="text"
                  value={editDealTitle}
                  onChange={(e) => setEditDealTitle(e.target.value)}
                  className="h-9 w-full rounded-xl border border-[#DCE5E2] px-3 text-[13px]"
                  required
                />
              </div>

              <div>
                <label className="mb-1 block text-[12px] font-semibold text-[#374151]">
                  Cliente vinculado
                </label>
                <select
                  value={editDealContactId}
                  onChange={(e) => setEditDealContactId(e.target.value)}
                  className="h-9 w-full rounded-xl border border-[#DCE5E2] bg-white px-3 text-[13px]"
                >
                  <option value="">Sem cliente vinculado</option>
                  {contacts.map((ct) => (
                    <option key={ct.id} value={ct.id}>
                      {ct.name || formatPhone(ct.phone) || 'Sem nome'}
                      {ct.company ? ` • ${ct.company}` : ''}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-[12px] font-semibold text-[#374151]">
                  Valor estimado (R$)
                </label>
                <input
                  type="text"
                  value={editDealValue}
                  onChange={(e) => setEditDealValue(e.target.value)}
                  placeholder="0,00"
                  className="h-9 w-full rounded-xl border border-[#DCE5E2] px-3 text-[13px]"
                />
              </div>

              <div>
                <label className="mb-1 block text-[12px] font-semibold text-[#374151]">
                  Observações do negócio
                </label>
                <textarea
                  rows={3}
                  value={editDealNotes}
                  onChange={(e) => setEditDealNotes(e.target.value)}
                  placeholder="Detalhes do orçamento, preferências ou próximos passos..."
                  className="w-full rounded-xl border border-[#DCE5E2] p-2.5 text-[13px]"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingDeal(null)}
                  className="h-9 rounded-xl border border-[#DCE5E2] px-4 text-[12.5px] font-semibold text-[#4B5563] hover:bg-[#F3F4F6]"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={updatingDeal}
                  className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#126B55] px-4 text-[12.5px] font-semibold text-white hover:bg-[#0E5644] disabled:opacity-60"
                >
                  {updatingDeal && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  Salvar Alterações
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Confirmar Exclusão de Etapa */}
      {stageToDelete && (() => {
        const countInStage = deals.filter((d) => d.stage_id === stageToDelete.id).length;
        const otherStages = stages.filter((s) => s.id !== stageToDelete.id);

        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
            <div className="w-full max-w-md rounded-2xl border border-[#DCE5E2] bg-white p-5 shadow-xl">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="text-[16px] font-bold text-[#111827]">
                    Excluir etapa &ldquo;{stageToDelete.name}&rdquo;?
                  </h3>
                  <p className="mt-1 text-[12.5px] text-[#6B7280]">
                    {countInStage === 0
                      ? 'Esta etapa está vazia e será removida permanentemente do funil.'
                      : `Existem ${countInStage} card(s) nesta etapa. Escolha o que deseja fazer com eles:`}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setStageToDelete(null)}
                  className="rounded-lg p-1 text-[#6B7280] hover:bg-[#F3F4F6]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {countInStage > 0 && (
                <div className="mt-4 space-y-2.5 rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] p-3">
                  {otherStages.length > 0 && (
                    <label className="flex cursor-pointer items-start gap-2.5 text-[12.5px] text-[#111827]">
                      <input
                        type="radio"
                        name="deleteStageMode"
                        checked={deleteStageAction === 'move'}
                        onChange={() => setDeleteStageAction('move')}
                        className="mt-0.5 accent-[#126B55]"
                      />
                      <div className="flex-1 space-y-1.5">
                        <div className="font-semibold">Mover cards para outra etapa</div>
                        {deleteStageAction === 'move' && (
                          <select
                            value={moveTargetStageId}
                            onChange={(e) => setMoveTargetStageId(e.target.value)}
                            className="h-8 w-full rounded-lg border border-[#DCE5E2] bg-white px-2.5 text-[12px]"
                          >
                            {otherStages.map((st) => (
                              <option key={st.id} value={st.id}>
                                {st.name}
                              </option>
                            ))}
                          </select>
                        )}
                      </div>
                    </label>
                  )}

                  <label className="flex cursor-pointer items-center gap-2.5 text-[12.5px] text-[#B91C1C]">
                    <input
                      type="radio"
                      name="deleteStageMode"
                      checked={deleteStageAction === 'delete_all'}
                      onChange={() => setDeleteStageAction('delete_all')}
                      className="accent-[#DC2626]"
                    />
                    <span className="font-semibold">
                      Excluir a etapa e apagar os {countInStage} card(s)
                    </span>
                  </label>
                </div>
              )}

              <div className="mt-5 flex justify-end gap-2">
                <button
                  type="button"
                  disabled={deletingStage}
                  onClick={() => setStageToDelete(null)}
                  className="h-9 rounded-xl border border-[#DCE5E2] px-4 text-[12.5px] font-semibold text-[#4B5563] hover:bg-[#F3F4F6]"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={deletingStage}
                  onClick={() => void confirmDeleteStage()}
                  className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#DC2626] px-4 text-[12.5px] font-semibold text-white hover:bg-[#B91C1C] disabled:opacity-60"
                >
                  {deletingStage ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Trash2 className="h-3.5 w-3.5" />
                  )}
                  Excluir Etapa
                </button>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}

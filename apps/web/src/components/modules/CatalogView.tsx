import { useEffect, useMemo, useState } from 'react';
import {
  Layers,
  Plus,
  Upload,
  Search,
  Pencil,
  Trash2,
  ExternalLink,
  Home,
  Clock,
  ClipboardCheck,
  SlidersHorizontal,
  CheckCircle2,
  AlertCircle,
  Loader2,
  X,
  Sparkles,
} from 'lucide-react';
import { apiFetch, getAuthToken } from '../../lib/api';

type EcosystemType =
  | 'laboratory'
  | 'clinic'
  | 'aesthetic_barber'
  | 'restaurant'
  | 'tech_services'
  | 'generic';

interface EcosystemPreset {
  id: EcosystemType;
  title: string;
  subtitle: string;
  catalog_label_plural: string;
  catalog_label_singular: string;
  requirement_label: string;
  requirement_placeholder: string;
  turnaround_label: string;
  turnaround_placeholder: string;
  modality_label: string;
  modality_placeholder: string;
  home_service_label: string;
  custom_reception_guidelines: string;
}

interface BusinessProfile {
  ecosystem_type: EcosystemType;
  business_name: string;
  catalog_label_plural: string;
  catalog_label_singular: string;
  requirement_label: string;
  turnaround_label: string;
  modality_label: string;
  home_service_label: string;
  custom_reception_guidelines: string;
}

interface CatalogItem {
  id: string;
  name: string;
  category: string | null;
  code: string | null;
  description: string | null;
  requirement_text: string | null;
  turnaround_text: string | null;
  modality: string | null;
  home_service: boolean;
  price_cents: number | null;
  duration_minutes: number | null;
  external_url: string | null;
  tags_json: string[] | null;
  attributes_json: Record<string, string> | null;
  is_active: boolean;
}

interface CatalogViewProps {
  globalSearch?: string;
}

const DEFAULT_PROFILE: BusinessProfile = {
  ecosystem_type: 'generic',
  business_name: '',
  catalog_label_plural: 'Serviços & Produtos',
  catalog_label_singular: 'Serviço / Produto',
  requirement_label: 'Requisitos / Preparo',
  turnaround_label: 'Prazo / Duração',
  modality_label: 'Modalidade',
  home_service_label: 'Atendimento em casa / Delivery',
  custom_reception_guidelines: '',
};

function formatBRL(cents: number | null): string {
  if (typeof cents !== 'number') return 'Sob consulta';
  return (cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

export function CatalogView({ globalSearch = '' }: CatalogViewProps) {
  const [presets, setPresets] = useState<EcosystemPreset[]>([]);
  const [profile, setProfile] = useState<BusinessProfile>(DEFAULT_PROFILE);
  const [items, setItems] = useState<CatalogItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Painel de Configuração do Ecossistema / Ramo
  const [showProfilePanel, setShowProfilePanel] = useState(false);
  const [draftProfile, setDraftProfile] = useState<BusinessProfile>(DEFAULT_PROFILE);
  const [applyStagesToo, setApplyStagesToo] = useState(false);
  const [applyAppointmentsToo, setApplyAppointmentsToo] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);

  // Filtros
  const [localSearch, setLocalSearch] = useState('');
  const [homeOnly, setHomeOnly] = useState(false);
  const [categoryFilter, setCategoryFilter] = useState('all');

  // Modal Criar / Editar Item
  const [itemModalOpen, setItemModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<CatalogItem | null>(null);
  const [formName, setFormName] = useState('');
  const [formCategory, setFormCategory] = useState('');
  const [formCode, setFormCode] = useState('');
  const [formRequirement, setFormRequirement] = useState('');
  const [formTurnaround, setFormTurnaround] = useState('');
  const [formModality, setFormModality] = useState('');
  const [formHomeService, setFormHomeService] = useState(false);
  const [formPrice, setFormPrice] = useState('');
  const [formDuration, setFormDuration] = useState('');
  const [formUrl, setFormUrl] = useState('');
  const [formDescription, setFormDescription] = useState('');
  const [formCustomAttrs, setFormCustomAttrs] = useState<Array<{ key: string; value: string }>>([]);
  const [savingItem, setSavingItem] = useState(false);

  // Modal Importar em Lote
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [importText, setImportText] = useState('');
  const [importCategory, setImportCategory] = useState('');
  const [importing, setImporting] = useState(false);

  // Modal Excluir Item
  const [itemToDelete, setItemToDelete] = useState<CatalogItem | null>(null);
  const [deletingItem, setDeletingItem] = useState(false);

  async function loadAll() {
    if (!getAuthToken()) {
      setLoading(false);
      return;
    }
    try {
      setErrorMsg(null);
      const [presetRes, profRes, itemsRes] = await Promise.all([
        apiFetch<{ presets: EcosystemPreset[] }>('/catalog/presets'),
        apiFetch<{ profile: BusinessProfile }>('/catalog/profile'),
        apiFetch<{ items: CatalogItem[] }>('/catalog/items'),
      ]);
      setPresets(presetRes.presets ?? []);
      const loadedProf = profRes.profile ?? DEFAULT_PROFILE;
      setProfile(loadedProf);
      setDraftProfile(loadedProf);
      setItems(itemsRes.items ?? []);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erro ao carregar catálogo.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadAll();
  }, []);

  function flashSuccess(msg: string) {
    setSuccessMsg(msg);
    setTimeout(() => {
      setSuccessMsg((curr) => (curr === msg ? null : curr));
    }, 4000);
  }

  const activePreset = useMemo(
    () => presets.find((p) => p.id === profile.ecosystem_type) ?? null,
    [presets, profile.ecosystem_type]
  );

  const draftPreset = useMemo(
    () => presets.find((p) => p.id === draftProfile.ecosystem_type) ?? null,
    [presets, draftProfile.ecosystem_type]
  );

  const categories = useMemo(() => {
    const set = new Set<string>();
    for (const it of items) {
      if (it.category?.trim()) set.add(it.category.trim());
    }
    return [...set].sort();
  }, [items]);

  const effectiveSearch = (localSearch || globalSearch).trim().toLowerCase();

  const filteredItems = useMemo(() => {
    return items.filter((it) => {
      if (homeOnly && !it.home_service) return false;
      if (categoryFilter !== 'all' && (it.category ?? '') !== categoryFilter) return false;
      if (!effectiveSearch) return true;

      const attrsText = it.attributes_json
        ? Object.entries(it.attributes_json)
            .map(([k, v]) => `${k} ${v}`)
            .join(' ')
        : '';
      const hay = [
        it.name,
        it.category,
        it.code,
        it.description,
        it.requirement_text,
        it.turnaround_text,
        it.modality,
        attrsText,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();

      return hay.includes(effectiveSearch);
    });
  }, [items, homeOnly, categoryFilter, effectiveSearch]);

  const stats = useMemo(() => {
    const homeCount = items.filter((i) => i.home_service).length;
    return {
      total: items.length,
      homeCount,
      categoriesCount: categories.length,
    };
  }, [items, categories]);

  function selectEcosystemPreset(preset: EcosystemPreset) {
    setDraftProfile((prev) => ({
      ...prev,
      ecosystem_type: preset.id,
      catalog_label_plural: preset.catalog_label_plural,
      catalog_label_singular: preset.catalog_label_singular,
      requirement_label: preset.requirement_label,
      turnaround_label: preset.turnaround_label,
      modality_label: preset.modality_label,
      home_service_label: preset.home_service_label,
      custom_reception_guidelines: preset.custom_reception_guidelines,
    }));
  }

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    try {
      setSavingProfile(true);
      setErrorMsg(null);

      if (applyStagesToo || applyAppointmentsToo) {
        await apiFetch('/catalog/apply-ecosystem-template', {
          method: 'POST',
          body: JSON.stringify({
            ecosystem_type: draftProfile.ecosystem_type,
            apply_stages: applyStagesToo,
            apply_appointment_types: applyAppointmentsToo,
          }),
        });
      }

      const res = await apiFetch<{ profile: BusinessProfile }>('/catalog/profile', {
        method: 'PATCH',
        body: JSON.stringify(draftProfile),
      });

      setProfile(res.profile);
      setDraftProfile(res.profile);
      setApplyStagesToo(false);
      setApplyAppointmentsToo(false);
      setShowProfilePanel(false);
      flashSuccess('Modelo de ecossistema e rótulos da empresa atualizados!');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erro ao salvar configuração do ramo.');
    } finally {
      setSavingProfile(false);
    }
  }

  function openNewItemModal() {
    setEditingItem(null);
    setFormName('');
    setFormCategory('');
    setFormCode('');
    setFormRequirement('');
    setFormTurnaround('');
    setFormModality('');
    setFormHomeService(false);
    setFormPrice('');
    setFormDuration('');
    setFormUrl('');
    setFormDescription('');
    setFormCustomAttrs([]);
    setItemModalOpen(true);
  }

  function openEditItemModal(item: CatalogItem) {
    setEditingItem(item);
    setFormName(item.name);
    setFormCategory(item.category ?? '');
    setFormCode(item.code ?? '');
    setFormRequirement(item.requirement_text ?? '');
    setFormTurnaround(item.turnaround_text ?? '');
    setFormModality(item.modality ?? '');
    setFormHomeService(item.home_service);
    setFormPrice(
      typeof item.price_cents === 'number'
        ? (item.price_cents / 100).toFixed(2).replace('.', ',')
        : ''
    );
    setFormDuration(item.duration_minutes ? String(item.duration_minutes) : '');
    setFormUrl(item.external_url ?? '');
    setFormDescription(item.description ?? '');
    setFormCustomAttrs(
      item.attributes_json
        ? Object.entries(item.attributes_json).map(([key, value]) => ({ key, value }))
        : []
    );
    setItemModalOpen(true);
  }

  async function handleSaveItem(e: React.FormEvent) {
    e.preventDefault();
    if (!formName.trim()) return;

    const priceNumeric = formPrice.trim()
      ? Number(formPrice.replace(/\./g, '').replace(',', '.'))
      : NaN;
    const priceCents =
      Number.isFinite(priceNumeric) && priceNumeric >= 0 ? Math.round(priceNumeric * 100) : null;

    const durationMin = formDuration.trim() ? Number(formDuration.trim()) : NaN;
    const durationMinutes =
      Number.isFinite(durationMin) && durationMin >= 5 ? Math.round(durationMin) : null;

    const attributes: Record<string, string> = {};
    for (const pair of formCustomAttrs) {
      if (pair.key.trim() && pair.value.trim()) {
        attributes[pair.key.trim()] = pair.value.trim();
      }
    }

    const payload = {
      name: formName.trim(),
      category: formCategory.trim() || null,
      code: formCode.trim() || null,
      requirement_text: formRequirement.trim() || null,
      turnaround_text: formTurnaround.trim() || null,
      modality: formModality.trim() || null,
      home_service: formHomeService,
      price_cents: priceCents,
      duration_minutes: durationMinutes,
      external_url: formUrl.trim() || null,
      description: formDescription.trim() || null,
      attributes,
    };

    try {
      setSavingItem(true);
      setErrorMsg(null);
      if (editingItem) {
        const res = await apiFetch<{ item: CatalogItem }>(`/catalog/items/${editingItem.id}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
        setItems((prev) => prev.map((it) => (it.id === editingItem.id ? res.item : it)));
        flashSuccess(`${profile.catalog_label_singular} atualizado com sucesso.`);
      } else {
        const res = await apiFetch<{ item: CatalogItem }>('/catalog/items', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        setItems((prev) => [res.item, ...prev]);
        flashSuccess(`Novo ${profile.catalog_label_singular.toLowerCase()} adicionado ao catálogo.`);
      }
      setItemModalOpen(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erro ao salvar item.');
    } finally {
      setSavingItem(false);
    }
  }

  async function handleBulkImport(e: React.FormEvent) {
    e.preventDefault();
    if (!importText.trim()) return;

    try {
      setImporting(true);
      setErrorMsg(null);
      const res = await apiFetch<{
        created: number;
        updated: number;
        totalImported: number;
        items: CatalogItem[];
      }>('/catalog/import', {
        method: 'POST',
        body: JSON.stringify({
          raw_text: importText,
          default_category: importCategory.trim() || null,
        }),
      });
      setItems(res.items ?? []);
      setImportText('');
      setImportModalOpen(false);
      flashSuccess(
        `Importação concluída: ${res.created} criado(s) e ${res.updated} atualizado(s)!`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erro ao importar lista.');
    } finally {
      setImporting(false);
    }
  }

  async function confirmDeleteItem() {
    if (!itemToDelete) return;
    try {
      setDeletingItem(true);
      setErrorMsg(null);
      await apiFetch(`/catalog/items/${itemToDelete.id}`, { method: 'DELETE' });
      setItems((prev) => prev.filter((it) => it.id !== itemToDelete.id));
      setItemToDelete(null);
      flashSuccess('Item removido do catálogo.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erro ao remover item.');
    } finally {
      setDeletingItem(false);
    }
  }

  return (
    <div className="space-y-4">
      {/* Cabeçalho Dinâmico conforme Ecossistema */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-[22px] font-bold tracking-tight text-[#111827]">
              {profile.catalog_label_plural}
            </h1>
            <span className="inline-flex items-center gap-1 rounded-full bg-[#E9F3F0] px-2.5 py-0.5 text-[11px] font-semibold text-[#126B55]">
              <Sparkles className="h-3 w-3" />
              {activePreset?.title ?? 'Multi-Ecossistema'}
            </span>
          </div>
          <p className="mt-0.5 text-[13px] text-[#6B7280]">
            Catálogo estruturado consultado automaticamente pela IA na recepção (adaptável para
            laboratórios, clínicas, restaurantes, barbearias, TI e qualquer ramo).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setDraftProfile(profile);
              setShowProfilePanel((v) => !v);
            }}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[#DCE5E2] bg-white px-3.5 text-[12.5px] font-semibold text-[#374151] transition-colors hover:border-[#126B55]/40 hover:bg-[#E9F3F0] hover:text-[#126B55]"
          >
            <SlidersHorizontal className="h-4 w-4" />
            Configurar Ramo &amp; Campos
          </button>

          <button
            type="button"
            onClick={() => setImportModalOpen(true)}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[#B8D6CB] bg-[#E9F3F0] px-3.5 text-[12.5px] font-semibold text-[#126B55] transition-colors hover:bg-[#D6EAE3]"
          >
            <Upload className="h-4 w-4" />
            Importar Lista / Links
          </button>

          <button
            type="button"
            onClick={openNewItemModal}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#126B55] px-4 text-[12.5px] font-semibold text-white shadow-2xs transition-colors hover:bg-[#0E5644]"
          >
            <Plus className="h-4 w-4" />
            Novo {profile.catalog_label_singular}
          </button>
        </div>
      </div>

      {/* Alertas */}
      {errorMsg && (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-2.5 text-[12.5px] text-[#B91C1C]">
          <div className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
          <button type="button" onClick={() => setErrorMsg(null)}>
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {successMsg && (
        <div className="flex items-center gap-2 rounded-xl border border-[#B8D6CB] bg-[#E9F3F0] px-3.5 py-2.5 text-[12.5px] font-medium text-[#126B55]">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{successMsg}</span>
        </div>
      )}

      {/* Configurador Multi-Ecossistema */}
      {showProfilePanel && (
        <form
          onSubmit={(e) => void handleSaveProfile(e)}
          className="space-y-4 rounded-2xl border border-[#B8D6CB] bg-white p-5 shadow-xs"
        >
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-[16px] font-bold text-[#111827]">
                Modelo de Negócio / Ecossistema da Empresa
              </h2>
              <p className="mt-0.5 text-[12.5px] text-[#6B7280]">
                Escolha um modelo pronto para preencher a terminologia automaticamente ou personalize
                os nomes dos campos conforme a operação do seu cliente.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowProfilePanel(false)}
              className="rounded-lg p-1 text-[#6B7280] hover:bg-[#F3F4F6]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Cards dos Presets */}
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {presets.map((preset) => {
              const selected = draftProfile.ecosystem_type === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => selectEcosystemPreset(preset)}
                  className={`flex flex-col items-start rounded-xl border p-3 text-left transition-all ${
                    selected
                      ? 'border-[#126B55] bg-[#E9F3F0]/80 ring-1 ring-[#126B55]'
                      : 'border-[#DCE5E2] bg-[#F8FAF9] hover:border-[#B8D6CB] hover:bg-white'
                  }`}
                >
                  <div className="text-[13px] font-bold text-[#111827]">{preset.title}</div>
                  <div className="mt-0.5 text-[11.5px] leading-snug text-[#6B7280]">
                    {preset.subtitle}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Campos Personalizáveis */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label className="mb-1 block text-[11.5px] font-semibold text-[#374151]">
                Nome da Empresa (opcional)
              </label>
              <input
                type="text"
                value={draftProfile.business_name}
                onChange={(e) =>
                  setDraftProfile((p) => ({ ...p, business_name: e.target.value }))
                }
                placeholder="Ex.: MaxLab Diagnósticos"
                className="h-9 w-full rounded-xl border border-[#DCE5E2] px-3 text-[12.5px]"
              />
            </div>

            <div>
              <label className="mb-1 block text-[11.5px] font-semibold text-[#374151]">
                Título do Catálogo (plural)
              </label>
              <input
                type="text"
                value={draftProfile.catalog_label_plural}
                onChange={(e) =>
                  setDraftProfile((p) => ({ ...p, catalog_label_plural: e.target.value }))
                }
                className="h-9 w-full rounded-xl border border-[#DCE5E2] px-3 text-[12.5px]"
                required
              />
            </div>

            <div>
              <label className="mb-1 block text-[11.5px] font-semibold text-[#374151]">
                Nome do Item (singular)
              </label>
              <input
                type="text"
                value={draftProfile.catalog_label_singular}
                onChange={(e) =>
                  setDraftProfile((p) => ({ ...p, catalog_label_singular: e.target.value }))
                }
                className="h-9 w-full rounded-xl border border-[#DCE5E2] px-3 text-[12.5px]"
                required
              />
            </div>

            <div>
              <label className="mb-1 block text-[11.5px] font-semibold text-[#374151]">
                Rótulo de Domiciliar / Delivery
              </label>
              <input
                type="text"
                value={draftProfile.home_service_label}
                onChange={(e) =>
                  setDraftProfile((p) => ({ ...p, home_service_label: e.target.value }))
                }
                className="h-9 w-full rounded-xl border border-[#DCE5E2] px-3 text-[12.5px]"
                required
              />
            </div>

            <div>
              <label className="mb-1 block text-[11.5px] font-semibold text-[#374151]">
                Coluna 1 (Ex.: Jejum / Preparo)
              </label>
              <input
                type="text"
                value={draftProfile.requirement_label}
                onChange={(e) =>
                  setDraftProfile((p) => ({ ...p, requirement_label: e.target.value }))
                }
                className="h-9 w-full rounded-xl border border-[#DCE5E2] px-3 text-[12.5px]"
                required
              />
            </div>

            <div>
              <label className="mb-1 block text-[11.5px] font-semibold text-[#374151]">
                Coluna 2 (Ex.: Prazo de Resultado)
              </label>
              <input
                type="text"
                value={draftProfile.turnaround_label}
                onChange={(e) =>
                  setDraftProfile((p) => ({ ...p, turnaround_label: e.target.value }))
                }
                className="h-9 w-full rounded-xl border border-[#DCE5E2] px-3 text-[12.5px]"
                required
              />
            </div>

            <div className="sm:col-span-2">
              <label className="mb-1 block text-[11.5px] font-semibold text-[#374151]">
                Coluna 3 (Ex.: Local / Coleta / Modalidade)
              </label>
              <input
                type="text"
                value={draftProfile.modality_label}
                onChange={(e) =>
                  setDraftProfile((p) => ({ ...p, modality_label: e.target.value }))
                }
                className="h-9 w-full rounded-xl border border-[#DCE5E2] px-3 text-[12.5px]"
                required
              />
            </div>

            <div className="sm:col-span-2 lg:col-span-4">
              <label className="mb-1 block text-[11.5px] font-semibold text-[#374151]">
                Diretriz de Recepção da IA para este Ramo
              </label>
              <textarea
                rows={2}
                value={draftProfile.custom_reception_guidelines}
                onChange={(e) =>
                  setDraftProfile((p) => ({
                    ...p,
                    custom_reception_guidelines: e.target.value,
                  }))
                }
                placeholder="Instruções específicas de como a IA deve informar itens deste catálogo na recepção..."
                className="w-full rounded-xl border border-[#DCE5E2] p-2.5 text-[12.5px]"
              />
            </div>
          </div>

          {/* Opções de aplicar template de Funil e Agenda */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#EEF2F0] bg-[#F8FAF9] p-3">
            <div className="flex flex-wrap items-center gap-4 text-[12px] text-[#374151]">
              <label className="inline-flex cursor-pointer items-center gap-2">
                <input
                  type="checkbox"
                  checked={applyStagesToo}
                  onChange={(e) => setApplyStagesToo(e.target.checked)}
                  className="h-4 w-4 rounded accent-[#126B55]"
                />
                <span>
                  Aplicar também etapas do Funil Kanban sugeridas para{' '}
                  <strong>{draftPreset?.title ?? 'este ramo'}</strong>
                </span>
              </label>

              <label className="inline-flex cursor-pointer items-center gap-2">
                <input
                  type="checkbox"
                  checked={applyAppointmentsToo}
                  onChange={(e) => setApplyAppointmentsToo(e.target.checked)}
                  className="h-4 w-4 rounded accent-[#126B55]"
                />
                <span>Aplicar tipos de agendamento sugeridos na Agenda</span>
              </label>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowProfilePanel(false)}
                className="h-9 rounded-xl border border-[#DCE5E2] bg-white px-3.5 text-[12.5px] font-semibold text-[#4B5563] hover:bg-[#F3F4F6]"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={savingProfile}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#126B55] px-4 text-[12.5px] font-semibold text-white hover:bg-[#0E5644] disabled:opacity-60"
              >
                {savingProfile && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Salvar Ecossistema
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Indicadores */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-2xl border border-[#DCE5E2] bg-white p-4">
          <div className="text-[11.5px] font-semibold text-[#6B7280]">
            Total de {profile.catalog_label_plural}
          </div>
          <div className="mt-1 text-[22px] font-bold text-[#111827] tabular-nums">
            {stats.total}
          </div>
        </div>
        <div className="rounded-2xl border border-[#DCE5E2] bg-white p-4">
          <div className="text-[11.5px] font-semibold text-[#6B7280]">
            {profile.home_service_label}
          </div>
          <div className="mt-1 text-[22px] font-bold text-[#126B55] tabular-nums">
            {stats.homeCount}
          </div>
        </div>
        <div className="rounded-2xl border border-[#DCE5E2] bg-white p-4">
          <div className="text-[11.5px] font-semibold text-[#6B7280]">Categorias</div>
          <div className="mt-1 text-[22px] font-bold text-[#374151] tabular-nums">
            {stats.categoriesCount}
          </div>
        </div>
      </div>

      {/* Barra de Busca e Filtros */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#DCE5E2] bg-white p-3.5">
        <div className="relative min-w-[240px] flex-1 sm:max-w-md">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[#9CA3AF]" />
          <input
            type="text"
            value={localSearch}
            onChange={(e) => setLocalSearch(e.target.value)}
            placeholder={`Buscar em ${profile.catalog_label_plural.toLowerCase()}...`}
            className="h-9 w-full rounded-xl border border-[#E5E7EB] bg-[#F6F8F7] pr-3 pl-8 text-[12.5px]"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <label className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-xl border border-[#E5E7EB] bg-[#F6F8F7] px-3 text-[12px] font-semibold text-[#374151]">
            <input
              type="checkbox"
              checked={homeOnly}
              onChange={(e) => setHomeOnly(e.target.checked)}
              className="h-3.5 w-3.5 rounded accent-[#126B55]"
            />
            <Home className="h-3.5 w-3.5 text-[#126B55]" />
            <span>{profile.home_service_label}</span>
          </label>

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="h-9 rounded-xl border border-[#E5E7EB] bg-[#F6F8F7] px-3 text-[12.5px] text-[#374151]"
          >
            <option value="all">Todas as categorias</option>
            {categories.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Tabela Dinâmica do Catálogo */}
      <div className="overflow-hidden rounded-2xl border border-[#DCE5E2] bg-white">
        {loading ? (
          <div className="flex items-center justify-center p-12 text-[13px] text-[#6B7280]">
            <Loader2 className="mr-2 h-4 w-4 animate-spin text-[#126B55]" />
            Carregando catálogo...
          </div>
        ) : filteredItems.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-2 p-12 text-center">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#E9F3F0] text-[#126B55]">
              <Layers className="h-5 w-5" />
            </div>
            <div className="text-[14px] font-semibold text-[#111827]">
              Nenhum item cadastrado em {profile.catalog_label_plural}
            </div>
            <p className="max-w-md text-[12.5px] text-[#6B7280]">
              Cadastre manualmente ou clique em <strong>Importar Lista / Links</strong> para colar
              exames, serviços ou produtos diretamente do site do cliente.
            </p>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setImportModalOpen(true)}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[#B8D6CB] bg-[#E9F3F0] px-4 text-[12.5px] font-semibold text-[#126B55] hover:bg-[#D6EAE3]"
              >
                <Upload className="h-4 w-4" /> Importar em Lote
              </button>
              <button
                type="button"
                onClick={openNewItemModal}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#126B55] px-4 text-[12.5px] font-semibold text-white hover:bg-[#0E5644]"
              >
                <Plus className="h-4 w-4" /> Adicionar {profile.catalog_label_singular}
              </button>
            </div>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-[#EEF2F0] bg-[#F8FAF9] text-[11px] font-semibold tracking-wider text-[#6B7280] uppercase">
                  <th className="px-4 py-3">{profile.catalog_label_singular}</th>
                  <th className="px-4 py-3">{profile.requirement_label}</th>
                  <th className="px-4 py-3">{profile.turnaround_label}</th>
                  <th className="px-4 py-3">{profile.modality_label}</th>
                  <th className="px-4 py-3">Valor &amp; Link</th>
                  <th className="px-4 py-3 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEF2F0] text-[13px]">
                {filteredItems.map((it) => {
                  const customEntries = it.attributes_json
                    ? Object.entries(it.attributes_json)
                    : [];

                  return (
                    <tr key={it.id} className="transition-colors hover:bg-[#F9FBFA]">
                      {/* Nome, Categoria & Atributos extras */}
                      <td className="px-4 py-3">
                        <div className="font-semibold text-[#111827]">{it.name}</div>
                        <div className="mt-1 flex flex-wrap items-center gap-1.5">
                          {it.category && (
                            <span className="rounded-md bg-[#EFF3F1] px-2 py-0.5 text-[10.5px] font-semibold text-[#374151]">
                              {it.category}
                            </span>
                          )}
                          {it.code && (
                            <span className="font-mono text-[10.5px] text-[#6B7280]">
                              #{it.code}
                            </span>
                          )}
                          {customEntries.map(([k, v]) => (
                            <span
                              key={k}
                              className="rounded-md border border-[#DCE5E2] bg-white px-1.5 py-0.5 text-[10.5px] text-[#4B5563]"
                            >
                              <strong>{k}:</strong> {v}
                            </span>
                          ))}
                        </div>
                        {it.description && (
                          <div className="mt-1 line-clamp-1 max-w-md text-[11.5px] text-[#6B7280]">
                            {it.description}
                          </div>
                        )}
                      </td>

                      {/* Preparo / Requisito */}
                      <td className="px-4 py-3 text-[12.5px] text-[#374151]">
                        {it.requirement_text ? (
                          <span className="inline-flex items-center gap-1.5">
                            <ClipboardCheck className="h-3.5 w-3.5 shrink-0 text-[#126B55]" />
                            <span>{it.requirement_text}</span>
                          </span>
                        ) : (
                          <span className="text-[#9CA3AF]">—</span>
                        )}
                      </td>

                      {/* Prazo / Duração */}
                      <td className="px-4 py-3 text-[12.5px] text-[#374151]">
                        {it.turnaround_text ? (
                          <span className="inline-flex items-center gap-1.5 font-medium">
                            <Clock className="h-3.5 w-3.5 shrink-0 text-[#6B7280]" />
                            <span>{it.turnaround_text}</span>
                          </span>
                        ) : it.duration_minutes ? (
                          <span>{it.duration_minutes} min</span>
                        ) : (
                          <span className="text-[#9CA3AF]">—</span>
                        )}
                      </td>

                      {/* Modalidade / Em Casa */}
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {it.home_service && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-[#E9F3F0] px-2.5 py-0.5 text-[11px] font-bold text-[#126B55]">
                              <Home className="h-3 w-3" />
                              Em casa
                            </span>
                          )}
                          {it.modality && !it.home_service && (
                            <span className="text-[12px] text-[#4B5563]">{it.modality}</span>
                          )}
                          {!it.home_service && !it.modality && (
                            <span className="text-[12px] text-[#9CA3AF]">Padrão</span>
                          )}
                        </div>
                      </td>

                      {/* Preço & Link */}
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2">
                          <span className="text-[12px] font-semibold text-[#111827] tabular-nums">
                            {formatBRL(it.price_cents)}
                          </span>
                          {it.external_url && (
                            <a
                              href={it.external_url}
                              target="_blank"
                              rel="noreferrer"
                              title="Abrir página oficial"
                              className="inline-flex items-center gap-1 rounded-lg border border-[#DCE5E2] bg-[#F8FAF9] px-2 py-0.5 text-[11px] font-semibold text-[#126B55] hover:bg-[#E9F3F0]"
                            >
                              Link <ExternalLink className="h-3 w-3" />
                            </a>
                          )}
                        </div>
                      </td>

                      {/* Ações */}
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center justify-end gap-1">
                          <button
                            type="button"
                            onClick={() => openEditItemModal(it)}
                            title="Editar item"
                            className="rounded-lg p-1.5 text-[#6B7280] hover:bg-[#F3F4F6] hover:text-[#126B55]"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setItemToDelete(it)}
                            title="Excluir item"
                            className="rounded-lg p-1.5 text-[#6B7280] hover:bg-[#FEE2E2] hover:text-[#DC2626]"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Modal: Importar Lista / Links em Lote */}
      {importModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-2xl rounded-2xl border border-[#DCE5E2] bg-white p-5 shadow-xl">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-[16px] font-bold text-[#111827]">
                  Importar {profile.catalog_label_plural} em Lote
                </h3>
                <p className="mt-0.5 text-[12px] text-[#6B7280]">
                  Cole links copiados do site (formato Markdown) ou linhas separadas por{' '}
                  <code>|</code> ou <code>;</code>.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setImportModalOpen(false)}
                className="rounded-lg p-1 text-[#6B7280] hover:bg-[#F3F4F6]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={(e) => void handleBulkImport(e)} className="mt-4 space-y-3">
              <div>
                <label className="mb-1 block text-[12px] font-semibold text-[#374151]">
                  Categoria padrão para os itens importados (opcional)
                </label>
                <input
                  type="text"
                  value={importCategory}
                  onChange={(e) => setImportCategory(e.target.value)}
                  placeholder="Ex.: Exames Laboratoriais, Serviços Principais, Cardápio..."
                  className="h-9 w-full rounded-xl border border-[#DCE5E2] px-3 text-[13px]"
                />
              </div>

              <div>
                <label className="mb-1 block text-[12px] font-semibold text-[#374151]">
                  Cole a lista ou links abaixo *
                </label>
                <textarea
                  rows={8}
                  value={importText}
                  onChange={(e) => setImportText(e.target.value)}
                  placeholder={`Exemplos aceitos automaticamente:\n\n1) Links do site:\n[Beta HCG quantitativo Jejum: Não necessário No mesmo dia* Em casa](https://maxlabmd.com.br/exames/beta-hcg-quantitativo)\n[Glicemia de jejum Jejum: 8 horas 1 dia útil Em casa](https://maxlabmd.com.br/exames/glicemia-de-jejum)\n\n2) Lista por colunas (Nome | ${profile.requirement_label} | ${profile.turnaround_label} | ${profile.modality_label} | Preço | Link):\nConsulta Inicial | Trazer exames anteriores | 40 min | Presencial | 250,00 | https://...`}
                  className="w-full rounded-xl border border-[#DCE5E2] p-3 font-mono text-[12px]"
                  required
                />
              </div>

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setImportModalOpen(false)}
                  className="h-9 rounded-xl border border-[#DCE5E2] px-4 text-[12.5px] font-semibold text-[#4B5563] hover:bg-[#F3F4F6]"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={importing}
                  className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#126B55] px-4 text-[12.5px] font-semibold text-white hover:bg-[#0E5644] disabled:opacity-60"
                >
                  {importing ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Upload className="h-3.5 w-3.5" />
                  )}
                  Importar Itens
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Criar / Editar Item */}
      {itemModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-[#DCE5E2] bg-white p-5 shadow-xl">
            <div className="flex items-center justify-between">
              <h3 className="text-[16px] font-bold text-[#111827]">
                {editingItem
                  ? `Editar ${profile.catalog_label_singular}`
                  : `Novo ${profile.catalog_label_singular}`}
              </h3>
              <button
                type="button"
                onClick={() => setItemModalOpen(false)}
                className="rounded-lg p-1 text-[#6B7280] hover:bg-[#F3F4F6]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={(e) => void handleSaveItem(e)} className="mt-4 space-y-3">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-[12px] font-semibold text-[#374151]">
                    Nome do {profile.catalog_label_singular} *
                  </label>
                  <input
                    type="text"
                    value={formName}
                    onChange={(e) => setFormName(e.target.value)}
                    placeholder="Ex.: Beta HCG quantitativo"
                    className="h-9 w-full rounded-xl border border-[#DCE5E2] px-3 text-[13px]"
                    required
                  />
                </div>

                <div>
                  <label className="mb-1 block text-[12px] font-semibold text-[#374151]">
                    Categoria
                  </label>
                  <input
                    type="text"
                    value={formCategory}
                    onChange={(e) => setFormCategory(e.target.value)}
                    placeholder="Ex.: Exames Laboratoriais"
                    className="h-9 w-full rounded-xl border border-[#DCE5E2] px-3 text-[13px]"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-[12px] font-semibold text-[#374151]">
                    Código / Referência (opcional)
                  </label>
                  <input
                    type="text"
                    value={formCode}
                    onChange={(e) => setFormCode(e.target.value)}
                    placeholder="Ex.: SKU, TUSS ou código interno"
                    className="h-9 w-full rounded-xl border border-[#DCE5E2] px-3 text-[13px]"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-[12px] font-semibold text-[#374151]">
                    {profile.requirement_label}
                  </label>
                  <input
                    type="text"
                    value={formRequirement}
                    onChange={(e) => setFormRequirement(e.target.value)}
                    placeholder={
                      activePreset?.requirement_placeholder ?? 'Ex.: Jejum: Não necessário'
                    }
                    className="h-9 w-full rounded-xl border border-[#DCE5E2] px-3 text-[13px]"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-[12px] font-semibold text-[#374151]">
                    {profile.turnaround_label}
                  </label>
                  <input
                    type="text"
                    value={formTurnaround}
                    onChange={(e) => setFormTurnaround(e.target.value)}
                    placeholder={
                      activePreset?.turnaround_placeholder ?? 'Ex.: No mesmo dia* ou 1 dia útil'
                    }
                    className="h-9 w-full rounded-xl border border-[#DCE5E2] px-3 text-[13px]"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-[12px] font-semibold text-[#374151]">
                    {profile.modality_label}
                  </label>
                  <input
                    type="text"
                    value={formModality}
                    onChange={(e) => setFormModality(e.target.value)}
                    placeholder={activePreset?.modality_placeholder ?? 'Ex.: Na unidade e Em casa'}
                    className="h-9 w-full rounded-xl border border-[#DCE5E2] px-3 text-[13px]"
                  />
                </div>

                <div className="flex items-end pb-1.5">
                  <label className="inline-flex cursor-pointer items-center gap-2 text-[12.5px] font-semibold text-[#126B55]">
                    <input
                      type="checkbox"
                      checked={formHomeService}
                      onChange={(e) => setFormHomeService(e.target.checked)}
                      className="h-4 w-4 rounded accent-[#126B55]"
                    />
                    <span>{profile.home_service_label}</span>
                  </label>
                </div>

                <div>
                  <label className="mb-1 block text-[12px] font-semibold text-[#374151]">
                    Valor em R$ (deixe vazio p/ sob consulta)
                  </label>
                  <input
                    type="text"
                    value={formPrice}
                    onChange={(e) => setFormPrice(e.target.value)}
                    placeholder="Ex.: 89,90"
                    className="h-9 w-full rounded-xl border border-[#DCE5E2] px-3 text-[13px]"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-[12px] font-semibold text-[#374151]">
                    Duração na Agenda (minutos, opcional)
                  </label>
                  <input
                    type="number"
                    min={5}
                    max={1440}
                    value={formDuration}
                    onChange={(e) => setFormDuration(e.target.value)}
                    placeholder="Ex.: 30"
                    className="h-9 w-full rounded-xl border border-[#DCE5E2] px-3 text-[13px]"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="mb-1 block text-[12px] font-semibold text-[#374151]">
                    Link oficial da página (opcional)
                  </label>
                  <input
                    type="url"
                    value={formUrl}
                    onChange={(e) => setFormUrl(e.target.value)}
                    placeholder="https://..."
                    className="h-9 w-full rounded-xl border border-[#DCE5E2] px-3 text-[13px]"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="mb-1 block text-[12px] font-semibold text-[#374151]">
                    Observações / Descrição adicional para a IA
                  </label>
                  <textarea
                    rows={2}
                    value={formDescription}
                    onChange={(e) => setFormDescription(e.target.value)}
                    placeholder="Informações complementares que a recepção pode informar quando o cliente perguntar..."
                    className="w-full rounded-xl border border-[#DCE5E2] p-2.5 text-[13px]"
                  />
                </div>

                {/* Campos Extras Livres (Multi-ecossistema) */}
                <div className="space-y-2 rounded-xl border border-[#EEF2F0] bg-[#F8FAF9] p-3 sm:col-span-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[12px] font-semibold text-[#374151]">
                      Campos Personalizados Extras (ex.: Convênio, Amostra, Garantia)
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setFormCustomAttrs((prev) => [...prev, { key: '', value: '' }])
                      }
                      className="text-[11.5px] font-semibold text-[#126B55] hover:underline"
                    >
                      + Adicionar campo
                    </button>
                  </div>

                  {formCustomAttrs.map((attr, idx) => (
                    <div key={idx} className="flex items-center gap-2">
                      <input
                        type="text"
                        value={attr.key}
                        onChange={(e) =>
                          setFormCustomAttrs((prev) =>
                            prev.map((p, i) => (i === idx ? { ...p, key: e.target.value } : p))
                          )
                        }
                        placeholder="Nome do campo (ex.: Amostra)"
                        className="h-8 flex-1 rounded-lg border border-[#DCE5E2] bg-white px-2.5 text-[12px]"
                      />
                      <input
                        type="text"
                        value={attr.value}
                        onChange={(e) =>
                          setFormCustomAttrs((prev) =>
                            prev.map((p, i) => (i === idx ? { ...p, value: e.target.value } : p))
                          )
                        }
                        placeholder="Valor (ex.: Sangue venoso)"
                        className="h-8 flex-1 rounded-lg border border-[#DCE5E2] bg-white px-2.5 text-[12px]"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setFormCustomAttrs((prev) => prev.filter((_, i) => i !== idx))
                        }
                        className="rounded p-1 text-[#9CA3AF] hover:text-[#DC2626]"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setItemModalOpen(false)}
                  className="h-9 rounded-xl border border-[#DCE5E2] px-4 text-[12.5px] font-semibold text-[#4B5563] hover:bg-[#F3F4F6]"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={savingItem}
                  className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#126B55] px-4 text-[12.5px] font-semibold text-white hover:bg-[#0E5644] disabled:opacity-60"
                >
                  {savingItem && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  {editingItem ? 'Salvar Alterações' : 'Cadastrar no Catálogo'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Excluir Item */}
      {itemToDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-md rounded-2xl border border-[#DCE5E2] bg-white p-5 shadow-xl">
            <h3 className="text-[16px] font-bold text-[#111827]">
              Remover &ldquo;{itemToDelete.name}&rdquo;?
            </h3>
            <p className="mt-1.5 text-[12.5px] text-[#6B7280]">
              Este item deixará de ser consultado pela IA no catálogo da empresa.
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                disabled={deletingItem}
                onClick={() => setItemToDelete(null)}
                className="h-9 rounded-xl border border-[#DCE5E2] px-4 text-[12.5px] font-semibold text-[#4B5563] hover:bg-[#F3F4F6]"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={deletingItem}
                onClick={() => void confirmDeleteItem()}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#DC2626] px-4 text-[12.5px] font-semibold text-white hover:bg-[#B91C1C] disabled:opacity-60"
              >
                {deletingItem ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Trash2 className="h-3.5 w-3.5" />
                )}
                Excluir Item
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

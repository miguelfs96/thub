import { useEffect, useMemo, useState } from 'react';
import {
  Users,
  UserPlus,
  Search,
  MessageSquare,
  Kanban,
  Pencil,
  Trash2,
  Phone,
  Mail,
  Building2,
  Loader2,
  X,
  AlertCircle,
  CheckCircle2,
  Tag,
} from 'lucide-react';
import { apiFetch, getAuthToken } from '../../lib/api';

interface ContactItem {
  id: string;
  channel: 'whatsapp' | 'instagram' | 'messenger';
  external_id: string;
  name: string | null;
  phone: string | null;
  email: string | null;
  company: string | null;
  notes: string | null;
  avatar_url: string | null;
  is_group: boolean;
  tags_json: string[] | null;
  created_at: string;
  updated_at: string;
  conversation_id: string | null;
  conversation_status: string | null;
  last_message_at: string | null;
  deals_count: number;
  deals_value_cents: number;
}

interface StageOption {
  id: string;
  name: string;
}

interface ContactsViewProps {
  globalSearch?: string;
  onOpenConversation: (conversationId: string) => void;
  onNavigateToKanban: () => void;
}

function formatBRL(cents: number): string {
  return (cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

function formatPhone(phone: string | null): string {
  if (!phone) return '—';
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

function getInitials(name: string | null, phone: string | null): string {
  const src = name || phone || 'CL';
  const parts = src.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'CL';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function channelBadge(channel: string) {
  if (channel === 'instagram') {
    return { label: 'Instagram', cls: 'bg-[#FCE7F3] text-[#BE185D]' };
  }
  if (channel === 'messenger') {
    return { label: 'Messenger', cls: 'bg-[#DBEAFE] text-[#1D4ED8]' };
  }
  return { label: 'WhatsApp', cls: 'bg-[#E9F3F0] text-[#126B55]' };
}

export function ContactsView({
  globalSearch = '',
  onOpenConversation,
  onNavigateToKanban,
}: ContactsViewProps) {
  const [contacts, setContacts] = useState<ContactItem[]>([]);
  const [stages, setStages] = useState<StageOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [brokenAvatars, setBrokenAvatars] = useState<Record<string, boolean>>({});

  // Filtros
  const [localSearch, setLocalSearch] = useState('');
  const [tabType, setTabType] = useState<'personal' | 'groups' | 'all'>('personal');
  const [channelFilter, setChannelFilter] = useState<string>('all');

  // Modal Criar / Editar Contato
  const [modalOpen, setModalOpen] = useState(false);
  const [editingContact, setEditingContact] = useState<ContactItem | null>(null);
  const [formName, setFormName] = useState('');
  const [formPhone, setFormPhone] = useState('');
  const [formEmail, setFormEmail] = useState('');
  const [formCompany, setFormCompany] = useState('');
  const [formChannel, setFormChannel] = useState<'whatsapp' | 'instagram' | 'messenger'>(
    'whatsapp'
  );
  const [formTags, setFormTags] = useState('');
  const [formNotes, setFormNotes] = useState('');
  const [savingContact, setSavingContact] = useState(false);

  // Modal Excluir Contato
  const [contactToDelete, setContactToDelete] = useState<ContactItem | null>(null);
  const [deletingContact, setDeletingContact] = useState(false);

  // Ações rápidas
  const [busyChatId, setBusyChatId] = useState<string | null>(null);
  const [busyDealId, setBusyDealId] = useState<string | null>(null);

  async function loadContacts() {
    if (!getAuthToken()) {
      setLoading(false);
      return;
    }
    try {
      setErrorMsg(null);
      const [ctRes, stRes] = await Promise.all([
        apiFetch<{ contacts: ContactItem[] }>('/contacts'),
        apiFetch<{ stages: StageOption[] }>('/crm/stages').catch(() => ({ stages: [] })),
      ]);
      setContacts(ctRes.contacts ?? []);
      setStages(stRes.stages ?? []);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erro ao carregar contatos.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadContacts();
  }, []);

  const effectiveSearch = (localSearch || globalSearch).trim().toLowerCase();

  const counts = useMemo(() => {
    const personal = contacts.filter((c) => !c.is_group).length;
    const groups = contacts.filter((c) => c.is_group).length;
    const withDeals = contacts.filter((c) => (c.deals_count ?? 0) > 0).length;
    return { total: contacts.length, personal, groups, withDeals };
  }, [contacts]);

  const filteredContacts = useMemo(() => {
    return contacts.filter((ct) => {
      if (tabType === 'personal' && ct.is_group) return false;
      if (tabType === 'groups' && !ct.is_group) return false;
      if (channelFilter !== 'all' && ct.channel !== channelFilter) return false;

      if (!effectiveSearch) return true;
      const tagsText = Array.isArray(ct.tags_json) ? ct.tags_json.join(' ') : '';
      const hay = [
        ct.name,
        ct.phone,
        ct.email,
        ct.company,
        ct.notes,
        ct.external_id,
        tagsText,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return hay.includes(effectiveSearch);
    });
  }, [contacts, tabType, channelFilter, effectiveSearch]);

  function openNewContactModal() {
    setEditingContact(null);
    setFormName('');
    setFormPhone('');
    setFormEmail('');
    setFormCompany('');
    setFormChannel('whatsapp');
    setFormTags('');
    setFormNotes('');
    setModalOpen(true);
  }

  function openEditContactModal(contact: ContactItem) {
    setEditingContact(contact);
    setFormName(contact.name ?? '');
    setFormPhone(contact.phone ?? '');
    setFormEmail(contact.email ?? '');
    setFormCompany(contact.company ?? '');
    setFormChannel(contact.channel);
    setFormTags(Array.isArray(contact.tags_json) ? contact.tags_json.join(', ') : '');
    setFormNotes(contact.notes ?? '');
    setModalOpen(true);
  }

  async function handleSaveContact(e: React.FormEvent) {
    e.preventDefault();
    if (!formName.trim()) return;

    const tags = formTags
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean);

    try {
      setSavingContact(true);
      setErrorMsg(null);

      if (editingContact) {
        const res = await apiFetch<{ contact: ContactItem }>(`/contacts/${editingContact.id}`, {
          method: 'PATCH',
          body: JSON.stringify({
            name: formName.trim(),
            phone: formPhone.trim() || null,
            email: formEmail.trim() || null,
            company: formCompany.trim() || null,
            channel: formChannel,
            tags,
            notes: formNotes.trim() || null,
          }),
        });
        setContacts((prev) => prev.map((c) => (c.id === editingContact.id ? res.contact : c)));
        flashSuccess('Contato atualizado com sucesso.');
      } else {
        const res = await apiFetch<{ contact: ContactItem }>('/contacts', {
          method: 'POST',
          body: JSON.stringify({
            name: formName.trim(),
            phone: formPhone.trim() || null,
            email: formEmail.trim() || null,
            company: formCompany.trim() || null,
            channel: formChannel,
            tags,
            notes: formNotes.trim() || null,
          }),
        });
        setContacts((prev) => [res.contact, ...prev]);
        flashSuccess('Novo cliente cadastrado com sucesso.');
      }

      setModalOpen(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erro ao salvar contato.');
    } finally {
      setSavingContact(false);
    }
  }

  function flashSuccess(msg: string) {
    setSuccessMsg(msg);
    setTimeout(() => {
      setSuccessMsg((curr) => (curr === msg ? null : curr));
    }, 3500);
  }

  async function confirmDeleteContact() {
    if (!contactToDelete) return;
    try {
      setDeletingContact(true);
      setErrorMsg(null);
      await apiFetch(`/contacts/${contactToDelete.id}`, { method: 'DELETE' });
      setContacts((prev) => prev.filter((c) => c.id !== contactToDelete.id));
      setContactToDelete(null);
      flashSuccess('Contato removido.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erro ao excluir contato.');
    } finally {
      setDeletingContact(false);
    }
  }

  async function handleStartOrOpenChat(contact: ContactItem) {
    try {
      setBusyChatId(contact.id);
      setErrorMsg(null);
      const res = await apiFetch<{ conversationId: string }>(
        `/contacts/${contact.id}/conversation`,
        { method: 'POST' }
      );
      onOpenConversation(res.conversationId);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Não foi possível iniciar a conversa.');
    } finally {
      setBusyChatId(null);
    }
  }

  async function handleCreateQuickDeal(contact: ContactItem) {
    if (stages.length === 0) {
      setErrorMsg('Crie pelo menos uma etapa no módulo Funis antes de enviar o cliente ao Kanban.');
      return;
    }

    try {
      setBusyDealId(contact.id);
      setErrorMsg(null);
      const dealTitle = contact.company
        ? `${contact.name ?? contact.phone ?? 'Cliente'} — ${contact.company}`
        : (contact.name ?? formatPhone(contact.phone) ?? 'Novo Lead');

      await apiFetch('/crm/deals', {
        method: 'POST',
        body: JSON.stringify({
          stage_id: stages[0].id,
          contact_id: contact.id,
          conversation_id: contact.conversation_id,
          title: dealTitle,
          value_cents: 0,
          notes: contact.notes ?? null,
        }),
      });

      setContacts((prev) =>
        prev.map((c) =>
          c.id === contact.id ? { ...c, deals_count: (c.deals_count ?? 0) + 1 } : c
        )
      );
      flashSuccess(`Card criado na etapa "${stages[0].name}".`);
      onNavigateToKanban();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erro ao enviar contato para o funil.');
    } finally {
      setBusyDealId(null);
    }
  }

  return (
    <div className="space-y-4">
      {/* Cabeçalho */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-[22px] font-bold tracking-tight text-[#111827]">
            Contatos &amp; Clientes
          </h1>
          <p className="mt-0.5 text-[13px] text-[#6B7280]">
            Clientes capturados automaticamente pelos canais ou cadastrados manualmente na sua base.
          </p>
        </div>

        <button
          type="button"
          onClick={openNewContactModal}
          className="inline-flex h-9 items-center gap-2 rounded-xl bg-[#126B55] px-4 text-[12.5px] font-semibold text-white shadow-2xs transition-colors hover:bg-[#0E5644]"
        >
          <UserPlus className="h-4 w-4" />
          Novo Contato
        </button>
      </div>

      {/* Cards de Resumo */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-2xl border border-[#DCE5E2] bg-white p-4">
          <div className="text-[11.5px] font-semibold text-[#6B7280]">Clientes (Pessoais)</div>
          <div className="mt-1 text-[22px] font-bold text-[#111827] tabular-nums">
            {counts.personal}
          </div>
        </div>
        <div className="rounded-2xl border border-[#DCE5E2] bg-white p-4">
          <div className="text-[11.5px] font-semibold text-[#6B7280]">Com Negócio no Funil</div>
          <div className="mt-1 text-[22px] font-bold text-[#126B55] tabular-nums">
            {counts.withDeals}
          </div>
        </div>
        <div className="rounded-2xl border border-[#DCE5E2] bg-white p-4">
          <div className="text-[11.5px] font-semibold text-[#6B7280]">Grupos Sincronizados</div>
          <div className="mt-1 text-[22px] font-bold text-[#374151] tabular-nums">
            {counts.groups}
          </div>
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

      {/* Barra de Busca e Filtros */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#DCE5E2] bg-white p-3.5">
        <div className="flex items-center gap-1 rounded-xl bg-[#EFF3F1] p-1">
          <button
            type="button"
            onClick={() => setTabType('personal')}
            className={`rounded-lg px-3 py-1.5 text-[12px] font-semibold transition-colors ${
              tabType === 'personal'
                ? 'bg-white text-[#126B55] shadow-2xs'
                : 'text-[#4B5563] hover:text-[#111827]'
            }`}
          >
            Clientes ({counts.personal})
          </button>
          <button
            type="button"
            onClick={() => setTabType('groups')}
            className={`rounded-lg px-3 py-1.5 text-[12px] font-semibold transition-colors ${
              tabType === 'groups'
                ? 'bg-white text-[#126B55] shadow-2xs'
                : 'text-[#4B5563] hover:text-[#111827]'
            }`}
          >
            Grupos ({counts.groups})
          </button>
          <button
            type="button"
            onClick={() => setTabType('all')}
            className={`rounded-lg px-3 py-1.5 text-[12px] font-semibold transition-colors ${
              tabType === 'all'
                ? 'bg-white text-[#126B55] shadow-2xs'
                : 'text-[#4B5563] hover:text-[#111827]'
            }`}
          >
            Todos ({counts.total})
          </button>
        </div>

        <div className="flex flex-1 flex-wrap items-center justify-end gap-2.5">
          <div className="relative min-w-[220px] flex-1 sm:max-w-xs">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[#9CA3AF]" />
            <input
              type="text"
              value={localSearch}
              onChange={(e) => setLocalSearch(e.target.value)}
              placeholder="Buscar por nome, telefone, empresa, tag..."
              className="h-9 w-full rounded-xl border border-[#E5E7EB] bg-[#F6F8F7] pr-3 pl-8 text-[12.5px]"
            />
          </div>

          <select
            value={channelFilter}
            onChange={(e) => setChannelFilter(e.target.value)}
            className="h-9 rounded-xl border border-[#E5E7EB] bg-[#F6F8F7] px-3 text-[12.5px] text-[#374151]"
          >
            <option value="all">Todos os canais</option>
            <option value="whatsapp">WhatsApp</option>
            <option value="instagram">Instagram</option>
            <option value="messenger">Messenger</option>
          </select>
        </div>
      </div>

      {/* Lista / Tabela de Contatos */}
      <div className="overflow-hidden rounded-2xl border border-[#DCE5E2] bg-white">
        {loading ? (
          <div className="flex items-center justify-center p-12 text-[13px] text-[#6B7280]">
            <Loader2 className="mr-2 h-4 w-4 animate-spin text-[#126B55]" />
            Carregando contatos...
          </div>
        ) : filteredContacts.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-2 p-12 text-center">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#E9F3F0] text-[#126B55]">
              <Users className="h-5 w-5" />
            </div>
            <div className="text-[14px] font-semibold text-[#111827]">
              Nenhum contato encontrado
            </div>
            <p className="max-w-sm text-[12.5px] text-[#6B7280]">
              Os clientes que enviarem mensagem no WhatsApp aparecerão aqui automaticamente, ou você
              pode cadastrar um novo contato agora.
            </p>
            <button
              type="button"
              onClick={openNewContactModal}
              className="mt-2 inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#126B55] px-4 text-[12.5px] font-semibold text-white hover:bg-[#0E5644]"
            >
              <UserPlus className="h-4 w-4" /> Adicionar Contato
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-[#EEF2F0] bg-[#F8FAF9] text-[11px] font-semibold tracking-wider text-[#6B7280] uppercase">
                  <th className="px-4 py-3">Cliente</th>
                  <th className="px-4 py-3">Contato</th>
                  <th className="px-4 py-3">Canal &amp; Tags</th>
                  <th className="px-4 py-3">Funil CRM</th>
                  <th className="px-4 py-3 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEF2F0] text-[13px]">
                {filteredContacts.map((ct) => {
                  const badge = channelBadge(ct.channel);
                  const tags = Array.isArray(ct.tags_json) ? ct.tags_json : [];
                  const showAvatar = Boolean(ct.avatar_url) && !brokenAvatars[ct.id];

                  return (
                    <tr key={ct.id} className="transition-colors hover:bg-[#F9FBFA]">
                      {/* Cliente */}
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-3">
                          {showAvatar ? (
                            <img
                              src={ct.avatar_url!}
                              alt={ct.name ?? 'Contato'}
                              onError={() =>
                                setBrokenAvatars((prev) => ({ ...prev, [ct.id]: true }))
                              }
                              className="h-9 w-9 shrink-0 rounded-full object-cover ring-1 ring-[#D6EAE3]"
                            />
                          ) : (
                            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#D6EAE3] text-[12px] font-bold text-[#126B55]">
                              {getInitials(ct.name, ct.phone)}
                            </div>
                          )}

                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 font-semibold text-[#111827]">
                              <span className="truncate">
                                {ct.name || formatPhone(ct.phone) || ct.external_id}
                              </span>
                              {ct.is_group && (
                                <span className="rounded bg-[#EFF3F1] px-1.5 py-0.5 text-[10px] font-semibold text-[#4B5563]">
                                  Grupo
                                </span>
                              )}
                            </div>
                            {ct.company && (
                              <div className="mt-0.5 flex items-center gap-1 text-[11.5px] text-[#6B7280]">
                                <Building2 className="h-3 w-3 shrink-0" />
                                <span className="truncate">{ct.company}</span>
                              </div>
                            )}
                            {ct.notes && (
                              <div className="mt-0.5 max-w-xs truncate text-[11px] text-[#9CA3AF]">
                                {ct.notes}
                              </div>
                            )}
                          </div>
                        </div>
                      </td>

                      {/* Telefone & Email */}
                      <td className="px-4 py-3">
                        <div className="space-y-0.5 text-[12px] text-[#374151]">
                          <div className="flex items-center gap-1.5 tabular-nums">
                            <Phone className="h-3.5 w-3.5 shrink-0 text-[#126B55]" />
                            <span>{formatPhone(ct.phone)}</span>
                          </div>
                          {ct.email && (
                            <div className="flex items-center gap-1.5 text-[#6B7280]">
                              <Mail className="h-3.5 w-3.5 shrink-0" />
                              <span className="truncate">{ct.email}</span>
                            </div>
                          )}
                        </div>
                      </td>

                      {/* Canal & Tags */}
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`rounded-md px-2 py-0.5 text-[11px] font-semibold ${badge.cls}`}
                          >
                            {badge.label}
                          </span>
                          {tags.slice(0, 3).map((t) => (
                            <span
                              key={t}
                              className="inline-flex items-center gap-0.5 rounded-full bg-[#EFF3F1] px-2 py-0.5 text-[10.5px] font-medium text-[#374151]"
                            >
                              <Tag className="h-2.5 w-2.5 text-[#6B7280]" />
                              {t}
                            </span>
                          ))}
                          {tags.length > 3 && (
                            <span className="text-[11px] text-[#6B7280]">+{tags.length - 3}</span>
                          )}
                        </div>
                      </td>

                      {/* Funil CRM */}
                      <td className="px-4 py-3">
                        {ct.deals_count > 0 ? (
                          <div>
                            <span className="rounded-lg bg-[#E9F3F0] px-2 py-0.5 text-[11.5px] font-bold text-[#126B55] tabular-nums">
                              {ct.deals_count} card(s) • {formatBRL(ct.deals_value_cents)}
                            </span>
                          </div>
                        ) : (
                          <span className="text-[12px] text-[#9CA3AF]">Sem negócio</span>
                        )}
                      </td>

                      {/* Ações */}
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            disabled={busyChatId === ct.id}
                            onClick={() => void handleStartOrOpenChat(ct)}
                            title="Abrir ou iniciar conversa no Inbox"
                            className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#DCE5E2] bg-[#F6F8F7] px-2.5 text-[11.5px] font-semibold text-[#126B55] transition-colors hover:bg-[#E9F3F0] disabled:opacity-50"
                          >
                            {busyChatId === ct.id ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <MessageSquare className="h-3.5 w-3.5" />
                            )}
                            Chat
                          </button>

                          {!ct.is_group && (
                            <button
                              type="button"
                              disabled={busyDealId === ct.id}
                              onClick={() => void handleCreateQuickDeal(ct)}
                              title="Criar oportunidade deste cliente no Funil Kanban"
                              className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#DCE5E2] bg-white px-2.5 text-[11.5px] font-semibold text-[#374151] transition-colors hover:border-[#126B55]/40 hover:text-[#126B55] disabled:opacity-50"
                            >
                              {busyDealId === ct.id ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              ) : (
                                <Kanban className="h-3.5 w-3.5" />
                              )}
                              + Funil
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => openEditContactModal(ct)}
                            title="Editar contato"
                            className="rounded-lg p-1.5 text-[#6B7280] hover:bg-[#F3F4F6] hover:text-[#126B55]"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>

                          <button
                            type="button"
                            onClick={() => setContactToDelete(ct)}
                            title="Excluir contato"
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

      {/* Modal: Criar / Editar Contato */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-lg rounded-2xl border border-[#DCE5E2] bg-white p-5 shadow-xl">
            <div className="flex items-center justify-between">
              <h3 className="text-[16px] font-bold text-[#111827]">
                {editingContact ? 'Editar Contato' : 'Novo Contato / Cliente'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-lg p-1 text-[#6B7280] hover:bg-[#F3F4F6]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={(e) => void handleSaveContact(e)} className="mt-4 space-y-3">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-[12px] font-semibold text-[#374151]">
                    Nome completo *
                  </label>
                  <input
                    type="text"
                    value={formName}
                    onChange={(e) => setFormName(e.target.value)}
                    placeholder="Ex.: Maria Oliveira"
                    className="h-9 w-full rounded-xl border border-[#DCE5E2] px-3 text-[13px]"
                    required
                  />
                </div>

                <div>
                  <label className="mb-1 block text-[12px] font-semibold text-[#374151]">
                    Telefone / WhatsApp (com DDI ou DDD)
                  </label>
                  <input
                    type="text"
                    value={formPhone}
                    onChange={(e) => setFormPhone(e.target.value)}
                    placeholder="Ex.: 5511999998888"
                    className="h-9 w-full rounded-xl border border-[#DCE5E2] px-3 text-[13px]"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-[12px] font-semibold text-[#374151]">
                    Canal principal
                  </label>
                  <select
                    value={formChannel}
                    onChange={(e) =>
                      setFormChannel(e.target.value as 'whatsapp' | 'instagram' | 'messenger')
                    }
                    className="h-9 w-full rounded-xl border border-[#DCE5E2] bg-white px-3 text-[13px]"
                  >
                    <option value="whatsapp">WhatsApp</option>
                    <option value="instagram">Instagram</option>
                    <option value="messenger">Messenger</option>
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-[12px] font-semibold text-[#374151]">
                    E-mail
                  </label>
                  <input
                    type="email"
                    value={formEmail}
                    onChange={(e) => setFormEmail(e.target.value)}
                    placeholder="cliente@empresa.com.br"
                    className="h-9 w-full rounded-xl border border-[#DCE5E2] px-3 text-[13px]"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-[12px] font-semibold text-[#374151]">
                    Empresa
                  </label>
                  <input
                    type="text"
                    value={formCompany}
                    onChange={(e) => setFormCompany(e.target.value)}
                    placeholder="Ex.: Burger da Praça"
                    className="h-9 w-full rounded-xl border border-[#DCE5E2] px-3 text-[13px]"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="mb-1 block text-[12px] font-semibold text-[#374151]">
                    Tags (separadas por vírgula)
                  </label>
                  <input
                    type="text"
                    value={formTags}
                    onChange={(e) => setFormTags(e.target.value)}
                    placeholder="Ex.: vip, plano-anual, restaurante"
                    className="h-9 w-full rounded-xl border border-[#DCE5E2] px-3 text-[13px]"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="mb-1 block text-[12px] font-semibold text-[#374151]">
                    Observações do cliente
                  </label>
                  <textarea
                    rows={3}
                    value={formNotes}
                    onChange={(e) => setFormNotes(e.target.value)}
                    placeholder="Anotações comerciais, histórico ou preferências deste cliente..."
                    className="w-full rounded-xl border border-[#DCE5E2] p-2.5 text-[13px]"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="h-9 rounded-xl border border-[#DCE5E2] px-4 text-[12.5px] font-semibold text-[#4B5563] hover:bg-[#F3F4F6]"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={savingContact}
                  className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#126B55] px-4 text-[12.5px] font-semibold text-white hover:bg-[#0E5644] disabled:opacity-60"
                >
                  {savingContact && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  {editingContact ? 'Salvar Alterações' : 'Cadastrar Contato'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Confirmar Exclusão de Contato */}
      {contactToDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-md rounded-2xl border border-[#DCE5E2] bg-white p-5 shadow-xl">
            <h3 className="text-[16px] font-bold text-[#111827]">
              Excluir contato &ldquo;{contactToDelete.name || formatPhone(contactToDelete.phone)}&rdquo;?
            </h3>
            <p className="mt-1.5 text-[12.5px] text-[#6B7280]">
              Esta ação removerá o contato e o histórico de conversas vinculado a ele. Deseja
              continuar?
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                disabled={deletingContact}
                onClick={() => setContactToDelete(null)}
                className="h-9 rounded-xl border border-[#DCE5E2] px-4 text-[12.5px] font-semibold text-[#4B5563] hover:bg-[#F3F4F6]"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={deletingContact}
                onClick={() => void confirmDeleteContact()}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#DC2626] px-4 text-[12.5px] font-semibold text-white hover:bg-[#B91C1C] disabled:opacity-60"
              >
                {deletingContact ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Trash2 className="h-3.5 w-3.5" />
                )}
                Excluir Contato
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

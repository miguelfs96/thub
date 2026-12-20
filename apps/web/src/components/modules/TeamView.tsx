import { useEffect, useState } from 'react';
import { Users, Plus, Shield, Trash2, Layers, UserPlus, X, Loader2 } from 'lucide-react';
import { apiFetch, getAuthToken } from '../../lib/api';

interface TeamMember {
  id: string;
  name: string;
  email: string;
  role: 'ADMIN' | 'AGENT';
  is_active: boolean;
}

interface QueueItem {
  id: string;
  name: string;
  description: string | null;
  members: Array<{ id: string; name: string; role: string }>;
}

export function TeamView() {
  const [tab, setTab] = useState<'queues' | 'users'>('queues');
  const [members, setMembers] = useState<TeamMember[]>([]);
  const [queues, setQueues] = useState<QueueItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Novo atendente
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<'ADMIN' | 'AGENT'>('AGENT');

  // Novo Time/Fila
  const [queueName, setQueueName] = useState('');
  const [queueDesc, setQueueDesc] = useState('');
  const [memberPick, setMemberPick] = useState<Record<string, string>>({});

  async function loadAll() {
    if (!getAuthToken()) {
      setLoading(false);
      return;
    }
    try {
      const [uRes, qRes] = await Promise.all([
        apiFetch<{ users: TeamMember[] }>('/users'),
        apiFetch<{ queues: QueueItem[] }>('/queues'),
      ]);
      setMembers(uRes.users ?? []);
      setQueues(qRes.queues ?? []);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erro ao carregar equipe.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadAll();
  }, []);

  async function handleAddUser(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim() || !email.trim() || password.length < 6) {
      setErrorMsg('Informe nome, e-mail válido e senha com no mínimo 6 caracteres.');
      return;
    }
    setErrorMsg(null);
    try {
      const res = await apiFetch<{ user: TeamMember }>('/users', {
        method: 'POST',
        body: JSON.stringify({
          name: name.trim(),
          email: email.trim().toLowerCase(),
          password,
          role,
        }),
      });
      setMembers((prev) => [res.user, ...prev]);
      setName('');
      setEmail('');
      setPassword('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erro ao criar atendente.');
    }
  }

  async function handleDeleteUser(id: string) {
    setErrorMsg(null);
    try {
      await apiFetch(`/users/${id}`, { method: 'DELETE' });
      setMembers((prev) => prev.filter((m) => m.id !== id));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erro ao remover atendente.');
    }
  }

  async function handleCreateQueue(e: React.FormEvent) {
    e.preventDefault();
    if (!queueName.trim()) return;
    setErrorMsg(null);
    try {
      const res = await apiFetch<{ queue: Omit<QueueItem, 'members'> }>('/queues', {
        method: 'POST',
        body: JSON.stringify({
          name: queueName.trim(),
          description: queueDesc.trim() || undefined,
        }),
      });
      setQueues((prev) => [...prev, { ...res.queue, members: [] }]);
      setQueueName('');
      setQueueDesc('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erro ao criar time/fila.');
    }
  }

  async function handleDeleteQueue(id: string) {
    setErrorMsg(null);
    try {
      await apiFetch(`/queues/${id}`, { method: 'DELETE' });
      setQueues((prev) => prev.filter((q) => q.id !== id));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erro ao excluir time/fila.');
    }
  }

  async function handleAddMemberToQueue(queueId: string) {
    const userId = memberPick[queueId];
    if (!userId) return;
    try {
      await apiFetch(`/queues/${queueId}/members`, {
        method: 'POST',
        body: JSON.stringify({ userId }),
      });
      const userObj = members.find((m) => m.id === userId);
      if (userObj) {
        setQueues((prev) =>
          prev.map((q) =>
            q.id === queueId && !q.members.some((m) => m.id === userId)
              ? { ...q, members: [...q.members, { id: userObj.id, name: userObj.name, role: userObj.role }] }
              : q
          )
        );
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erro ao vincular membro.');
    }
  }

  async function handleRemoveMemberFromQueue(queueId: string, userId: string) {
    try {
      await apiFetch(`/queues/${queueId}/members/${userId}`, { method: 'DELETE' });
      setQueues((prev) =>
        prev.map((q) =>
          q.id === queueId ? { ...q, members: q.members.filter((m) => m.id !== userId) } : q
        )
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erro ao remover membro.');
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-[22px] font-bold tracking-tight text-[#111827]">
            Times, Filas &amp; Atendentes
          </h1>
          <p className="mt-0.5 text-[13px] text-[#6B7280]">
            Crie times/filas de atendimento, vincule atendentes e gerencie permissões (ADMIN / AGENT).
          </p>
        </div>

        <div className="flex items-center gap-1 rounded-xl border border-[#DCE5E2] bg-white p-1">
          <button
            type="button"
            onClick={() => setTab('queues')}
            className={`rounded-lg px-3.5 py-1.5 text-[12.5px] font-semibold transition-colors ${
              tab === 'queues' ? 'bg-[#126B55] text-white' : 'text-[#6B7280] hover:text-[#111827]'
            }`}
          >
            Times &amp; Filas ({queues.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('users')}
            className={`rounded-lg px-3.5 py-1.5 text-[12.5px] font-semibold transition-colors ${
              tab === 'users' ? 'bg-[#126B55] text-white' : 'text-[#6B7280] hover:text-[#111827]'
            }`}
          >
            Atendentes ({members.length})
          </button>
        </div>
      </div>

      {errorMsg && (
        <div className="rounded-2xl border border-[#FECACA] bg-[#FEF2F2] px-4 py-2.5 text-[12.5px] font-medium text-[#DC2626]">
          {errorMsg}
        </div>
      )}

      {loading ? (
        <div className="flex items-center justify-center rounded-2xl border border-[#DCE5E2] bg-white p-10 text-[13px] text-[#6B7280]">
          <Loader2 className="mr-2 h-4 w-4 animate-spin text-[#126B55]" /> Carregando equipe...
        </div>
      ) : tab === 'queues' ? (
        <div className="space-y-4">
          <form
            onSubmit={(e) => void handleCreateQueue(e)}
            className="flex flex-wrap items-center gap-2.5 rounded-2xl border border-[#DCE5E2] bg-white p-4"
          >
            <input
              type="text"
              value={queueName}
              onChange={(e) => setQueueName(e.target.value)}
              placeholder="Nome do Time / Fila (ex.: Comercial B2B)"
              className="h-9 flex-1 min-w-[200px] rounded-xl border border-[#E5E7EB] bg-[#F6F8F7] px-3 text-[12.5px]"
            />
            <input
              type="text"
              value={queueDesc}
              onChange={(e) => setQueueDesc(e.target.value)}
              placeholder="Descrição do setor (opcional)"
              className="h-9 flex-1 min-w-[200px] rounded-xl border border-[#E5E7EB] bg-[#F6F8F7] px-3 text-[12.5px]"
            />
            <button
              type="submit"
              className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#126B55] px-4 text-[12.5px] font-semibold text-white hover:bg-[#0E5644]"
            >
              <Plus className="h-4 w-4" /> Criar Time / Fila
            </button>
          </form>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {queues.map((q) => (
              <div
                key={q.id}
                className="flex flex-col justify-between rounded-2xl border border-[#DCE5E2] bg-white p-5"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#E9F3F0] text-[#126B55]">
                        <Layers className="h-4 w-4" />
                      </span>
                      <div>
                        <h3 className="text-[15px] font-bold text-[#111827]">{q.name}</h3>
                        <p className="text-[12px] text-[#6B7280]">{q.description || 'Sem descrição'}</p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => void handleDeleteQueue(q.id)}
                      title="Excluir time/fila"
                      className="rounded-lg p-1.5 text-[#9CA3AF] hover:bg-[#FEE2E2] hover:text-[#DC2626]"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>

                  <div className="mt-4">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-[#9CA3AF]">
                      Membros do Time ({q.members.length})
                    </div>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {q.members.length === 0 ? (
                        <span className="text-[12px] text-[#9CA3AF]">Nenhum membro vinculado.</span>
                      ) : (
                        q.members.map((m) => (
                          <span
                            key={m.id}
                            className="inline-flex items-center gap-1 rounded-full bg-[#E9F3F0] px-2.5 py-1 text-[11.5px] font-semibold text-[#126B55]"
                          >
                            {m.name}
                            <button
                              type="button"
                              onClick={() => void handleRemoveMemberFromQueue(q.id, m.id)}
                              className="hover:text-[#DC2626]"
                            >
                              <X className="h-3 w-3" />
                            </button>
                          </span>
                        ))
                      )}
                    </div>
                  </div>
                </div>

                <div className="mt-4 flex items-center gap-2 border-t border-[#F1F3F6] pt-3">
                  <select
                    value={memberPick[q.id] ?? ''}
                    onChange={(e) => setMemberPick((prev) => ({ ...prev, [q.id]: e.target.value }))}
                    className="h-8 flex-1 rounded-xl border border-[#E5E7EB] bg-[#F6F8F7] px-2.5 text-[12px]"
                  >
                    <option value="">Selecionar atendente...</option>
                    {members.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name} ({m.role})
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => void handleAddMemberToQueue(q.id)}
                    className="inline-flex h-8 items-center gap-1 rounded-xl bg-[#E9F3F0] px-3 text-[12px] font-semibold text-[#126B55] hover:bg-[#D6EAE3]"
                  >
                    <UserPlus className="h-3.5 w-3.5" /> Vincular
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <form
            onSubmit={(e) => void handleAddUser(e)}
            className="grid grid-cols-1 gap-2.5 rounded-2xl border border-[#DCE5E2] bg-white p-4 sm:grid-cols-12"
          >
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Nome do atendente"
              className="h-9 rounded-xl border border-[#E5E7EB] bg-[#F6F8F7] px-3 text-[12.5px] sm:col-span-3"
            />
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="email@empresa.com"
              className="h-9 rounded-xl border border-[#E5E7EB] bg-[#F6F8F7] px-3 text-[12.5px] sm:col-span-3"
            />
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Senha (mín. 6 chars)"
              className="h-9 rounded-xl border border-[#E5E7EB] bg-[#F6F8F7] px-3 text-[12.5px] sm:col-span-2"
            />
            <select
              value={role}
              onChange={(e) => setRole(e.target.value as 'ADMIN' | 'AGENT')}
              className="h-9 rounded-xl border border-[#E5E7EB] bg-[#F6F8F7] px-3 text-[12.5px] sm:col-span-2"
            >
              <option value="AGENT">AGENT</option>
              <option value="ADMIN">ADMIN</option>
            </select>
            <button
              type="submit"
              className="inline-flex h-9 items-center justify-center gap-1.5 rounded-xl bg-[#126B55] px-4 text-[12.5px] font-semibold text-white hover:bg-[#0E5644] sm:col-span-2"
            >
              <Plus className="h-4 w-4" /> Criar
            </button>
          </form>

          <div className="overflow-hidden rounded-2xl border border-[#DCE5E2] bg-white">
            <table className="w-full border-collapse text-left text-[13px]">
              <thead>
                <tr className="border-b border-[#F1F3F6] bg-[#F6F8F7] text-[12px] font-semibold text-[#6B7280]">
                  <th className="px-5 py-3">Atendente</th>
                  <th className="px-5 py-3">Papel</th>
                  <th className="px-5 py-3">Status</th>
                  <th className="px-5 py-3 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F3F4F6]">
                {members.map((m) => (
                  <tr key={m.id} className="hover:bg-[#F9FAFB]">
                    <td className="px-5 py-3.5">
                      <div className="flex items-center gap-2.5">
                        <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#E9F3F0] text-[11.5px] font-bold text-[#126B55]">
                          <Users className="h-4 w-4" />
                        </span>
                        <div>
                          <div className="font-semibold text-[#111827]">{m.name}</div>
                          <div className="text-[11.5px] text-[#6B7280]">{m.email}</div>
                        </div>
                      </div>
                    </td>
                    <td className="px-5 py-3.5">
                      <span className="inline-flex items-center gap-1 rounded-full bg-[#E9F3F0] px-2.5 py-0.5 text-[11px] font-semibold text-[#126B55]">
                        <Shield className="h-3 w-3" /> {m.role}
                      </span>
                    </td>
                    <td className="px-5 py-3.5 font-semibold text-[#16A34A]">
                      {m.is_active ? '● Ativo' : '○ Inativo'}
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      <button
                        type="button"
                        onClick={() => void handleDeleteUser(m.id)}
                        title="Excluir atendente"
                        className="rounded-lg p-1.5 text-[#9CA3AF] hover:bg-[#FEE2E2] hover:text-[#DC2626]"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

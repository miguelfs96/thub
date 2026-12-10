import { useState } from 'react';
import { Users, Plus, Shield } from 'lucide-react';

interface TeamMember {
  id: string;
  name: string;
  email: string;
  role: 'ADMIN' | 'AGENT';
  queues: string[];
  is_active: boolean;
}

const INITIAL_TEAM: TeamMember[] = [
  {
    id: 'u-1',
    name: 'Davis Levin',
    email: 'admin@omnihub.local',
    role: 'ADMIN',
    queues: ['Triagem', 'Comercial', 'Suporte Técnico'],
    is_active: true,
  },
  {
    id: 'u-2',
    name: 'Marina Silva',
    email: 'marina@omnihub.local',
    role: 'AGENT',
    queues: ['Comercial', 'Pós-venda'],
    is_active: true,
  },
];

export function TeamView() {
  const [members, setMembers] = useState<TeamMember[]>(INITIAL_TEAM);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<'ADMIN' | 'AGENT'>('AGENT');

  function handleAdd(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim() || !email.trim()) return;
    setMembers((prev) => [
      ...prev,
      {
        id: `u-${Date.now()}`,
        name: name.trim(),
        email: email.trim().toLowerCase(),
        role,
        queues: ['Triagem'],
        is_active: true,
      },
    ]);
    setName('');
    setEmail('');
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-[22px] font-bold tracking-tight text-[#111827]">
          Atendentes &amp; Filas
        </h1>
        <p className="mt-0.5 text-[13px] text-[#6B7280]">
          Gerencie usuários (ADMIN / AGENT) e setores de atendimento.
        </p>
      </div>

      <form
        onSubmit={handleAdd}
        className="flex flex-wrap items-center gap-2.5 rounded-2xl border border-[#ECEEF2] bg-white p-4"
      >
        <input
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Nome do atendente"
          className="h-9 flex-1 min-w-[160px] rounded-xl border border-[#E5E7EB] bg-[#F8F9FB] px-3 text-[12.5px]"
        />
        <input
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="email@empresa.com"
          className="h-9 flex-1 min-w-[180px] rounded-xl border border-[#E5E7EB] bg-[#F8F9FB] px-3 text-[12.5px]"
        />
        <select
          value={role}
          onChange={(e) => setRole(e.target.value as 'ADMIN' | 'AGENT')}
          className="h-9 rounded-xl border border-[#E5E7EB] bg-[#F8F9FB] px-3 text-[12.5px]"
        >
          <option value="AGENT">AGENT</option>
          <option value="ADMIN">ADMIN</option>
        </select>
        <button
          type="submit"
          className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#4F6BFF] px-4 text-[12.5px] font-semibold text-white hover:bg-[#3E58E6]"
        >
          <Plus className="h-4 w-4" /> Convidar
        </button>
      </form>

      <div className="overflow-hidden rounded-2xl border border-[#ECEEF2] bg-white">
        <table className="w-full border-collapse text-left text-[13px]">
          <thead>
            <tr className="border-b border-[#F1F3F6] bg-[#F8F9FB] text-[12px] font-semibold text-[#6B7280]">
              <th className="px-5 py-3">Atendente</th>
              <th className="px-5 py-3">Papel</th>
              <th className="px-5 py-3">Filas</th>
              <th className="px-5 py-3 text-right">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#F3F4F6]">
            {members.map((m) => (
              <tr key={m.id}>
                <td className="px-5 py-3.5">
                  <div className="flex items-center gap-2.5">
                    <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#EEF2FF] text-[11.5px] font-bold text-[#4F6BFF]">
                      <Users className="h-4 w-4" />
                    </span>
                    <div>
                      <div className="font-semibold text-[#111827]">{m.name}</div>
                      <div className="text-[11.5px] text-[#6B7280]">{m.email}</div>
                    </div>
                  </div>
                </td>
                <td className="px-5 py-3.5">
                  <span className="inline-flex items-center gap-1 rounded-full bg-[#EEF2FF] px-2.5 py-0.5 text-[11px] font-semibold text-[#4F6BFF]">
                    <Shield className="h-3 w-3" /> {m.role}
                  </span>
                </td>
                <td className="px-5 py-3.5 text-[#4B5563]">{m.queues.join(', ')}</td>
                <td className="px-5 py-3.5 text-right font-semibold text-[#16A34A]">
                  ● Ativo
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

import { useEffect, useMemo, useState } from 'react';
import {
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  Plus,
  CheckCircle2,
  Trash2,
  Loader2,
  X,
  Clock,
  Settings,
  Pencil,
} from 'lucide-react';
import { apiFetch, getAuthToken } from '../../lib/api';

interface TaskItem {
  id: string;
  title: string;
  task_type: 'follow_up' | 'meeting' | 'call' | 'task';
  due_at: string | null;
  status: 'pending' | 'done';
  contact_name: string | null;
  assigned_user_id: string | null;
  assigned_user_name: string | null;
}

interface TeamUser {
  id: string;
  name: string;
  role: string;
}

type ViewMode = 'day' | 'week' | 'month';
type StatusFilter = 'pending' | 'done' | 'all';

const TYPE_LABEL: Record<TaskItem['task_type'], string> = {
  follow_up: 'Retorno',
  meeting: 'Reunião',
  call: 'Ligação',
  task: 'Tarefa',
};

const MEMBER_COLORS = [
  'bg-[#126B55] text-white',
  'bg-[#0EA5E9] text-white',
  'bg-[#10B981] text-white',
  'bg-[#8B5CF6] text-white',
  'bg-[#F59E0B] text-white',
];

const WEEKDAYS_SHORT = ['DOM', 'SEG', 'TER', 'QUA', 'QUI', 'SEX', 'SAB'];
const HOURS = [8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19];

function getInitials(name: string): string {
  return name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0].toUpperCase())
    .join('');
}

function toDateKey(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function startOfWeek(d: Date): Date {
  const copy = new Date(d);
  copy.setHours(0, 0, 0, 0);
  copy.setDate(copy.getDate() - copy.getDay());
  return copy;
}

interface AppointmentItem {
  id: string;
  title: string;
  starts_at: string;
  ends_at: string;
  status: 'scheduled' | 'rescheduled' | 'cancelled' | 'completed';
  contact_name: string | null;
  contact_phone: string | null;
  created_by: 'ai' | 'human' | 'api';
}

function appointmentToTask(a: AppointmentItem): TaskItem {
  return {
    id: `appt:${a.id}`,
    title: a.status === 'rescheduled' ? `${a.title} (Reagendado)` : a.title,
    task_type: 'meeting',
    due_at: a.starts_at,
    status: a.status === 'completed' ? 'done' : 'pending',
    contact_name: a.contact_name ?? a.contact_phone ?? null,
    assigned_user_id: null,
    assigned_user_name: a.created_by === 'ai' ? 'Agenda IA' : 'Agenda',
  };
}

interface AppointmentTypeItem {
  id: string;
  name: string;
  duration_minutes: number;
  color: string;
}

export function TasksView() {
  const [tasks, setTasks] = useState<TaskItem[]>([]);
  const [team, setTeam] = useState<TeamUser[]>([]);
  const [appointmentTypes, setAppointmentTypes] = useState<AppointmentTypeItem[]>([]);
  const [loading, setLoading] = useState(true);

  const [showTypesModal, setShowTypesModal] = useState(false);
  const [editingTypeId, setEditingTypeId] = useState<string | null>(null);
  const [typeName, setTypeName] = useState('');
  const [typeDuration, setTypeDuration] = useState(30);
  const [typeColor, setTypeColor] = useState('#126B55');
  const [typeError, setTypeError] = useState<string | null>(null);

  const [confirmDelete, setConfirmDelete] = useState<{
    kind: 'task' | 'type';
    id: string;
    label: string;
  } | null>(null);

  const [viewMode, setViewMode] = useState<ViewMode>('month');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('pending');
  const [selectedMemberId, setSelectedMemberId] = useState<string>('ALL');
  const [cursorDate, setCursorDate] = useState<Date>(() => new Date());

  // Formulário de novo agendamento / remarcar
  const [showModal, setShowModal] = useState(false);
  const [editingTaskId, setEditingTaskId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [taskType, setTaskType] = useState<TaskItem['task_type']>('meeting');
  const [dueAt, setDueAt] = useState('');
  const [assignedUserId, setAssignedUserId] = useState('');

  useEffect(() => {
    if (!getAuthToken()) {
      setLoading(false);
      return;
    }
    Promise.all([
      apiFetch<{ tasks: TaskItem[] }>('/crm/tasks'),
      apiFetch<{ appointments: AppointmentItem[] }>('/appointments').catch(() => ({ appointments: [] })),
      apiFetch<{ types: AppointmentTypeItem[] }>('/appointments/types').catch(() => ({ types: [] })),
      apiFetch<{ users: TeamUser[] }>('/users'),
    ])
      .then(([tRes, aRes, typeRes, uRes]) => {
        const apptItems = (aRes.appointments ?? [])
          .filter((a) => a.status !== 'cancelled')
          .map(appointmentToTask);
        setTasks([...apptItems, ...(tRes.tasks ?? [])]);
        setAppointmentTypes(typeRes.types ?? []);
        const users = uRes.users ?? [];
        setTeam(users);
        if (users.length > 0 && !assignedUserId) {
          setAssignedUserId(users[0].id);
        }
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const memberColorMap = useMemo(() => {
    const map = new Map<string, string>();
    team.forEach((u, idx) => {
      map.set(u.id, MEMBER_COLORS[idx % MEMBER_COLORS.length]);
    });
    return map;
  }, [team]);

  const teamTasks = useMemo(() => {
    return tasks.filter((t) =>
      selectedMemberId === 'ALL' ? true : t.assigned_user_id === selectedMemberId
    );
  }, [tasks, selectedMemberId]);

  const listTasks = useMemo(() => {
    return teamTasks.filter((t) => (statusFilter === 'all' ? true : t.status === statusFilter));
  }, [teamTasks, statusFilter]);

  const tasksByDay = useMemo(() => {
    const map = new Map<string, TaskItem[]>();
    for (const t of teamTasks) {
      if (!t.due_at) continue;
      const key = toDateKey(new Date(t.due_at));
      const arr = map.get(key) ?? [];
      arr.push(t);
      map.set(key, arr);
    }
    return map;
  }, [teamTasks]);

  function openNewModal(prefillDate?: Date, prefillHour?: number) {
    setEditingTaskId(null);
    setTitle('');
    setTaskType('meeting');
    if (prefillDate) {
      const d = new Date(prefillDate);
      d.setHours(prefillHour ?? 9, 0, 0, 0);
      const localIso = new Date(d.getTime() - d.getTimezoneOffset() * 60000)
        .toISOString()
        .slice(0, 16);
      setDueAt(localIso);
    } else {
      setDueAt('');
    }
    setShowModal(true);
  }

  function openRescheduleModal(task: TaskItem) {
    setEditingTaskId(task.id);
    setTitle(task.title);
    setTaskType(task.task_type);
    setAssignedUserId(task.assigned_user_id ?? team[0]?.id ?? '');
    if (task.due_at) {
      const d = new Date(task.due_at);
      const localIso = new Date(d.getTime() - d.getTimezoneOffset() * 60000)
        .toISOString()
        .slice(0, 16);
      setDueAt(localIso);
    } else {
      setDueAt('');
    }
    setShowModal(true);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim()) return;
    const dueIso = dueAt ? new Date(dueAt).toISOString() : null;
    const memberObj = team.find((u) => u.id === assignedUserId);

    if (editingTaskId?.startsWith('appt:')) {
      const apptId = editingTaskId.slice(5);
      const res = await apiFetch<{ appointment: AppointmentItem }>(`/appointments/${apptId}`, {
        method: 'PATCH',
        body: JSON.stringify({
          title: title.trim().replace(/\s*\(Reagendado\)$/i, ''),
          ...(dueIso ? { starts_at: dueIso } : {}),
        }),
      });
      setTasks((prev) =>
        prev.map((t) => (t.id === editingTaskId ? appointmentToTask(res.appointment) : t))
      );
    } else if (editingTaskId) {
      const res = await apiFetch<{ task: TaskItem }>(`/crm/tasks/${editingTaskId}`, {
        method: 'PATCH',
        body: JSON.stringify({
          title: title.trim(),
          due_at: dueIso,
          assigned_user_id: assignedUserId || null,
        }),
      });
      setTasks((prev) =>
        prev.map((t) =>
          t.id === editingTaskId
            ? { ...t, ...res.task, assigned_user_name: memberObj?.name ?? t.assigned_user_name }
            : t
        )
      );
    } else {
      const res = await apiFetch<{ task: TaskItem }>('/crm/tasks', {
        method: 'POST',
        body: JSON.stringify({
          title: title.trim(),
          task_type: taskType,
          due_at: dueIso,
          assigned_user_id: assignedUserId || null,
        }),
      });
      setTasks((prev) => [
        { ...res.task, assigned_user_name: memberObj?.name ?? 'Você' },
        ...prev,
      ]);
    }
    setShowModal(false);
  }

  async function handleToggle(task: TaskItem) {
    const nextStatus = task.status === 'pending' ? 'done' : 'pending';
    setTasks((prev) =>
      prev.map((t) => (t.id === task.id ? { ...t, status: nextStatus } : t))
    );
    if (task.id.startsWith('appt:')) {
      const apptId = task.id.slice(5);
      await apiFetch(`/appointments/${apptId}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus === 'done' ? 'completed' : 'scheduled' }),
      }).catch(() => {});
      return;
    }
    await apiFetch(`/crm/tasks/${task.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status: nextStatus }),
    }).catch(() => {});
  }

  function handleDelete(id: string) {
    const target = tasks.find((t) => t.id === id);
    setConfirmDelete({
      kind: 'task',
      id,
      label: target?.title ?? 'este item da agenda',
    });
  }

  async function executeConfirmedDelete() {
    if (!confirmDelete) return;
    const { kind, id } = confirmDelete;
    setConfirmDelete(null);
    try {
      if (kind === 'type') {
        const res = await apiFetch<{ types: AppointmentTypeItem[] }>(`/appointments/types/${id}`, {
          method: 'DELETE',
        });
        setAppointmentTypes(res.types ?? []);
        return;
      }
      if (id.startsWith('appt:')) {
        await apiFetch(`/appointments/${id.slice(5)}`, { method: 'DELETE' });
        setTasks((prev) => prev.filter((t) => t.id !== id));
        return;
      }
      await apiFetch(`/crm/tasks/${id}`, { method: 'DELETE' });
      setTasks((prev) => prev.filter((t) => t.id !== id));
    } catch (err) {
      setTypeError(err instanceof Error ? err.message : 'Erro ao excluir item.');
    }
  }

  function startEditType(item: AppointmentTypeItem) {
    setEditingTypeId(item.id);
    setTypeName(item.name);
    setTypeDuration(item.duration_minutes);
    setTypeColor(item.color);
    setTypeError(null);
  }

  function resetTypeForm() {
    setEditingTypeId(null);
    setTypeName('');
    setTypeDuration(30);
    setTypeColor('#126B55');
    setTypeError(null);
  }

  async function handleSaveType(e: React.FormEvent) {
    e.preventDefault();
    if (!typeName.trim()) return;
    setTypeError(null);
    try {
      if (editingTypeId) {
        const res = await apiFetch<{ types: AppointmentTypeItem[] }>(`/appointments/types/${editingTypeId}`, {
          method: 'PATCH',
          body: JSON.stringify({
            name: typeName.trim(),
            duration_minutes: Number(typeDuration),
            color: typeColor,
          }),
        });
        setAppointmentTypes(res.types ?? []);
      } else {
        const res = await apiFetch<{ types: AppointmentTypeItem[] }>('/appointments/types', {
          method: 'POST',
          body: JSON.stringify({
            name: typeName.trim(),
            duration_minutes: Number(typeDuration),
            color: typeColor,
          }),
        });
        setAppointmentTypes(res.types ?? []);
      }
      resetTypeForm();
    } catch (err) {
      setTypeError(err instanceof Error ? err.message : 'Erro ao salvar tipo de agendamento.');
    }
  }

  function shiftDate(dir: -1 | 1) {
    const next = new Date(cursorDate);
    if (viewMode === 'day') next.setDate(next.getDate() + dir);
    else if (viewMode === 'week') next.setDate(next.getDate() + dir * 7);
    else next.setMonth(next.getMonth() + dir);
    setCursorDate(next);
  }

  // Dias para a grade Mensal (42 células = 6 semanas)
  const monthCells = useMemo(() => {
    const firstOfMonth = new Date(cursorDate.getFullYear(), cursorDate.getMonth(), 1);
    const start = startOfWeek(firstOfMonth);
    return Array.from({ length: 42 }, (_, i) => {
      const d = new Date(start);
      d.setDate(start.getDate() + i);
      return d;
    });
  }, [cursorDate]);

  // Dias para a grade Semanal (7 dias)
  const weekDays = useMemo(() => {
    const start = startOfWeek(cursorDate);
    return Array.from({ length: 7 }, (_, i) => {
      const d = new Date(start);
      d.setDate(start.getDate() + i);
      return d;
    });
  }, [cursorDate]);

  const headerRangeLabel = useMemo(() => {
    if (viewMode === 'month') {
      return cursorDate.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });
    }
    if (viewMode === 'week') {
      const s = weekDays[0].toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' });
      const e = weekDays[6].toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' });
      return `${s} — ${e}`;
    }
    return cursorDate.toLocaleDateString('pt-BR', {
      weekday: 'long',
      day: '2-digit',
      month: 'long',
    });
  }, [cursorDate, viewMode, weekDays]);

  const todayKey = toDateKey(new Date());

  return (
    <div className="space-y-4">
      {/* Cabeçalho estilo Deskcomm */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-[22px] font-bold tracking-tight text-[#111827]">
            Agendamentos
          </h1>
          <p className="mt-0.5 text-[13px] text-[#6B7280]">
            O que está marcado, com quem, e quem atende — seu e da equipe.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              resetTypeForm();
              setShowTypesModal(true);
            }}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[#DCE5E2] bg-white px-3.5 text-[12.5px] font-semibold text-[#1F3028] hover:bg-[#F4F7F5]"
          >
            <Settings className="h-3.5 w-3.5 text-[#126B55]" />
            Tipos
          </button>
          <button
            type="button"
            onClick={() => setCursorDate(new Date())}
            className="h-9 rounded-xl border border-[#E5E7EB] bg-white px-3.5 text-[12.5px] font-semibold text-[#374151] hover:bg-[#F3F4F6]"
          >
            Hoje
          </button>
          <button
            type="button"
            onClick={() => openNewModal(cursorDate, 9)}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#126B55] px-4 text-[12.5px] font-semibold text-white shadow-xs hover:bg-[#0E5644]"
          >
            <Plus className="h-4 w-4" /> Novo agendamento
          </button>
        </div>
      </div>

      {/* Barra de Navegação + Filtro da Equipe + Dia/Semana/Mês */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#DCE5E2] bg-white px-4 py-3">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => shiftDate(-1)}
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#E5E7EB] text-[#4B5563] hover:bg-[#F3F4F6]"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => shiftDate(1)}
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#E5E7EB] text-[#4B5563] hover:bg-[#F3F4F6]"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
          <span className="ml-1 text-[14.5px] font-bold capitalize text-[#111827]">
            {headerRangeLabel}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {/* Avatares da Equipe */}
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setSelectedMemberId('ALL')}
              className={`rounded-full px-2.5 py-1 text-[11.5px] font-semibold transition-colors ${
                selectedMemberId === 'ALL'
                  ? 'bg-[#111827] text-white'
                  : 'bg-[#EFF3F1] text-[#4B5563] hover:bg-[#E5E7EB]'
              }`}
            >
              Equipe ({team.length})
            </button>

            {team.map((member) => {
              const isSelected = selectedMemberId === member.id;
              const color = memberColorMap.get(member.id) ?? 'bg-[#126B55] text-white';
              return (
                <button
                  key={member.id}
                  type="button"
                  title={`Filtrar por ${member.name}`}
                  onClick={() =>
                    setSelectedMemberId((curr) => (curr === member.id ? 'ALL' : member.id))
                  }
                  className={`flex h-8 w-8 items-center justify-center rounded-full text-[11px] font-bold transition-transform ${color} ${
                    isSelected
                      ? 'scale-110 ring-2 ring-[#111827] ring-offset-1'
                      : 'opacity-80 hover:opacity-100'
                  }`}
                >
                  {getInitials(member.name)}
                </button>
              );
            })}
          </div>

          {/* Seletor Dia / Semana / Mês */}
          <div className="flex items-center rounded-xl border border-[#E5E7EB] bg-[#F6F8F7] p-0.5 text-[12px] font-semibold">
            {(
              [
                { id: 'day', label: 'Dia' },
                { id: 'week', label: 'Semana' },
                { id: 'month', label: 'Mês' },
              ] as const
            ).map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setViewMode(m.id)}
                className={`rounded-lg px-3 py-1 transition-colors ${
                  viewMode === m.id
                    ? 'bg-[#126B55] text-white shadow-2xs'
                    : 'text-[#6B7280] hover:text-[#111827]'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Abas & Lista Compacta de Compromissos */}
      <div className="rounded-2xl border border-[#DCE5E2] bg-white p-4">
        <div className="mb-3 flex flex-wrap items-center gap-2 border-b border-[#F1F3F6] pb-2.5">
          {(
            [
              {
                id: 'pending',
                label: `Próximos (${teamTasks.filter((t) => t.status === 'pending').length})`,
              },
              {
                id: 'done',
                label: `Concluídos (${teamTasks.filter((t) => t.status === 'done').length})`,
              },
              { id: 'all', label: `Todos (${teamTasks.length})` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatusFilter(tab.id)}
              className={`rounded-lg px-3 py-1 text-[12px] font-semibold transition-colors ${
                statusFilter === tab.id
                  ? 'bg-[#E9F3F0] text-[#126B55]'
                  : 'text-[#6B7280] hover:text-[#111827]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {loading ? (
          <div className="flex justify-center py-6">
            <Loader2 className="h-5 w-5 animate-spin text-[#126B55]" />
          </div>
        ) : listTasks.length === 0 ? (
          <div className="py-4 text-center text-[12.5px] text-[#9CA3AF]">
            Nenhum agendamento encontrado. Clique em qualquer dia do calendário abaixo para agendar.
          </div>
        ) : (
          <div className="max-h-48 divide-y divide-[#F3F4F6] overflow-y-auto">
            {listTasks.slice(0, 8).map((task) => {
              const memberColor = task.assigned_user_id
                ? memberColorMap.get(task.assigned_user_id) ?? 'bg-[#126B55] text-white'
                : 'bg-[#E5E7EB] text-[#374151]';
              const dt = task.due_at ? new Date(task.due_at) : null;

              return (
                <div
                  key={task.id}
                  className="flex flex-wrap items-center justify-between gap-3 py-2.5"
                >
                  <div className="flex items-center gap-4">
                    <div className="w-24 shrink-0 border-l-2 border-[#126B55] pl-2.5 text-[11.5px] tabular-nums">
                      <div className="font-bold text-[#111827]">
                        {dt ? dt.toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' }) : 'Sem data'}
                      </div>
                      <div className="text-[#6B7280]">
                        {dt ? dt.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : '--:--'}
                      </div>
                    </div>

                    <div>
                      <div
                        className={`text-[13.5px] font-semibold ${
                          task.status === 'done' ? 'text-[#9CA3AF] line-through' : 'text-[#111827]'
                        }`}
                      >
                        {task.title}
                        {task.contact_name ? ` — ${task.contact_name}` : ''}
                      </div>
                      <div className="text-[11.5px] text-[#6B7280]">
                        {TYPE_LABEL[task.task_type]} • com{' '}
                        <strong className="text-[#374151]">
                          {task.assigned_user_name ?? 'Equipe'}
                        </strong>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2.5">
                    {task.assigned_user_name && (
                      <span
                        title={task.assigned_user_name}
                        className={`flex h-7 w-7 items-center justify-center rounded-full text-[10px] font-bold ${memberColor}`}
                      >
                        {getInitials(task.assigned_user_name)}
                      </span>
                    )}

                    <button
                      type="button"
                      onClick={() => void handleToggle(task)}
                      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold ${
                        task.status === 'done'
                          ? 'bg-[#DCFCE7] text-[#15803D]'
                          : 'bg-[#E9F3F0] text-[#126B55]'
                      }`}
                    >
                      <CheckCircle2 className="h-3 w-3" />
                      {task.status === 'done' ? 'Concluído' : 'Confirmado'}
                    </button>

                    <button
                      type="button"
                      onClick={() => openRescheduleModal(task)}
                      className="text-[12px] font-semibold text-[#4B5563] hover:text-[#126B55]"
                    >
                      Remarcar
                    </button>

                    <button
                      type="button"
                      onClick={() => void handleDelete(task.id)}
                      className="text-[#9CA3AF] hover:text-[#DC2626]"
                      title="Cancelar agendamento"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* CALENDÁRIO: Mês / Semana / Dia */}
      <div className="overflow-hidden rounded-2xl border border-[#DCE5E2] bg-white">
        {viewMode === 'month' && (
          <>
            <div className="grid grid-cols-7 border-b border-[#DCE5E2] bg-[#F6F8F7] text-center text-[11px] font-bold text-[#6B7280]">
              {WEEKDAYS_SHORT.map((day) => (
                <div key={day} className="py-2.5">
                  {day}
                </div>
              ))}
            </div>

            <div className="grid grid-cols-7 divide-x divide-y divide-[#F1F3F6]">
              {monthCells.map((cellDate) => {
                const key = toDateKey(cellDate);
                const isCurrentMonth = cellDate.getMonth() === cursorDate.getMonth();
                const isToday = key === todayKey;
                const dayEvents = tasksByDay.get(key) ?? [];

                return (
                  <div
                    key={key}
                    onClick={() => openNewModal(cellDate, 9)}
                    className={`min-h-[105px] cursor-pointer p-2 transition-colors hover:bg-[#F6F8F7] ${
                      isCurrentMonth ? 'bg-white' : 'bg-[#FAFAFB] text-[#9CA3AF]'
                    }`}
                  >
                    <div className="mb-1.5 flex items-center justify-between">
                      <span
                        className={`flex h-6 w-6 items-center justify-center rounded-full text-[11.5px] font-bold tabular-nums ${
                          isToday ? 'bg-[#126B55] text-white' : ''
                        }`}
                      >
                        {cellDate.getDate()}
                      </span>
                    </div>

                    <div className="space-y-1">
                      {dayEvents.slice(0, 3).map((ev) => {
                        const time = ev.due_at
                          ? new Date(ev.due_at).toLocaleTimeString('pt-BR', {
                              hour: '2-digit',
                              minute: '2-digit',
                            })
                          : '';
                        return (
                          <div
                            key={ev.id}
                            onClick={(e) => {
                              e.stopPropagation();
                              openRescheduleModal(ev);
                            }}
                            className={`truncate rounded-md px-1.5 py-0.5 text-[10.5px] font-semibold ${
                              ev.status === 'done'
                                ? 'bg-[#F3F4F6] text-[#9CA3AF] line-through'
                                : 'bg-[#E9F3F0] text-[#0B4335] hover:bg-[#D6EAE3]'
                            }`}
                            title={`${time} ${ev.title} (${ev.assigned_user_name ?? 'Equipe'})`}
                          >
                            <span className="tabular-nums">{time}</span> {ev.title}
                          </div>
                        );
                      })}
                      {dayEvents.length > 3 && (
                        <div className="px-1 text-[10px] font-semibold text-[#126B55]">
                          +{dayEvents.length - 3} mais
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}

        {viewMode === 'week' && (
          <div className="overflow-x-auto">
            <div className="min-w-[780px]">
              <div className="grid grid-cols-8 border-b border-[#DCE5E2] bg-[#F6F8F7] text-center text-[11px] font-bold text-[#6B7280]">
                <div className="py-2.5">Hora</div>
                {weekDays.map((d) => {
                  const key = toDateKey(d);
                  const isToday = key === todayKey;
                  return (
                    <div key={key} className="py-2.5">
                      <span>{WEEKDAYS_SHORT[d.getDay()]} </span>
                      <span
                        className={`ml-1 inline-flex h-5 w-5 items-center justify-center rounded-full tabular-nums ${
                          isToday ? 'bg-[#126B55] text-white' : 'text-[#111827]'
                        }`}
                      >
                        {d.getDate()}
                      </span>
                    </div>
                  );
                })}
              </div>

              <div className="divide-y divide-[#F1F3F6]">
                {HOURS.map((hour) => (
                  <div key={hour} className="grid grid-cols-8 divide-x divide-[#F1F3F6]">
                    <div className="flex items-center justify-center py-3 text-[11px] font-semibold text-[#9CA3AF] tabular-nums">
                      {String(hour).padStart(2, '0')}:00
                    </div>
                    {weekDays.map((d) => {
                      const key = toDateKey(d);
                      const slotEvents = (tasksByDay.get(key) ?? []).filter((ev) => {
                        if (!ev.due_at) return false;
                        return new Date(ev.due_at).getHours() === hour;
                      });
                      return (
                        <div
                          key={`${key}-${hour}`}
                          onClick={() => openNewModal(d, hour)}
                          className="min-h-[48px] cursor-pointer p-1 hover:bg-[#F6F8F7]"
                        >
                          {slotEvents.map((ev) => (
                            <div
                              key={ev.id}
                              onClick={(e) => {
                                e.stopPropagation();
                                openRescheduleModal(ev);
                              }}
                              className="mb-1 rounded-lg border-l-2 border-[#126B55] bg-[#E9F3F0] px-2 py-1 text-[11px] font-semibold text-[#1E293B]"
                            >
                              <div className="truncate">{ev.title}</div>
                              <div className="truncate text-[10px] text-[#126B55]">
                                {ev.assigned_user_name ?? 'Equipe'}
                              </div>
                            </div>
                          ))}
                        </div>
                      );
                    })}
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {viewMode === 'day' && (
          <div className="divide-y divide-[#F1F3F6]">
            {HOURS.map((hour) => {
              const key = toDateKey(cursorDate);
              const slotEvents = (tasksByDay.get(key) ?? []).filter(
                (ev) => ev.due_at && new Date(ev.due_at).getHours() === hour
              );
              return (
                <div
                  key={hour}
                  onClick={() => openNewModal(cursorDate, hour)}
                  className="flex cursor-pointer items-stretch hover:bg-[#F6F8F7]"
                >
                  <div className="flex w-20 shrink-0 items-center justify-center border-r border-[#F1F3F6] py-3.5 text-[12px] font-semibold text-[#9CA3AF] tabular-nums">
                    {String(hour).padStart(2, '0')}:00
                  </div>
                  <div className="flex flex-1 flex-wrap gap-2 p-2">
                    {slotEvents.map((ev) => (
                      <div
                        key={ev.id}
                        onClick={(e) => {
                          e.stopPropagation();
                          openRescheduleModal(ev);
                        }}
                        className="flex items-center gap-2 rounded-xl border border-[#B8D6CB] bg-[#E9F3F0] px-3 py-1.5 text-[12px] font-semibold text-[#111827]"
                      >
                        <Clock className="h-3.5 w-3.5 text-[#126B55]" />
                        <span>{ev.title}</span>
                        <span className="text-[11px] text-[#126B55]">
                          • {ev.assigned_user_name ?? 'Equipe'}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Modal Novo Agendamento / Remarcar */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-4">
          <form
            onSubmit={(e) => void handleSave(e)}
            className="w-full max-w-md space-y-4 rounded-2xl border border-[#E5E7EB] bg-white p-6 shadow-xl"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-[16px] font-bold text-[#111827]">
                <CalendarIcon className="h-4 w-4 text-[#126B55]" />
                {editingTaskId ? 'Remarcar Agendamento' : 'Novo Agendamento'}
              </div>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="text-[#9CA3AF] hover:text-[#111827]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div>
              <label className="block text-[12px] font-semibold text-[#374151]">
                Título / Cliente
              </label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Ex.: Reunião de Proposta — João Silva"
                className="mt-1 h-10 w-full rounded-xl border border-[#E5E7EB] bg-[#F6F8F7] px-3 text-[13px]"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[12px] font-semibold text-[#374151]">Tipo</label>
                <select
                  value={taskType}
                  onChange={(e) => setTaskType(e.target.value as TaskItem['task_type'])}
                  className="mt-1 h-10 w-full rounded-xl border border-[#E5E7EB] bg-[#F6F8F7] px-3 text-[13px]"
                >
                  <option value="meeting">Reunião</option>
                  <option value="follow_up">Retorno</option>
                  <option value="call">Ligação</option>
                  <option value="task">Tarefa</option>
                </select>
              </div>

              <div>
                <label className="block text-[12px] font-semibold text-[#374151]">
                  Responsável (Equipe)
                </label>
                <select
                  value={assignedUserId}
                  onChange={(e) => setAssignedUserId(e.target.value)}
                  className="mt-1 h-10 w-full rounded-xl border border-[#E5E7EB] bg-[#F6F8F7] px-3 text-[13px]"
                >
                  {team.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-[12px] font-semibold text-[#374151]">
                Data e Hora
              </label>
              <input
                type="datetime-local"
                required
                value={dueAt}
                onChange={(e) => setDueAt(e.target.value)}
                className="mt-1 h-10 w-full rounded-xl border border-[#E5E7EB] bg-[#F6F8F7] px-3 text-[13px]"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="rounded-xl border border-[#E5E7EB] px-4 py-2 text-[12.5px] font-semibold text-[#4B5563]"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="rounded-xl bg-[#126B55] px-4 py-2 text-[12.5px] font-semibold text-white hover:bg-[#0E5644]"
              >
                Salvar Agendamento
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal: Gerenciar Tipos de Agendamento */}
      {showTypesModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-xs">
          <div className="w-full max-w-lg rounded-2xl border border-[#DCE5E2] bg-white p-5 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-[16px] font-bold text-[#1F3028]">Tipos de agendamento</h2>
              <button
                type="button"
                onClick={() => setShowTypesModal(false)}
                className="rounded-lg p-1 text-[#6B7280] hover:bg-[#F3F4F6]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {typeError && (
              <div className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-[12.5px] text-[#B91C1C]">
                {typeError}
              </div>
            )}

            <form onSubmit={handleSaveType} className="grid grid-cols-1 gap-2.5 rounded-xl bg-[#F4F7F5] p-3 sm:grid-cols-[1fr_90px_54px_auto] sm:items-end">
              <div>
                <label className="block text-[11px] font-semibold text-[#34423D]">Nome do tipo</label>
                <input
                  type="text"
                  required
                  minLength={2}
                  value={typeName}
                  onChange={(e) => setTypeName(e.target.value)}
                  placeholder="Ex.: Corte, Consulta, Mesa"
                  className="mt-1 h-9 w-full rounded-lg border border-[#CDD8D3] bg-white px-2.5 text-[12.5px]"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-[#34423D]">Minutos</label>
                <input
                  type="number"
                  min={5}
                  max={480}
                  required
                  value={typeDuration}
                  onChange={(e) => setTypeDuration(Number(e.target.value))}
                  className="mt-1 h-9 w-full rounded-lg border border-[#CDD8D3] bg-white px-2 text-[12.5px] tabular-nums"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-[#34423D]">Cor</label>
                <input
                  type="color"
                  value={typeColor}
                  onChange={(e) => setTypeColor(e.target.value)}
                  className="mt-1 h-9 w-full cursor-pointer rounded-lg border border-[#CDD8D3] bg-white p-0.5"
                />
              </div>
              <button
                type="submit"
                className="h-9 rounded-lg bg-[#126B55] px-3.5 text-[12px] font-semibold text-white hover:bg-[#0E5644]"
              >
                {editingTypeId ? 'Salvar' : 'Adicionar'}
              </button>
            </form>

            {editingTypeId && (
              <button type="button" onClick={resetTypeForm} className="text-[11.5px] text-[#64746C] hover:underline">
                Cancelar edição
              </button>
            )}

            <div className="max-h-64 divide-y divide-[#ECEEF2] overflow-y-auto rounded-xl border border-[#DCE5E2]">
              {appointmentTypes.map((item) => (
                <div key={item.id} className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-[13px]">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className="h-3 w-3 shrink-0 rounded-full"
                      style={{ backgroundColor: item.color }}
                      aria-hidden="true"
                    />
                    <span className="truncate font-semibold text-[#1F3028]">{item.name}</span>
                    <span className="text-[11.5px] text-[#64746C] tabular-nums">{item.duration_minutes} min</span>
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => startEditType(item)}
                      aria-label={`Editar ${item.name}`}
                      className="rounded-lg p-1.5 text-[#52615B] hover:bg-[#E9F3F0] hover:text-[#126B55]"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDelete({ kind: 'type', id: item.id, label: item.name })}
                      aria-label={`Excluir ${item.name}`}
                      className="rounded-lg p-1.5 text-[#64746C] hover:bg-[#FEE2E2] hover:text-[#DC2626]"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
              {appointmentTypes.length === 0 && (
                <p className="px-4 py-6 text-center text-[12.5px] text-[#64746C]">
                  Nenhum tipo de agendamento cadastrado.
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Popup de confirmação de exclusão */}
      {confirmDelete && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirm-delete-title"
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
        >
          <div className="w-full max-w-sm rounded-2xl border border-[#DCE5E2] bg-white p-5 shadow-2xl">
            <h3 id="confirm-delete-title" className="text-[15px] font-bold text-[#111827]">
              Confirmar exclusão
            </h3>
            <p className="mt-2 text-[13px] text-[#4B5563]">
              Tem certeza que deseja excluir{' '}
              <span className="font-semibold text-[#111827]">“{confirmDelete.label}”</span>?
              Esta ação não pode ser desfeita.
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDelete(null)}
                className="rounded-xl border border-[#E5E7EB] px-4 py-2 text-[12.5px] font-semibold text-[#4B5563] hover:bg-[#F3F4F6]"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => void executeConfirmedDelete()}
                className="rounded-xl bg-[#DC2626] px-4 py-2 text-[12.5px] font-semibold text-white hover:bg-[#B91C1C]"
              >
                Excluir
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

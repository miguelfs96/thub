import { useEffect, useState } from 'react';
import { Calendar, CheckCircle2, Circle, Plus, Trash2, Loader2 } from 'lucide-react';
import { apiFetch, getAuthToken } from '../../lib/api';

interface TaskItem {
  id: string;
  title: string;
  task_type: 'follow_up' | 'meeting' | 'call' | 'task';
  due_at: string | null;
  status: 'pending' | 'done';
  contact_name: string | null;
  assigned_user_name: string | null;
}

const TYPE_LABEL: Record<TaskItem['task_type'], string> = {
  follow_up: 'Retorno',
  meeting: 'Reunião',
  call: 'Ligação',
  task: 'Tarefa',
};

export function TasksView() {
  const [tasks, setTasks] = useState<TaskItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<'pending' | 'done'>('pending');
  const [title, setTitle] = useState('');
  const [taskType, setTaskType] = useState<TaskItem['task_type']>('follow_up');
  const [dueAt, setDueAt] = useState('');

  useEffect(() => {
    if (!getAuthToken()) {
      setLoading(false);
      return;
    }
    apiFetch<{ tasks: TaskItem[] }>('/crm/tasks')
      .then((res) => setTasks(res.tasks ?? []))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim()) return;
    const res = await apiFetch<{ task: TaskItem }>('/crm/tasks', {
      method: 'POST',
      body: JSON.stringify({
        title: title.trim(),
        task_type: taskType,
        due_at: dueAt ? new Date(dueAt).toISOString() : null,
      }),
    });
    setTasks((prev) => [res.task, ...prev]);
    setTitle('');
    setDueAt('');
  }

  async function handleToggle(task: TaskItem) {
    const nextStatus = task.status === 'pending' ? 'done' : 'pending';
    setTasks((prev) =>
      prev.map((t) => (t.id === task.id ? { ...t, status: nextStatus } : t))
    );
    await apiFetch(`/crm/tasks/${task.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status: nextStatus }),
    }).catch(() => {});
  }

  async function handleDelete(id: string) {
    await apiFetch(`/crm/tasks/${id}`, { method: 'DELETE' });
    setTasks((prev) => prev.filter((t) => t.id !== id));
  }

  const filtered = tasks.filter((t) => t.status === filter);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-[22px] font-bold tracking-tight text-[#111827]">
            Agenda &amp; Tarefas
          </h1>
          <p className="mt-0.5 text-[13px] text-[#6B7280]">
            Compromissos, retornos e pendências comerciais vinculados ao atendimento.
          </p>
        </div>

        <div className="flex items-center gap-1 rounded-xl border border-[#ECEEF2] bg-white p-1">
          <button
            type="button"
            onClick={() => setFilter('pending')}
            className={`rounded-lg px-3.5 py-1.5 text-[12.5px] font-semibold ${
              filter === 'pending' ? 'bg-[#4F6BFF] text-white' : 'text-[#6B7280]'
            }`}
          >
            Pendentes ({tasks.filter((t) => t.status === 'pending').length})
          </button>
          <button
            type="button"
            onClick={() => setFilter('done')}
            className={`rounded-lg px-3.5 py-1.5 text-[12.5px] font-semibold ${
              filter === 'done' ? 'bg-[#4F6BFF] text-white' : 'text-[#6B7280]'
            }`}
          >
            Concluídas ({tasks.filter((t) => t.status === 'done').length})
          </button>
        </div>
      </div>

      <form
        onSubmit={(e) => void handleCreate(e)}
        className="grid grid-cols-1 gap-2.5 rounded-2xl border border-[#ECEEF2] bg-white p-4 sm:grid-cols-12"
      >
        <input
          type="text"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Título da tarefa ou compromisso..."
          className="h-9 rounded-xl border border-[#E5E7EB] bg-[#F8F9FB] px-3 text-[12.5px] sm:col-span-5"
        />
        <select
          value={taskType}
          onChange={(e) => setTaskType(e.target.value as TaskItem['task_type'])}
          className="h-9 rounded-xl border border-[#E5E7EB] bg-[#F8F9FB] px-3 text-[12.5px] sm:col-span-2"
        >
          <option value="follow_up">Retorno</option>
          <option value="meeting">Reunião</option>
          <option value="call">Ligação</option>
          <option value="task">Tarefa</option>
        </select>
        <input
          type="datetime-local"
          value={dueAt}
          onChange={(e) => setDueAt(e.target.value)}
          className="h-9 rounded-xl border border-[#E5E7EB] bg-[#F8F9FB] px-3 text-[12.5px] sm:col-span-3"
        />
        <button
          type="submit"
          className="inline-flex h-9 items-center justify-center gap-1.5 rounded-xl bg-[#4F6BFF] px-4 text-[12.5px] font-semibold text-white hover:bg-[#3E58E6] sm:col-span-2"
        >
          <Plus className="h-4 w-4" /> Agendar
        </button>
      </form>

      <div className="space-y-2.5">
        {loading ? (
          <div className="flex items-center justify-center rounded-2xl border border-[#ECEEF2] bg-white p-10">
            <Loader2 className="h-5 w-5 animate-spin text-[#4F6BFF]" />
          </div>
        ) : filtered.length === 0 ? (
          <div className="rounded-2xl border border-[#ECEEF2] bg-white p-8 text-center text-[13px] text-[#6B7280]">
            Nenhuma tarefa nesta aba.
          </div>
        ) : (
          filtered.map((task) => (
            <div
              key={task.id}
              className="flex items-center justify-between gap-3 rounded-2xl border border-[#ECEEF2] bg-white p-4"
            >
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => void handleToggle(task)}
                  className="text-[#4F6BFF] hover:scale-110"
                >
                  {task.status === 'done' ? (
                    <CheckCircle2 className="h-5 w-5 text-[#16A34A]" />
                  ) : (
                    <Circle className="h-5 w-5" />
                  )}
                </button>
                <div>
                  <div
                    className={`text-[14px] font-bold ${
                      task.status === 'done' ? 'text-[#9CA3AF] line-through' : 'text-[#111827]'
                    }`}
                  >
                    {task.title}
                  </div>
                  <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11.5px] text-[#6B7280]">
                    <span className="rounded bg-[#EEF2FF] px-2 py-0.5 font-semibold text-[#4F6BFF]">
                      {TYPE_LABEL[task.task_type]}
                    </span>
                    {task.contact_name && <span>• {task.contact_name}</span>}
                    {task.due_at && (
                      <span className="inline-flex items-center gap-1 tabular-nums">
                        <Calendar className="h-3 w-3" />
                        {new Date(task.due_at).toLocaleString('pt-BR', {
                          day: '2-digit',
                          month: '2-digit',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    )}
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={() => void handleDelete(task.id)}
                className="rounded-lg p-1.5 text-[#9CA3AF] hover:bg-[#FEE2E2] hover:text-[#DC2626]"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

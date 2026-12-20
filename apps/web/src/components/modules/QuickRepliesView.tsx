import { useEffect, useState } from 'react';
import { Zap, Plus, Trash2, Loader2 } from 'lucide-react';
import { apiFetch, getAuthToken } from '../../lib/api';

interface QuickReplyItem {
  id: string;
  shortcut: string;
  title: string;
  content: string;
}

export function QuickRepliesView() {
  const [items, setItems] = useState<QuickReplyItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [shortcut, setShortcut] = useState('');
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!getAuthToken()) {
      setLoading(false);
      return;
    }
    apiFetch<{ quickReplies: QuickReplyItem[] }>('/quick-replies')
      .then((res) => setItems(res.quickReplies ?? []))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!shortcut.trim() || !title.trim() || !content.trim()) {
      setErrorMsg('Preencha atalho, título e mensagem.');
      return;
    }
    setErrorMsg(null);
    try {
      const res = await apiFetch<{ quickReply: QuickReplyItem }>('/quick-replies', {
        method: 'POST',
        body: JSON.stringify({
          shortcut: shortcut.trim(),
          title: title.trim(),
          content: content.trim(),
        }),
      });
      setItems((prev) => [...prev, res.quickReply]);
      setShortcut('');
      setTitle('');
      setContent('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erro ao criar resposta rápida.');
    }
  }

  async function handleDelete(id: string) {
    await apiFetch(`/quick-replies/${id}`, { method: 'DELETE' });
    setItems((prev) => prev.filter((item) => item.id !== id));
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-[22px] font-bold tracking-tight text-[#111827]">
          Respostas Rápidas
        </h1>
        <p className="mt-0.5 text-[13px] text-[#6B7280]">
          Crie atalhos (ex.: <code className="rounded bg-[#E9F3F0] px-1.5 py-0.5 font-mono text-[12px] text-[#126B55]">/pix</code>) para inserir mensagens prontas no Inbox com 1 clique.
        </p>
      </div>

      {errorMsg && (
        <div className="rounded-2xl border border-[#FECACA] bg-[#FEF2F2] px-4 py-2.5 text-[12.5px] font-medium text-[#DC2626]">
          {errorMsg}
        </div>
      )}

      <form
        onSubmit={(e) => void handleCreate(e)}
        className="space-y-3 rounded-2xl border border-[#DCE5E2] bg-white p-4"
      >
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-12">
          <input
            type="text"
            value={shortcut}
            onChange={(e) => setShortcut(e.target.value)}
            placeholder="Atalho (ex.: /catalogo)"
            className="h-9 rounded-xl border border-[#E5E7EB] bg-[#F6F8F7] px-3 font-mono text-[12.5px] sm:col-span-3"
          />
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Título (ex.: Link do Catálogo)"
            className="h-9 rounded-xl border border-[#E5E7EB] bg-[#F6F8F7] px-3 text-[12.5px] sm:col-span-7"
          />
          <button
            type="submit"
            className="inline-flex h-9 items-center justify-center gap-1.5 rounded-xl bg-[#126B55] px-4 text-[12.5px] font-semibold text-white hover:bg-[#0E5644] sm:col-span-2"
          >
            <Plus className="h-4 w-4" /> Adicionar
          </button>
        </div>

        <textarea
          rows={2}
          value={content}
          onChange={(e) => setContent(e.target.value)}
          placeholder="Texto da resposta rápida..."
          className="w-full rounded-xl border border-[#E5E7EB] bg-[#F6F8F7] p-3 text-[12.5px]"
        />
      </form>

      <div className="overflow-hidden rounded-2xl border border-[#DCE5E2] bg-white">
        <table className="w-full border-collapse text-left text-[13px]">
          <thead>
            <tr className="border-b border-[#F1F3F6] bg-[#F6F8F7] text-[12px] font-semibold text-[#6B7280]">
              <th className="px-5 py-3">Atalho</th>
              <th className="px-4 py-3">Título</th>
              <th className="px-4 py-3">Conteúdo</th>
              <th className="px-5 py-3 text-right">Ações</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#F3F4F6]">
            {loading ? (
              <tr>
                <td colSpan={4} className="py-8 text-center text-[#6B7280]">
                  <Loader2 className="mx-auto h-5 w-5 animate-spin text-[#126B55]" />
                </td>
              </tr>
            ) : items.length === 0 ? (
              <tr>
                <td colSpan={4} className="py-8 text-center text-[#6B7280]">
                  Nenhuma resposta rápida cadastrada.
                </td>
              </tr>
            ) : (
              items.map((item) => (
                <tr key={item.id} className="hover:bg-[#F9FAFB]">
                  <td className="px-5 py-3.5 align-top">
                    <span className="inline-flex items-center gap-1 rounded-lg bg-[#E9F3F0] px-2.5 py-1 font-mono text-[12px] font-bold text-[#126B55]">
                      <Zap className="h-3 w-3" /> {item.shortcut}
                    </span>
                  </td>
                  <td className="px-4 py-3.5 align-top font-semibold text-[#111827]">
                    {item.title}
                  </td>
                  <td className="px-4 py-3.5 align-top text-[#4B5563]">
                    {item.content}
                  </td>
                  <td className="px-5 py-3.5 text-right align-top">
                    <button
                      type="button"
                      onClick={() => void handleDelete(item.id)}
                      className="rounded-lg p-1.5 text-[#9CA3AF] hover:bg-[#FEE2E2] hover:text-[#DC2626]"
                      title="Excluir resposta rápida"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

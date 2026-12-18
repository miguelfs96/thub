import { useEffect, useState } from 'react';
import { Database, Plus, FileText, Trash2, Loader2, FolderPlus } from 'lucide-react';
import { apiFetch, getAuthToken } from '../../lib/api';

interface CollectionItem {
  id: string;
  name: string;
  description: string | null;
  chunk_count: number;
}

interface ChunkItem {
  id: string;
  collection_id: string;
  source_title: string;
  content: string;
  created_at: string;
}

export function KnowledgeView() {
  const [collections, setCollections] = useState<CollectionItem[]>([]);
  const [selectedId, setSelectedId] = useState<string>('');
  const [chunks, setChunks] = useState<ChunkItem[]>([]);
  const [loading, setLoading] = useState(true);

  const [newColName, setNewColName] = useState('');
  const [newColDesc, setNewColDesc] = useState('');
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function loadCollections() {
    if (!getAuthToken()) {
      setLoading(false);
      return;
    }
    try {
      const res = await apiFetch<{ collections: CollectionItem[] }>('/knowledge/collections');
      const list = res.collections ?? [];
      setCollections(list);
      setSelectedId((curr) => (curr && list.some((c) => c.id === curr) ? curr : list[0]?.id ?? ''));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erro ao carregar coleções.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadCollections();
  }, []);

  useEffect(() => {
    if (!getAuthToken() || !selectedId) {
      setChunks([]);
      return;
    }
    apiFetch<{ chunks: ChunkItem[] }>(`/knowledge/collections/${selectedId}/chunks`)
      .then((res) => setChunks(res.chunks ?? []))
      .catch(() => setChunks([]));
  }, [selectedId]);

  async function handleCreateCollection(e: React.FormEvent) {
    e.preventDefault();
    if (!newColName.trim()) return;
    setErrorMsg(null);
    try {
      const res = await apiFetch<{ collection: CollectionItem }>('/knowledge/collections', {
        method: 'POST',
        body: JSON.stringify({
          name: newColName.trim(),
          description: newColDesc.trim() || null,
        }),
      });
      const created = { ...res.collection, chunk_count: 0 };
      setCollections((prev) => [created, ...prev]);
      setSelectedId(created.id);
      setNewColName('');
      setNewColDesc('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erro ao criar coleção.');
    }
  }

  async function handleDeleteCollection(id: string) {
    setErrorMsg(null);
    try {
      await apiFetch(`/knowledge/collections/${id}`, { method: 'DELETE' });
      const remaining = collections.filter((c) => c.id !== id);
      setCollections(remaining);
      if (selectedId === id) {
        setSelectedId(remaining[0]?.id ?? '');
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erro ao excluir coleção.');
    }
  }

  async function handleIngest(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedId || !title.trim() || content.trim().length < 10) {
      setErrorMsg('Selecione uma coleção, informe o título e pelo menos 10 caracteres de conteúdo.');
      return;
    }
    setErrorMsg(null);
    setSubmitting(true);
    try {
      const res = await apiFetch<{ chunk: ChunkItem }>(
        `/knowledge/collections/${selectedId}/chunks`,
        {
          method: 'POST',
          body: JSON.stringify({
            source_title: title.trim(),
            content: content.trim(),
          }),
        }
      );
      setChunks((prev) => [res.chunk, ...prev]);
      setCollections((prev) =>
        prev.map((c) => (c.id === selectedId ? { ...c, chunk_count: (c.chunk_count ?? 0) + 1 } : c))
      );
      setTitle('');
      setContent('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erro ao indexar documento.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDeleteChunk(chunkId: string) {
    try {
      await apiFetch(`/knowledge/chunks/${chunkId}`, { method: 'DELETE' });
      setChunks((prev) => prev.filter((ch) => ch.id !== chunkId));
      setCollections((prev) =>
        prev.map((c) =>
          c.id === selectedId ? { ...c, chunk_count: Math.max(0, (c.chunk_count ?? 1) - 1) } : c
        )
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erro ao excluir documento.');
    }
  }

  const activeCollection = collections.find((c) => c.id === selectedId);

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-[22px] font-bold tracking-tight text-[#111827]">
          Base de Conhecimento (RAG + pgvector)
        </h1>
        <p className="mt-0.5 text-[13px] text-[#6B7280]">
          Crie coleções, adicione documentos/regras e gerencie o conteúdo consultado pelos agentes de IA.
        </p>
      </div>

      {errorMsg && (
        <div className="rounded-2xl border border-[#FECACA] bg-[#FEF2F2] px-4 py-2.5 text-[12.5px] font-medium text-[#DC2626]">
          {errorMsg}
        </div>
      )}

      {/* Criar nova coleção */}
      <form
        onSubmit={(e) => void handleCreateCollection(e)}
        className="flex flex-wrap items-center gap-2.5 rounded-2xl border border-[#ECEEF2] bg-white p-4"
      >
        <input
          type="text"
          value={newColName}
          onChange={(e) => setNewColName(e.target.value)}
          placeholder="Nome da coleção (ex.: Políticas de Entrega)"
          className="h-9 flex-1 min-w-[200px] rounded-xl border border-[#E5E7EB] bg-[#F8F9FB] px-3 text-[12.5px]"
        />
        <input
          type="text"
          value={newColDesc}
          onChange={(e) => setNewColDesc(e.target.value)}
          placeholder="Descrição breve (opcional)"
          className="h-9 flex-1 min-w-[200px] rounded-xl border border-[#E5E7EB] bg-[#F8F9FB] px-3 text-[12.5px]"
        />
        <button
          type="submit"
          className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#4F6BFF] px-4 text-[12.5px] font-semibold text-white hover:bg-[#3E58E6]"
        >
          <FolderPlus className="h-4 w-4" /> Criar Coleção
        </button>
      </form>

      {loading ? (
        <div className="flex items-center justify-center rounded-2xl border border-[#ECEEF2] bg-white p-10 text-[13px] text-[#6B7280]">
          <Loader2 className="mr-2 h-4 w-4 animate-spin text-[#4F6BFF]" /> Carregando Base RAG...
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          {/* Coleções (4 cols) */}
          <div className="space-y-2.5 lg:col-span-4">
            {collections.length === 0 ? (
              <div className="rounded-2xl border border-[#ECEEF2] bg-white p-6 text-center text-[13px] text-[#6B7280]">
                Nenhuma coleção criada ainda.
              </div>
            ) : (
              collections.map((c) => {
                const isSelected = c.id === selectedId;
                return (
                  <div
                    key={c.id}
                    onClick={() => setSelectedId(c.id)}
                    className={`flex cursor-pointer items-start justify-between gap-2 rounded-2xl border p-4 transition-all ${
                      isSelected
                        ? 'border-[#4F6BFF] bg-[#EEF2FF]/60 shadow-xs'
                        : 'border-[#ECEEF2] bg-white hover:border-[#D1D5DB]'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <Database className="h-4 w-4 shrink-0 text-[#4F6BFF]" />
                        <span className="truncate text-[14px] font-bold text-[#111827]">
                          {c.name}
                        </span>
                      </div>
                      {c.description && (
                        <p className="mt-1 text-[12px] text-[#6B7280]">{c.description}</p>
                      )}
                      <span className="mt-2 inline-block rounded-full bg-[#F3F4F6] px-2.5 py-0.5 text-[11px] font-semibold text-[#374151] tabular-nums">
                        {c.chunk_count} documentos
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        void handleDeleteCollection(c.id);
                      }}
                      title="Excluir coleção"
                      className="rounded-lg p-1.5 text-[#9CA3AF] hover:bg-[#FEE2E2] hover:text-[#DC2626]"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                );
              })
            )}
          </div>

          {/* Documentos & Ingestão (8 cols) */}
          <div className="space-y-4 lg:col-span-8">
            {activeCollection ? (
              <>
                <form
                  onSubmit={(e) => void handleIngest(e)}
                  className="space-y-3 rounded-2xl border border-[#ECEEF2] bg-white p-5"
                >
                  <div className="flex items-center gap-2 text-[14px] font-bold text-[#111827]">
                    <FileText className="h-4 w-4 text-[#4F6BFF]" />
                    Adicionar documento em: <span className="text-[#4F6BFF]">{activeCollection.name}</span>
                  </div>
                  <input
                    type="text"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="Título do documento ou regra"
                    className="h-10 w-full rounded-xl border border-[#E5E7EB] bg-[#F8F9FB] px-3.5 text-[13px]"
                  />
                  <textarea
                    rows={3}
                    value={content}
                    onChange={(e) => setContent(e.target.value)}
                    placeholder="Cole o conteúdo oficial para consulta da IA (mínimo 10 caracteres)..."
                    className="w-full rounded-xl border border-[#E5E7EB] bg-[#F8F9FB] p-3 text-[13px]"
                  />
                  <button
                    type="submit"
                    disabled={submitting}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#4F6BFF] px-4 py-2 text-[12.5px] font-semibold text-white hover:bg-[#3E58E6] disabled:opacity-60"
                  >
                    <Plus className="h-4 w-4" /> Indexar na Base RAG
                  </button>
                </form>

                <div className="space-y-2.5">
                  {chunks.length === 0 ? (
                    <div className="rounded-2xl border border-[#ECEEF2] bg-white p-6 text-center text-[13px] text-[#6B7280]">
                      Nenhum documento indexado nesta coleção ainda.
                    </div>
                  ) : (
                    chunks.map((ch) => (
                      <div
                        key={ch.id}
                        className="flex items-start justify-between gap-3 rounded-2xl border border-[#ECEEF2] bg-white p-4"
                      >
                        <div className="min-w-0">
                          <div className="text-[13.5px] font-bold text-[#111827]">
                            {ch.source_title}
                          </div>
                          <p className="mt-1 whitespace-pre-wrap text-[12.5px] text-[#4B5563]">
                            {ch.content}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleDeleteChunk(ch.id)}
                          title="Excluir documento"
                          className="shrink-0 rounded-lg p-1.5 text-[#9CA3AF] hover:bg-[#FEE2E2] hover:text-[#DC2626]"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    ))
                  )}
                </div>
              </>
            ) : (
              <div className="rounded-2xl border border-[#ECEEF2] bg-white p-8 text-center text-[13px] text-[#6B7280]">
                Crie ou selecione uma coleção ao lado para gerenciar os documentos.
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

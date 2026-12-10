import { useState } from 'react';
import { Database, Plus, FileText } from 'lucide-react';

interface CollectionItem {
  id: string;
  name: string;
  description: string;
  chunk_count: number;
}

const INITIAL_COLLECTIONS: CollectionItem[] = [
  {
    id: 'col-1',
    name: 'Políticas de Entrega & Frete',
    description: 'Prazos por CEP, frete expresso e regras de transportadora.',
    chunk_count: 18,
  },
  {
    id: 'col-2',
    name: 'Catálogo Comercial & Planos',
    description: 'Tabela de preços, descontos anuais e limites por plano.',
    chunk_count: 24,
  },
  {
    id: 'col-3',
    name: 'FAQ Suporte Técnico',
    description: 'Tutoriais de configuração, webhooks e solução de problemas.',
    chunk_count: 42,
  },
];

export function KnowledgeView() {
  const [collections, setCollections] = useState<CollectionItem[]>(INITIAL_COLLECTIONS);
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');

  function handleIngest(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim() || !content.trim()) return;
    setCollections((prev) =>
      prev.map((c, i) => (i === 0 ? { ...c, chunk_count: c.chunk_count + 1 } : c))
    );
    setTitle('');
    setContent('');
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-[22px] font-bold tracking-tight text-[#111827]">
          Base de Conhecimento (RAG + pgvector)
        </h1>
        <p className="mt-0.5 text-[13px] text-[#6B7280]">
          Coleções vetoriais consultadas pelos agentes para responder com precisão e evitar alucinações.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        {collections.map((c) => (
          <div key={c.id} className="rounded-2xl border border-[#ECEEF2] bg-white p-5">
            <div className="flex items-center justify-between">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#EEF2FF] text-[#4F6BFF]">
                <Database className="h-4 w-4" />
              </span>
              <span className="rounded-full bg-[#F3F4F6] px-2.5 py-0.5 text-[11px] font-semibold text-[#374151] tabular-nums">
                {c.chunk_count} chunks
              </span>
            </div>
            <h3 className="mt-3 text-[15px] font-bold text-[#111827]">{c.name}</h3>
            <p className="mt-1 text-[12.5px] text-[#6B7280]">{c.description}</p>
          </div>
        ))}
      </div>

      <form
        onSubmit={handleIngest}
        className="space-y-3 rounded-2xl border border-[#ECEEF2] bg-white p-5"
      >
        <div className="flex items-center gap-2 text-[14px] font-bold text-[#111827]">
          <FileText className="h-4 w-4 text-[#4F6BFF]" />
          Adicionar Documento / Regra Rápida
        </div>
        <input
          type="text"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Título do documento ou regra (ex.: Entrega Expressa Itaim)"
          className="h-10 w-full rounded-xl border border-[#E5E7EB] bg-[#F8F9FB] px-3.5 text-[13px]"
        />
        <textarea
          rows={3}
          value={content}
          onChange={(e) => setContent(e.target.value)}
          placeholder="Cole o conteúdo oficial para indexação no pgvector..."
          className="w-full rounded-xl border border-[#E5E7EB] bg-[#F8F9FB] p-3 text-[13px]"
        />
        <button
          type="submit"
          className="inline-flex items-center gap-1.5 rounded-xl bg-[#4F6BFF] px-4 py-2 text-[12.5px] font-semibold text-white hover:bg-[#3E58E6]"
        >
          <Plus className="h-4 w-4" /> Indexar na Base RAG
        </button>
      </form>
    </div>
  );
}

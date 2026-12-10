import { useState } from 'react';
import { Wrench, Plus, Play, CheckCircle2 } from 'lucide-react';

interface ToolItem {
  id: string;
  name: string;
  description: string;
  tool_type: 'builtin' | 'http_webhook' | 'mcp';
  endpoint?: string;
}

const INITIAL_TOOLS: ToolItem[] = [
  {
    id: 't-1',
    name: 'pause_and_open_case',
    description: 'Pausa a IA e abre caso estruturado para o atendente humano.',
    tool_type: 'builtin',
  },
  {
    id: 't-2',
    name: 'transfer_to_human_queue',
    description: 'Transfere a conversa diretamente para uma fila humana.',
    tool_type: 'builtin',
  },
  {
    id: 't-3',
    name: 'consultar_rastreio_erp',
    description: 'Consulta status de pedido e código de rastreio via API REST.',
    tool_type: 'http_webhook',
    endpoint: 'https://api.empresa.com.br/v1/rastreio',
  },
];

export function ToolsView() {
  const [tools, setTools] = useState<ToolItem[]>(INITIAL_TOOLS);
  const [testedId, setTestedId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [url, setUrl] = useState('');

  function handleAdd(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim() || !url.trim()) return;
    setTools((prev) => [
      ...prev,
      {
        id: `t-${Date.now()}`,
        name: name.trim().toLowerCase().replace(/\s+/g, '_'),
        description: 'Webhook HTTP customizado para execução dinâmica pelo agente.',
        tool_type: 'http_webhook',
        endpoint: url.trim(),
      },
    ]);
    setName('');
    setUrl('');
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-[22px] font-bold tracking-tight text-[#111827]">
          Tools Dinâmicas &amp; MCP
        </h1>
        <p className="mt-0.5 text-[13px] text-[#6B7280]">
          Ferramentas nativas, webhooks HTTP customizados e servidores MCP conectáveis aos agentes.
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
          placeholder="Slug da tool (ex.: buscar_cep)"
          className="h-9 flex-1 min-w-[180px] rounded-xl border border-[#E5E7EB] bg-[#F8F9FB] px-3 text-[12.5px]"
        />
        <input
          type="url"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          placeholder="https://api.seuservico.com/endpoint"
          className="h-9 flex-2 min-w-[240px] rounded-xl border border-[#E5E7EB] bg-[#F8F9FB] px-3 text-[12.5px]"
        />
        <button
          type="submit"
          className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#4F6BFF] px-4 text-[12.5px] font-semibold text-white hover:bg-[#3E58E6]"
        >
          <Plus className="h-4 w-4" /> Cadastrar HTTP Tool
        </button>
      </form>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
        {tools.map((t) => (
          <div
            key={t.id}
            className="flex flex-col justify-between rounded-2xl border border-[#ECEEF2] bg-white p-5"
          >
            <div>
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-2 font-mono text-[13px] font-bold text-[#111827]">
                  <Wrench className="h-4 w-4 text-[#4F6BFF]" />
                  {t.name}
                </span>
                <span className="rounded-full bg-[#EEF2FF] px-2.5 py-0.5 text-[10.5px] font-semibold uppercase text-[#4F6BFF]">
                  {t.tool_type}
                </span>
              </div>
              <p className="mt-2 text-[12.5px] text-[#6B7280]">{t.description}</p>
              {t.endpoint && (
                <div className="mt-2 truncate rounded-lg bg-[#F8F9FB] px-2.5 py-1.5 font-mono text-[11px] text-[#4B5563]">
                  {t.endpoint}
                </div>
              )}
            </div>

            {t.tool_type === 'http_webhook' && (
              <div className="mt-4 flex items-center justify-between border-t border-[#F1F3F6] pt-3">
                {testedId === t.id ? (
                  <span className="inline-flex items-center gap-1 text-[12px] font-semibold text-[#16A34A]">
                    <CheckCircle2 className="h-3.5 w-3.5" /> HTTP 200 OK
                  </span>
                ) : (
                  <span className="text-[11.5px] text-[#9CA3AF]">Pronta para teste</span>
                )}
                <button
                  type="button"
                  onClick={() => setTestedId(t.id)}
                  className="inline-flex items-center gap-1 rounded-xl border border-[#E5E7EB] px-3 py-1.5 text-[12px] font-semibold text-[#374151] hover:border-[#4F6BFF]/40 hover:bg-[#EEF2FF] hover:text-[#4F6BFF]"
                >
                  <Play className="h-3 w-3 text-[#4F6BFF]" /> Testar Tool
                </button>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

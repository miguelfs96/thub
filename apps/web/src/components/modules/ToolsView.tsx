import { useEffect, useState } from 'react';
import { Wrench, Plus, Play, Trash2, CheckCircle2, XCircle, Loader2, Shield } from 'lucide-react';
import { apiFetch, getAuthToken } from '../../lib/api';

interface ToolItem {
  id: string;
  name: string;
  description: string;
  tool_type: 'builtin' | 'http_webhook' | 'mcp';
  config_json?: {
    url?: string;
    method?: string;
    headers?: Record<string, string>;
  };
  is_active: boolean;
}

export function ToolsView() {
  const [tools, setTools] = useState<ToolItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [testingId, setTestingId] = useState<string | null>(null);
  const [testResults, setTestResults] = useState<
    Record<string, { ok: boolean; status?: number; latencyMs?: number; message: string }>
  >({});

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [method, setMethod] = useState<'GET' | 'POST' | 'PUT' | 'PATCH'>('POST');
  const [url, setUrl] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function loadTools() {
    if (!getAuthToken()) {
      setLoading(false);
      return;
    }
    try {
      const res = await apiFetch<{ tools: ToolItem[] }>('/tools');
      setTools(res.tools ?? []);
    } catch {
      // Ignora erro transitório
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadTools();
  }, []);

  async function handleAdd(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    const slug = name.trim().toLowerCase().replace(/[^a-z0-9_]/g, '_');
    if (!slug || !url.trim() || !description.trim()) {
      setFormError('Preencha nome técnico, descrição e URL do webhook.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await apiFetch<{ tool: ToolItem }>('/tools', {
        method: 'POST',
        body: JSON.stringify({
          name: slug,
          description: description.trim(),
          tool_type: 'http_webhook',
          config_json: {
            url: url.trim(),
            method,
          },
          input_schema_json: {
            type: 'object',
            properties: {
              payload: { type: 'object' },
            },
          },
          is_active: true,
        }),
      });
      setTools((prev) => [...prev, res.tool]);
      setName('');
      setDescription('');
      setUrl('');
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Erro ao cadastrar tool.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleTest(id: string) {
    setTestingId(id);
    try {
      const res = await apiFetch<{
        ok: boolean;
        status?: number;
        latencyMs?: number;
        error?: string;
      }>(`/tools/${id}/test`, {
        method: 'POST',
        body: JSON.stringify({ payload: { ping: true } }),
      });

      setTestResults((prev) => ({
        ...prev,
        [id]: {
          ok: res.ok,
          status: res.status,
          latencyMs: res.latencyMs,
          message: res.ok
            ? `HTTP ${res.status} (${res.latencyMs}ms)`
            : res.error ?? `Falha HTTP ${res.status}`,
        },
      }));
    } catch (err) {
      setTestResults((prev) => ({
        ...prev,
        [id]: {
          ok: false,
          message: err instanceof Error ? err.message : 'Erro ao testar tool.',
        },
      }));
    } finally {
      setTestingId(null);
    }
  }

  async function handleDelete(tool: ToolItem) {
    if (tool.name === 'pause_and_open_case') return;
    try {
      await apiFetch(`/tools/${tool.id}`, { method: 'DELETE' });
      setTools((prev) => prev.filter((t) => t.id !== tool.id));
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Erro ao remover tool.');
    }
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-[22px] font-bold tracking-tight text-[#111827]">
          Tools Dinâmicas &amp; MCP
        </h1>
        <p className="mt-0.5 text-[13px] text-[#6B7280]">
          Ferramentas nativas do sistema e webhooks HTTP customizados que os agentes de IA podem acionar durante o atendimento.
        </p>
      </div>

      {/* Formulário de Cadastro */}
      <form
        onSubmit={(e) => void handleAdd(e)}
        className="space-y-3 rounded-2xl border border-[#ECEEF2] bg-white p-4"
      >
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-12">
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Nome técnico (ex.: buscar_cep)"
            className="h-9 rounded-xl border border-[#E5E7EB] bg-[#F8F9FB] px-3 text-[12.5px] sm:col-span-3"
          />
          <select
            value={method}
            onChange={(e) => setMethod(e.target.value as 'GET' | 'POST' | 'PUT' | 'PATCH')}
            className="h-9 rounded-xl border border-[#E5E7EB] bg-[#F8F9FB] px-3 text-[12.5px] sm:col-span-2"
          >
            <option value="POST">POST</option>
            <option value="GET">GET</option>
            <option value="PUT">PUT</option>
            <option value="PATCH">PATCH</option>
          </select>
          <input
            type="url"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="https://api.seuservico.com/endpoint"
            className="h-9 rounded-xl border border-[#E5E7EB] bg-[#F8F9FB] px-3 text-[12.5px] sm:col-span-5"
          />
          <button
            type="submit"
            disabled={submitting}
            className="inline-flex h-9 items-center justify-center gap-1.5 rounded-xl bg-[#4F6BFF] px-4 text-[12.5px] font-semibold text-white hover:bg-[#3E58E6] disabled:opacity-60 sm:col-span-2"
          >
            {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
            Cadastrar
          </button>
        </div>

        <input
          type="text"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="Descrição para a IA saber quando usar esta tool (ex.: Consulta prazo e valor de frete pelo CEP do cliente)"
          className="h-9 w-full rounded-xl border border-[#E5E7EB] bg-[#F8F9FB] px-3 text-[12.5px]"
        />

        {formError && (
          <div className="text-[12px] font-medium text-[#DC2626]">{formError}</div>
        )}
      </form>

      {/* Lista em Tabela */}
      <div className="overflow-hidden rounded-2xl border border-[#ECEEF2] bg-white">
        <table className="w-full border-collapse text-left text-[13px]">
          <thead>
            <tr className="border-b border-[#F1F3F6] bg-[#F8F9FB] text-[12px] font-semibold text-[#6B7280]">
              <th className="px-5 py-3">Tool (Slug)</th>
              <th className="px-4 py-3">Tipo</th>
              <th className="px-4 py-3">Descrição &amp; Endpoint</th>
              <th className="px-4 py-3">Teste</th>
              <th className="px-5 py-3 text-right">Ações</th>
            </tr>
          </thead>

          <tbody className="divide-y divide-[#F3F4F6]">
            {loading ? (
              <tr>
                <td colSpan={5} className="py-10 text-center text-[#6B7280]">
                  Carregando tools...
                </td>
              </tr>
            ) : tools.length === 0 ? (
              <tr>
                <td colSpan={5} className="py-10 text-center text-[#6B7280]">
                  Nenhuma tool cadastrada.
                </td>
              </tr>
            ) : (
              tools.map((t) => {
                const testState = testResults[t.id];
                const isBuiltin = t.tool_type === 'builtin';

                return (
                  <tr key={t.id} className="hover:bg-[#F9FAFB]">
                    <td className="px-5 py-3.5 align-top">
                      <span className="inline-flex items-center gap-2 font-mono text-[12.5px] font-bold text-[#111827]">
                        <Wrench className="h-3.5 w-3.5 shrink-0 text-[#4F6BFF]" />
                        {t.name}
                      </span>
                    </td>

                    <td className="px-4 py-3.5 align-top">
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10.5px] font-semibold uppercase ${
                          isBuiltin
                            ? 'bg-[#EEF2FF] text-[#4F6BFF]'
                            : 'bg-[#DCFCE7] text-[#15803D]'
                        }`}
                      >
                        {isBuiltin && <Shield className="h-3 w-3" />}
                        {t.tool_type}
                      </span>
                    </td>

                    <td className="px-4 py-3.5 align-top">
                      <div className="text-[12.5px] text-[#374151]">{t.description}</div>
                      {t.config_json?.url && (
                        <div className="mt-1 font-mono text-[11px] text-[#6B7280]">
                          <span className="font-bold text-[#4F6BFF]">
                            {t.config_json.method ?? 'POST'}
                          </span>{' '}
                          {t.config_json.url}
                        </div>
                      )}
                    </td>

                    <td className="px-4 py-3.5 align-top">
                      {testState ? (
                        <span
                          className={`inline-flex items-center gap-1 text-[11.5px] font-semibold ${
                            testState.ok ? 'text-[#16A34A]' : 'text-[#DC2626]'
                          }`}
                        >
                          {testState.ok ? (
                            <CheckCircle2 className="h-3.5 w-3.5" />
                          ) : (
                            <XCircle className="h-3.5 w-3.5" />
                          )}
                          {testState.message}
                        </span>
                      ) : (
                        <span className="text-[11.5px] text-[#9CA3AF]">—</span>
                      )}
                    </td>

                    <td className="px-5 py-3.5 text-right align-top">
                      <div className="inline-flex items-center justify-end gap-1.5">
                        {t.tool_type === 'http_webhook' && (
                          <button
                            type="button"
                            disabled={testingId === t.id}
                            onClick={() => void handleTest(t.id)}
                            className="inline-flex items-center gap-1 rounded-lg border border-[#E5E7EB] bg-white px-2.5 py-1.5 text-[11.5px] font-semibold text-[#374151] hover:border-[#4F6BFF]/40 hover:bg-[#EEF2FF] hover:text-[#4F6BFF]"
                          >
                            {testingId === t.id ? (
                              <Loader2 className="h-3 w-3 animate-spin" />
                            ) : (
                              <Play className="h-3 w-3 text-[#4F6BFF]" />
                            )}
                            Testar
                          </button>
                        )}

                        {t.name !== 'pause_and_open_case' && (
                          <button
                            type="button"
                            onClick={() => void handleDelete(t)}
                            title="Deletar tool"
                            className="rounded-lg p-1.5 text-[#9CA3AF] hover:bg-[#FEE2E2] hover:text-[#DC2626]"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

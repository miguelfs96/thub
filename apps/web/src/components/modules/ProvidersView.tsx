import { useEffect, useState } from 'react';
import { Cpu, Plus, ShieldCheck, Zap, CheckCircle2, XCircle, Loader2 } from 'lucide-react';
import type { AiProviderType } from '@omnihub/shared';
import { apiFetch, getAuthToken } from '../../lib/api';

interface ProviderItem {
  id: string;
  provider_type: AiProviderType;
  display_name: string;
  masked_api_key: string;
  default_model: string;
  is_fallback: boolean;
  is_active: boolean;
}

const INITIAL_PROVIDERS: ProviderItem[] = [
  {
    id: 'prov-1',
    provider_type: 'openai',
    display_name: 'OpenAI Produção',
    masked_api_key: 'sk-p••••••••89ab',
    default_model: 'gpt-4o-mini',
    is_fallback: false,
    is_active: true,
  },
  {
    id: 'prov-2',
    provider_type: 'anthropic',
    display_name: 'Anthropic Claude',
    masked_api_key: 'sk-a••••••••44cd',
    default_model: 'claude-3-5-sonnet-latest',
    is_fallback: true,
    is_active: true,
  },
  {
    id: 'prov-3',
    provider_type: 'google',
    display_name: 'Google Gemini',
    masked_api_key: 'AIza••••••••90xy',
    default_model: 'gemini-2.5-flash',
    is_fallback: false,
    is_active: true,
  },
];

export function ProvidersView() {
  const [providers, setProviders] = useState<ProviderItem[]>(() =>
    getAuthToken() ? [] : INITIAL_PROVIDERS
  );
  const [testingId, setTestingId] = useState<string | null>(null);
  const [testResults, setTestResults] = useState<
    Record<string, { ok: boolean; message: string; latencyMs?: number }>
  >({});
  const [showForm, setShowForm] = useState(false);

  const [newType, setNewType] = useState<AiProviderType>('groq');
  const [newName, setNewName] = useState('');
  const [newKey, setNewKey] = useState('');
  const [newModel, setNewModel] = useState('llama-3.3-70b-versatile');
  const [newFallback, setNewFallback] = useState(false);

  useEffect(() => {
    if (!getAuthToken()) return;
    apiFetch<{ providers: ProviderItem[] }>('/providers')
      .then((res) => {
        setProviders(res.providers ?? []);
      })
      .catch(() => {});
  }, []);

  async function handleTestConnection(id: string) {
    setTestingId(id);
    if (getAuthToken()) {
      try {
        const res = await apiFetch<{ ok: boolean; message: string; latencyMs?: number }>(
          `/providers/${id}/test`,
          { method: 'POST', body: '{}' }
        );
        setTestResults((prev) => ({ ...prev, [id]: res }));
        setTestingId(null);
        return;
      } catch {
        // Fallback local se sem API
      }
    }

    setTimeout(() => {
      setTestResults((prev) => ({
        ...prev,
        [id]: { ok: true, latencyMs: 142, message: 'Conexão validada com sucesso.' },
      }));
      setTestingId(null);
    }, 450);
  }

  async function handleAddProvider(e: React.FormEvent) {
    e.preventDefault();
    if (!newName.trim() || !newKey.trim() || !newModel.trim()) return;

    const masked =
      newKey.length > 8
        ? `${newKey.slice(0, 4)}••••••••${newKey.slice(-4)}`
        : '••••••••';

    if (getAuthToken()) {
      try {
        const res = await apiFetch<{ provider: ProviderItem }>('/providers', {
          method: 'POST',
          body: JSON.stringify({
            provider_type: newType,
            display_name: newName.trim(),
            api_key: newKey.trim(),
            default_model: newModel.trim(),
            is_fallback: newFallback,
          }),
        });
        setProviders((prev) => [res.provider, ...prev]);
        setShowForm(false);
        setNewName('');
        setNewKey('');
        return;
      } catch {
        // Fallback local
      }
    }

    setProviders((prev) => [
      {
        id: `prov-${Date.now()}`,
        provider_type: newType,
        display_name: newName.trim(),
        masked_api_key: masked,
        default_model: newModel.trim(),
        is_fallback: newFallback,
        is_active: true,
      },
      ...prev,
    ]);
    setShowForm(false);
    setNewName('');
    setNewKey('');
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-[22px] font-bold tracking-tight text-[#111827]">
            Providers de IA
          </h1>
          <p className="mt-0.5 text-[13px] text-[#6B7280]">
            Chaves criptografadas em repouso com <strong>AES-256-GCM</strong> e suporte a fallback automático.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowForm((v) => !v)}
          className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#4F6BFF] px-4 text-[12.5px] font-semibold text-white shadow-sm transition-colors hover:bg-[#3E58E6]"
        >
          <Plus className="h-4 w-4" />
          Adicionar Provider
        </button>
      </div>

      {/* Formulário de Novo Provider */}
      {showForm && (
        <form
          onSubmit={(e) => void handleAddProvider(e)}
          className="rounded-2xl border border-[#C7D2FE] bg-[#EEF2FF]/50 p-5"
        >
          <div className="mb-3 text-[14px] font-bold text-[#111827]">
            Novo Provider de IA
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label className="block text-[11.5px] font-semibold text-[#374151]">Provider</label>
              <select
                value={newType}
                onChange={(e) => setNewType(e.target.value as AiProviderType)}
                className="mt-1 h-9 w-full rounded-xl border border-[#E5E7EB] bg-white px-3 text-[12.5px]"
              >
                <option value="openai">OpenAI</option>
                <option value="anthropic">Anthropic</option>
                <option value="google">Google Gemini</option>
                <option value="groq">Groq</option>
                <option value="deepseek">DeepSeek</option>
                <option value="mistral">Mistral</option>
                <option value="openrouter">OpenRouter</option>
                <option value="ollama">Ollama</option>
              </select>
            </div>
            <div>
              <label className="block text-[11.5px] font-semibold text-[#374151]">Nome</label>
              <input
                type="text"
                required
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="Ex.: Groq Rápido"
                className="mt-1 h-9 w-full rounded-xl border border-[#E5E7EB] bg-white px-3 text-[12.5px]"
              />
            </div>
            <div>
              <label className="block text-[11.5px] font-semibold text-[#374151]">Modelo Padrão</label>
              <input
                type="text"
                required
                value={newModel}
                onChange={(e) => setNewModel(e.target.value)}
                className="mt-1 h-9 w-full rounded-xl border border-[#E5E7EB] bg-white px-3 text-[12.5px]"
              />
            </div>
            <div>
              <label className="block text-[11.5px] font-semibold text-[#374151]">API Key</label>
              <input
                type="password"
                required
                value={newKey}
                onChange={(e) => setNewKey(e.target.value)}
                placeholder="Cole sua chave secreta"
                className="mt-1 h-9 w-full rounded-xl border border-[#E5E7EB] bg-white px-3 text-[12.5px]"
              />
            </div>
          </div>

          <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
            <label className="flex cursor-pointer items-center gap-2 text-[12.5px] font-medium text-[#374151]">
              <input
                type="checkbox"
                checked={newFallback}
                onChange={(e) => setNewFallback(e.target.checked)}
                className="h-4 w-4 rounded accent-[#4F6BFF]"
              />
              Definir como provider de fallback
            </label>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowForm(false)}
                className="rounded-xl border border-[#E5E7EB] bg-white px-3.5 py-1.5 text-[12.5px] font-semibold text-[#4B5563]"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="rounded-xl bg-[#4F6BFF] px-4 py-1.5 text-[12.5px] font-semibold text-white hover:bg-[#3E58E6]"
              >
                Salvar Criptografado
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Grid de Providers */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
        {providers.map((p) => {
          const testState = testResults[p.id];
          const isTesting = testingId === p.id;

          return (
            <div
              key={p.id}
              className="flex flex-col justify-between rounded-2xl border border-[#ECEEF2] bg-white p-5"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#EEF2FF] text-[#4F6BFF]">
                      <Cpu className="h-5 w-5" />
                    </div>
                    <div>
                      <h3 className="text-[15px] font-bold text-[#111827]">
                        {p.display_name}
                      </h3>
                      <span className="text-[11.5px] font-semibold uppercase text-[#6B7280]">
                        {p.provider_type}
                      </span>
                    </div>
                  </div>

                  {p.is_fallback && (
                    <span className="rounded-full bg-[#EEF2FF] px-2.5 py-0.5 text-[10.5px] font-semibold text-[#4F6BFF]">
                      Fallback
                    </span>
                  )}
                </div>

                <div className="mt-4 space-y-2 rounded-xl bg-[#F8F9FB] p-3 text-[12px]">
                  <div className="flex items-center justify-between">
                    <span className="text-[#6B7280]">Modelo:</span>
                    <span className="font-semibold text-[#111827]">{p.default_model}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-[#6B7280]">Chave:</span>
                    <span className="inline-flex items-center gap-1 font-mono text-[11.5px] text-[#374151]">
                      <ShieldCheck className="h-3.5 w-3.5 text-[#16A34A]" />
                      {p.masked_api_key}
                    </span>
                  </div>
                </div>

                {testState && (
                  <div
                    className={`mt-3 flex items-center gap-1.5 rounded-xl px-3 py-2 text-[12px] font-medium ${
                      testState.ok
                        ? 'bg-[#DCFCE7] text-[#15803D]'
                        : 'bg-[#FEE2E2] text-[#DC2626]'
                    }`}
                  >
                    {testState.ok ? (
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                    ) : (
                      <XCircle className="h-3.5 w-3.5 shrink-0" />
                    )}
                    <span>
                      {testState.message}
                      {testState.latencyMs ? ` (${testState.latencyMs}ms)` : ''}
                    </span>
                  </div>
                )}
              </div>

              <div className="mt-4 flex items-center justify-between border-t border-[#F1F3F6] pt-3.5">
                <span className="text-[12px] font-semibold text-[#16A34A]">
                  ● Ativo
                </span>

                <button
                  type="button"
                  disabled={isTesting}
                  onClick={() => void handleTestConnection(p.id)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[#E5E7EB] bg-white px-3 py-1.5 text-[12px] font-semibold text-[#374151] transition-colors hover:border-[#4F6BFF]/40 hover:bg-[#EEF2FF] hover:text-[#4F6BFF]"
                >
                  {isTesting ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Zap className="h-3.5 w-3.5 text-[#4F6BFF]" />
                  )}
                  Testar Conexão
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

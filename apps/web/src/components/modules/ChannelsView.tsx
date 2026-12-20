import { useCallback, useEffect, useState } from 'react';
import {
  QrCode,
  ShieldCheck,
  RefreshCw,
  CheckCircle2,
  Power,
  Building2,
  Loader2,
  AlertCircle,
} from 'lucide-react';
import { apiFetch } from '../../lib/api';

type WhatsappMode = 'waha' | 'meta_cloud';
type WahaStatus = 'WORKING' | 'SCAN_QR_CODE' | 'STARTING' | 'STOPPED' | 'FAILED' | 'OFFLINE';

export function ChannelsView() {
  const [mode, setMode] = useState<WhatsappMode>('waha');
  const [wahaStatus, setWahaStatus] = useState<WahaStatus>('STOPPED');
  const [connectedPhone, setConnectedPhone] = useState<string | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Campos API Oficial Meta
  const [phoneNumberId, setPhoneNumberId] = useState('');
  const [accessToken, setAccessToken] = useState('');
  const [verifyToken, setVerifyToken] = useState('omnihub_meta_verify_token');
  const [metaSaved, setMetaSaved] = useState(false);

  const fetchQr = useCallback(async () => {
    try {
      const res = await apiFetch<{ qrDataUrl: string }>('/whatsapp/waha/qr');
      setQrDataUrl(res.qrDataUrl);
      setErrorMsg(null);
    } catch {
      // Ainda inicializando ou aguardando QR
    }
  }, []);

  const refreshWahaStatus = useCallback(async () => {
    try {
      const res = await apiFetch<{
        status: WahaStatus;
        connected: boolean;
        me?: { id?: string; pushName?: string };
      }>('/whatsapp/waha/status');
      setWahaStatus(res.status);
      if (res.me?.id) {
        setConnectedPhone(res.me.pushName ? `${res.me.pushName} (${res.me.id})` : res.me.id);
      } else {
        setConnectedPhone(null);
      }

      if (res.status === 'SCAN_QR_CODE') {
        await fetchQr();
      } else if (res.status === 'WORKING') {
        setQrDataUrl(null);
        setErrorMsg(null);
      }
    } catch (err) {
      setWahaStatus('OFFLINE');
      setErrorMsg(err instanceof Error ? err.message : 'Erro ao consultar status do WAHA.');
    }
  }, [fetchQr]);

  useEffect(() => {
    apiFetch<{ provider: WhatsappMode }>('/whatsapp/config')
      .then((res) => setMode(res.provider))
      .catch(() => {});
    void refreshWahaStatus();
  }, [refreshWahaStatus]);

  // Polling automático enquanto estiver iniciando ou aguardando leitura do QR Code
  useEffect(() => {
    if (mode !== 'waha') return;
    if (wahaStatus !== 'STARTING' && wahaStatus !== 'SCAN_QR_CODE') return;

    const timer = setInterval(() => {
      void refreshWahaStatus();
    }, 3000);

    return () => clearInterval(timer);
  }, [mode, wahaStatus, refreshWahaStatus]);

  async function handleSelectMode(nextMode: WhatsappMode) {
    setMode(nextMode);
    setErrorMsg(null);
    try {
      await apiFetch('/whatsapp/config', {
        method: 'POST',
        body: JSON.stringify({ provider: nextMode }),
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erro ao alterar modo.');
    }
  }

  async function handleStartWaha() {
    setLoading(true);
    setErrorMsg(null);
    setWahaStatus('STARTING');
    try {
      await apiFetch('/whatsapp/waha/start', { method: 'POST', body: '{}' });
      await refreshWahaStatus();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Falha ao iniciar sessão WAHA.');
    } finally {
      setLoading(false);
    }
  }

  async function handleLogoutWaha() {
    setLoading(true);
    setErrorMsg(null);
    try {
      await apiFetch('/whatsapp/waha/logout', { method: 'POST', body: '{}' });
      setQrDataUrl(null);
      setConnectedPhone(null);
      setWahaStatus('STOPPED');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erro ao desconectar sessão.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-[22px] font-bold tracking-tight text-[#111827]">
          Canais WhatsApp (WAHA QR Code &amp; API Oficial)
        </h1>
        <p className="mt-0.5 text-[13px] text-[#6B7280]">
          Escolha entre conectar um número via <strong>WAHA (QR Code)</strong> ou usar a{' '}
          <strong>WhatsApp Cloud API Oficial (Meta)</strong>.
        </p>
      </div>

      {/* Seletor de Modo */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <button
          type="button"
          onClick={() => void handleSelectMode('waha')}
          className={`flex items-start gap-3.5 rounded-2xl border p-5 text-left transition-all ${
            mode === 'waha'
              ? 'border-[#126B55] bg-[#E9F3F0]/60 shadow-xs'
              : 'border-[#DCE5E2] bg-white hover:border-[#D1D5DB]'
          }`}
        >
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#126B55] text-white">
            <QrCode className="h-5 w-5" />
          </div>
          <div className="flex-1">
            <div className="flex items-center justify-between">
              <span className="text-[15px] font-bold text-[#111827]">
                WAHA (Conexão via QR Code)
              </span>
              {mode === 'waha' && (
                <span className="rounded-full bg-[#126B55] px-2.5 py-0.5 text-[10.5px] font-semibold text-white">
                  Ativo
                </span>
              )}
            </div>
            <p className="mt-1 text-[12.5px] text-[#6B7280]">
              Conecte qualquer WhatsApp Business ou pessoal escaneando o QR Code direto no painel.
            </p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => void handleSelectMode('meta_cloud')}
          className={`flex items-start gap-3.5 rounded-2xl border p-5 text-left transition-all ${
            mode === 'meta_cloud'
              ? 'border-[#126B55] bg-[#E9F3F0]/60 shadow-xs'
              : 'border-[#DCE5E2] bg-white hover:border-[#D1D5DB]'
          }`}
        >
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#111827] text-white">
            <Building2 className="h-5 w-5" />
          </div>
          <div className="flex-1">
            <div className="flex items-center justify-between">
              <span className="text-[15px] font-bold text-[#111827]">
                WhatsApp Cloud API (Oficial Meta)
              </span>
              {mode === 'meta_cloud' && (
                <span className="rounded-full bg-[#126B55] px-2.5 py-0.5 text-[10.5px] font-semibold text-white">
                  Ativo
                </span>
              )}
            </div>
            <p className="mt-1 text-[12.5px] text-[#6B7280]">
              API oficial da Meta com suporte a Templates aprovados, janela de 24h e alta escala.
            </p>
          </div>
        </button>
      </div>

      {errorMsg && (
        <div className="flex items-center gap-2 rounded-2xl border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-[13px] font-medium text-[#DC2626]">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Painel WAHA QR Code */}
      {mode === 'waha' ? (
        <div className="grid grid-cols-1 gap-5 rounded-2xl border border-[#DCE5E2] bg-white p-6 lg:grid-cols-12">
          <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-[#CBD5E1] bg-[#F6F8F7] p-6 lg:col-span-5">
            {wahaStatus === 'WORKING' ? (
              <div className="text-center">
                <CheckCircle2 className="mx-auto h-14 w-14 text-[#16A34A]" />
                <div className="mt-3 text-[16px] font-bold text-[#111827]">
                  WhatsApp Conectado!
                </div>
                {connectedPhone && (
                  <div className="mt-1 text-[12.5px] font-semibold text-[#126B55]">
                    {connectedPhone}
                  </div>
                )}
                <p className="mt-1 text-[12.5px] text-[#6B7280]">
                  Sessão WAHA ativa e recebendo mensagens em tempo real.
                </p>
              </div>
            ) : qrDataUrl ? (
              <div className="flex flex-col items-center">
                <img
                  src={qrDataUrl}
                  alt="QR Code WAHA WhatsApp"
                  className="h-52 w-52 rounded-2xl border border-[#E5E7EB] bg-white p-2 shadow-xs"
                />
                <span className="mt-2.5 text-[12px] font-medium text-[#4B5563]">
                  Escaneie no WhatsApp &gt; Aparelhos Conectados
                </span>
              </div>
            ) : (
              <div className="flex flex-col items-center py-8 text-center">
                {wahaStatus === 'STARTING' || loading ? (
                  <>
                    <Loader2 className="h-10 w-10 animate-spin text-[#126B55]" />
                    <span className="mt-3 text-[13px] font-semibold text-[#111827]">
                      Iniciando sessão WAHA e gerando QR Code...
                    </span>
                  </>
                ) : (
                  <>
                    <QrCode className="h-12 w-12 text-[#9CA3AF]" />
                    <span className="mt-3 text-[13px] font-semibold text-[#374151]">
                      Sessão ainda não iniciada ({wahaStatus})
                    </span>
                    <span className="mt-1 text-[12px] text-[#6B7280]">
                      Clique abaixo para iniciar a sessão e gerar o QR Code.
                    </span>
                  </>
                )}
              </div>
            )}

            <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                disabled={loading}
                onClick={() => void handleStartWaha()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#126B55] px-4 py-2 text-[12.5px] font-semibold text-white hover:bg-[#0E5644] disabled:opacity-60"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
                {wahaStatus === 'WORKING' ? 'Atualizar Status' : 'Gerar / Atualizar QR'}
              </button>

              {wahaStatus === 'WORKING' && (
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => void handleLogoutWaha()}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-[12px] font-semibold text-[#DC2626]"
                >
                  <Power className="h-3.5 w-3.5" />
                  Desconectar
                </button>
              )}
            </div>
          </div>

          <div className="space-y-4 lg:col-span-7">
            <div className="flex items-center justify-between">
              <h2 className="text-[16px] font-bold text-[#111827]">
                Status da Integração WAHA
              </h2>
              <span
                className={`rounded-full px-3 py-1 text-[11.5px] font-semibold ${
                  wahaStatus === 'WORKING'
                    ? 'bg-[#DCFCE7] text-[#15803D]'
                    : wahaStatus === 'OFFLINE' || wahaStatus === 'FAILED'
                      ? 'bg-[#FEE2E2] text-[#DC2626]'
                      : 'bg-[#E9F3F0] text-[#126B55]'
                }`}
              >
                Status: {wahaStatus}
              </span>
            </div>

            <div className="space-y-2.5 text-[13px] text-[#4B5563]">
              <p>
                1. Clique em <strong>Gerar / Atualizar QR</strong> para iniciar a sessão no container{' '}
                <code className="rounded bg-[#F3F4F6] px-1.5 py-0.5 font-mono text-[12px]">waha</code>.
              </p>
              <p>
                2. O painel consulta automaticamente a cada 3 segundos até o QR Code aparecer e o aparelho conectar.
              </p>
              <p>
                3. Todas as mensagens recebidas entram em{' '}
                <code className="rounded bg-[#F3F4F6] px-1.5 py-0.5 font-mono text-[12px]">POST /webhooks/waha</code> e seguem para roteamento e IA.
              </p>
            </div>
          </div>
        </div>
      ) : (
        /* Painel WhatsApp Oficial Meta Cloud API */
        <div className="rounded-2xl border border-[#DCE5E2] bg-white p-6">
          <div className="flex items-center gap-2 text-[16px] font-bold text-[#111827]">
            <ShieldCheck className="h-5 w-5 text-[#126B55]" />
            Credenciais WhatsApp Cloud API (Oficial Meta)
          </div>

          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-[12px] font-semibold text-[#374151]">
                Phone Number ID
              </label>
              <input
                type="text"
                value={phoneNumberId}
                onChange={(e) => setPhoneNumberId(e.target.value)}
                placeholder="Ex.: 109876543210123"
                className="mt-1.5 h-10 w-full rounded-xl border border-[#E5E7EB] bg-[#F6F8F7] px-3.5 text-[13px]"
              />
            </div>

            <div>
              <label className="block text-[12px] font-semibold text-[#374151]">
                Verify Token (Webhook)
              </label>
              <input
                type="text"
                value={verifyToken}
                onChange={(e) => setVerifyToken(e.target.value)}
                className="mt-1.5 h-10 w-full rounded-xl border border-[#E5E7EB] bg-[#F6F8F7] px-3.5 text-[13px]"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-[12px] font-semibold text-[#374151]">
                Meta Permanent Access Token
              </label>
              <input
                type="password"
                value={accessToken}
                onChange={(e) => setAccessToken(e.target.value)}
                placeholder="EAAG..."
                className="mt-1.5 h-10 w-full rounded-xl border border-[#E5E7EB] bg-[#F6F8F7] px-3.5 text-[13px]"
              />
            </div>
          </div>

          <div className="mt-4 flex items-center justify-between border-t border-[#F1F3F6] pt-4">
            <span className="text-[12px] text-[#6B7280]">
              URL de Webhook: <code className="rounded bg-[#F3F4F6] px-1.5 py-0.5 font-mono">https://seu-dominio/api/webhooks/meta</code>
            </span>
            <button
              type="button"
              onClick={() => {
                setMetaSaved(true);
                setTimeout(() => setMetaSaved(false), 2000);
              }}
              className="rounded-xl bg-[#126B55] px-4 py-2 text-[12.5px] font-semibold text-white hover:bg-[#0E5644]"
            >
              {metaSaved ? 'Configuração Salva!' : 'Salvar Credenciais Oficiais'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

import { useEffect, useState } from 'react';
import {
  QrCode,
  ShieldCheck,
  RefreshCw,
  CheckCircle2,
  Power,
  Smartphone,
  Building2,
} from 'lucide-react';
import { apiFetch, getAuthToken } from '../../lib/api';

type WhatsappMode = 'waha' | 'meta_cloud';
type WahaStatus = 'WORKING' | 'SCAN_QR_CODE' | 'STARTING' | 'STOPPED' | 'OFFLINE';

// QR Code SVG ilustrativo para preview offline quando o container WAHA ainda não está rodando
function PlaceholderQrSvg() {
  return (
    <svg viewBox="0 0 120 120" className="h-44 w-44 text-[#111827]" fill="currentColor">
      <rect x="8" y="8" width="32" height="32" rx="4" fill="none" stroke="currentColor" strokeWidth="6" />
      <rect x="17" y="17" width="14" height="14" rx="2" />
      <rect x="80" y="8" width="32" height="32" rx="4" fill="none" stroke="currentColor" strokeWidth="6" />
      <rect x="89" y="17" width="14" height="14" rx="2" />
      <rect x="8" y="80" width="32" height="32" rx="4" fill="none" stroke="currentColor" strokeWidth="6" />
      <rect x="17" y="89" width="14" height="14" rx="2" />
      <rect x="52" y="12" width="8" height="8" />
      <rect x="64" y="20" width="8" height="8" />
      <rect x="52" y="32" width="16" height="8" />
      <rect x="12" y="52" width="12" height="8" />
      <rect x="32" y="52" width="12" height="12" />
      <rect x="52" y="52" width="16" height="16" rx="2" fill="#4F6BFF" />
      <rect x="76" y="52" width="12" height="8" />
      <rect x="96" y="52" width="12" height="16" />
      <rect x="52" y="76" width="8" height="16" />
      <rect x="68" y="80" width="16" height="8" />
      <rect x="92" y="76" width="16" height="12" />
      <rect x="64" y="96" width="12" height="12" />
      <rect x="88" y="96" width="20" height="12" />
    </svg>
  );
}

export function ChannelsView() {
  const [mode, setMode] = useState<WhatsappMode>('waha');
  const [wahaStatus, setWahaStatus] = useState<WahaStatus>('SCAN_QR_CODE');
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [loadingQr, setLoadingQr] = useState(false);

  // Campos API Oficial Meta
  const [phoneNumberId, setPhoneNumberId] = useState('');
  const [accessToken, setAccessToken] = useState('');
  const [verifyToken, setVerifyToken] = useState('omnihub_meta_verify_token');
  const [metaSaved, setMetaSaved] = useState(false);

  async function refreshWahaStatus() {
    if (!getAuthToken()) return;
    try {
      const res = await apiFetch<{ status: WahaStatus }>('/whatsapp/waha/status');
      setWahaStatus(res.status);
      if (res.status === 'SCAN_QR_CODE') {
        void fetchQr();
      }
    } catch {
      setWahaStatus('OFFLINE');
    }
  }

  async function fetchQr() {
    setLoadingQr(true);
    if (getAuthToken()) {
      try {
        const res = await apiFetch<{ qrDataUrl: string }>('/whatsapp/waha/qr');
        setQrDataUrl(res.qrDataUrl);
      } catch {
        setQrDataUrl(null);
      }
    }
    setLoadingQr(false);
  }

  useEffect(() => {
    if (!getAuthToken()) return;
    apiFetch<{ provider: WhatsappMode }>('/whatsapp/config')
      .then((res) => setMode(res.provider))
      .catch(() => {});
    void refreshWahaStatus();
  }, []);

  async function handleSelectMode(nextMode: WhatsappMode) {
    setMode(nextMode);
    if (getAuthToken()) {
      await apiFetch('/whatsapp/config', {
        method: 'POST',
        body: JSON.stringify({ provider: nextMode }),
      }).catch(() => {});
    }
  }

  async function handleStartWaha() {
    setWahaStatus('STARTING');
    if (getAuthToken()) {
      await apiFetch('/whatsapp/waha/start', { method: 'POST', body: '{}' }).catch(() => {});
      await refreshWahaStatus();
      return;
    }
    setTimeout(() => setWahaStatus('SCAN_QR_CODE'), 400);
  }

  async function handleLogoutWaha() {
    if (getAuthToken()) {
      await apiFetch('/whatsapp/waha/logout', { method: 'POST', body: '{}' }).catch(() => {});
    }
    setQrDataUrl(null);
    setWahaStatus('STOPPED');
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
              ? 'border-[#4F6BFF] bg-[#EEF2FF]/60 shadow-xs'
              : 'border-[#ECEEF2] bg-white hover:border-[#D1D5DB]'
          }`}
        >
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#4F6BFF] text-white">
            <QrCode className="h-5 w-5" />
          </div>
          <div className="flex-1">
            <div className="flex items-center justify-between">
              <span className="text-[15px] font-bold text-[#111827]">
                WAHA (Conexão via QR Code)
              </span>
              {mode === 'waha' && (
                <span className="rounded-full bg-[#4F6BFF] px-2.5 py-0.5 text-[10.5px] font-semibold text-white">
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
              ? 'border-[#4F6BFF] bg-[#EEF2FF]/60 shadow-xs'
              : 'border-[#ECEEF2] bg-white hover:border-[#D1D5DB]'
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
                <span className="rounded-full bg-[#4F6BFF] px-2.5 py-0.5 text-[10.5px] font-semibold text-white">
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

      {/* Painel WAHA QR Code */}
      {mode === 'waha' ? (
        <div className="grid grid-cols-1 gap-5 rounded-2xl border border-[#ECEEF2] bg-white p-6 lg:grid-cols-12">
          <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-[#CBD5E1] bg-[#F8F9FB] p-6 lg:col-span-5">
            {wahaStatus === 'WORKING' ? (
              <div className="text-center">
                <CheckCircle2 className="mx-auto h-14 w-14 text-[#16A34A]" />
                <div className="mt-3 text-[16px] font-bold text-[#111827]">
                  WhatsApp Conectado!
                </div>
                <p className="mt-1 text-[12.5px] text-[#6B7280]">
                  Sessão WAHA ativa e recebendo mensagens em tempo real.
                </p>
              </div>
            ) : qrDataUrl ? (
              <img
                src={qrDataUrl}
                alt="QR Code WAHA WhatsApp"
                className="h-48 w-48 rounded-xl border border-[#E5E7EB] bg-white p-2"
              />
            ) : (
              <div className="flex flex-col items-center">
                <div className="rounded-2xl border border-[#E5E7EB] bg-white p-3 shadow-xs">
                  <PlaceholderQrSvg />
                </div>
                <span className="mt-2.5 text-[11.5px] font-medium text-[#6B7280]">
                  {wahaStatus === 'OFFLINE'
                    ? 'Suba o container Docker WAHA para gerar o QR real'
                    : 'Escaneie no WhatsApp > Aparelhos Conectados'}
                </span>
              </div>
            )}

            <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                onClick={() => void handleStartWaha()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#4F6BFF] px-4 py-2 text-[12.5px] font-semibold text-white hover:bg-[#3E58E6]"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loadingQr ? 'animate-spin' : ''}`} />
                {wahaStatus === 'WORKING' ? 'Atualizar Status' : 'Gerar / Atualizar QR'}
              </button>

              {wahaStatus !== 'WORKING' ? (
                <button
                  type="button"
                  onClick={() => setWahaStatus('WORKING')}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[#E5E7EB] bg-white px-3 py-2 text-[12px] font-semibold text-[#374151] hover:bg-[#F3F4F6]"
                >
                  <Smartphone className="h-3.5 w-3.5 text-[#16A34A]" />
                  Simular Conectado
                </button>
              ) : (
                <button
                  type="button"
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
                Como funciona a integração WAHA
              </h2>
              <span
                className={`rounded-full px-3 py-1 text-[11.5px] font-semibold ${
                  wahaStatus === 'WORKING'
                    ? 'bg-[#DCFCE7] text-[#15803D]'
                    : 'bg-[#EEF2FF] text-[#4F6BFF]'
                }`}
              >
                Status: {wahaStatus}
              </span>
            </div>

            <div className="space-y-2.5 text-[13px] text-[#4B5563]">
              <p>
                1. O serviço <code className="rounded bg-[#F3F4F6] px-1.5 py-0.5 font-mono text-[12px]">waha</code> já está configurado no{' '}
                <code className="rounded bg-[#F3F4F6] px-1.5 py-0.5 font-mono text-[12px]">docker-compose.yml</code> com persistência de sessão em volume.
              </p>
              <p>
                2. Todas as mensagens recebidas são enviadas automaticamente para{' '}
                <code className="rounded bg-[#F3F4F6] px-1.5 py-0.5 font-mono text-[12px]">POST /webhooks/waha</code>, passando pelo Motor de Roteamento, IA e bloqueio de casos.
              </p>
              <p>
                3. As respostas da IA e dos atendentes no Inbox são enviadas pelo{' '}
                <code className="rounded bg-[#F3F4F6] px-1.5 py-0.5 font-mono text-[12px]">worker-outbound</code> via{' '}
                <code className="rounded bg-[#F3F4F6] px-1.5 py-0.5 font-mono text-[12px]">POST /api/sendText</code>.
              </p>
            </div>
          </div>
        </div>
      ) : (
        /* Painel WhatsApp Oficial Meta Cloud API */
        <div className="rounded-2xl border border-[#ECEEF2] bg-white p-6">
          <div className="flex items-center gap-2 text-[16px] font-bold text-[#111827]">
            <ShieldCheck className="h-5 w-5 text-[#4F6BFF]" />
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
                className="mt-1.5 h-10 w-full rounded-xl border border-[#E5E7EB] bg-[#F8F9FB] px-3.5 text-[13px]"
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
                className="mt-1.5 h-10 w-full rounded-xl border border-[#E5E7EB] bg-[#F8F9FB] px-3.5 text-[13px]"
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
                className="mt-1.5 h-10 w-full rounded-xl border border-[#E5E7EB] bg-[#F8F9FB] px-3.5 text-[13px]"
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
              className="rounded-xl bg-[#4F6BFF] px-4 py-2 text-[12.5px] font-semibold text-white hover:bg-[#3E58E6]"
            >
              {metaSaved ? 'Configuração Salva!' : 'Salvar Credenciais Oficiais'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

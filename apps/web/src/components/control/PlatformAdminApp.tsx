import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  Building2,
  CheckCircle2,
  Globe,
  LogOut,
  Plus,
  RefreshCw,
  Settings,
  Shield,
  Trash2,
  Users,
  AlertTriangle,
  Eye,
  ScrollText,
} from 'lucide-react';

interface TenantDomain {
  id: string;
  hostname: string;
  domain_type: 'subdomain' | 'custom';
  is_primary: boolean;
  verified_at: string | null;
  verification_token: string | null;
}

interface TenantItem {
  id: string;
  slug: string;
  display_name: string;
  status: 'provisioning' | 'active' | 'suspended' | 'deleting' | 'deleted';
  segment_profile: 'generic' | 'barbershop' | 'restaurant' | 'clinic';
  plan_label: string;
  admin_email: string | null;
  admin_name: string | null;
  quotas_json: { maxUsers?: number; maxChannels?: number; maxMessagesPerDay?: number };
  require_impersonation_approval: boolean;
  created_at: string;
  domains: TenantDomain[];
}

interface PlatformAdmin {
  id: string;
  email: string;
  name: string;
  role: 'OWNER' | 'ADMIN' | 'SUPPORT';
  status: 'invited' | 'active' | 'disabled';
  last_login_at: string | null;
  created_at: string;
}

interface AuditEvent {
  id: string;
  actor_email: string;
  tenant_id: string | null;
  action: string;
  reason: string | null;
  metadata_json: Record<string, unknown>;
  created_at: string;
}

interface PlatformSettings {
  baseDomain: string;
  maxTenantsPerNode: number;
  tenantCount: number;
  occupancyPct: number;
  capacityWarning: boolean;
}

type TabId = 'tenants' | 'admins' | 'settings' | 'audit';

const TOKEN_KEY = 'omnihub_platform_token';
const API_BASE = '/api';

const SEGMENT_LABELS: Record<TenantItem['segment_profile'], string> = {
  generic: 'Genérico',
  barbershop: 'Barbearia',
  restaurant: 'Restaurante',
  clinic: 'Clínica',
};

const STATUS_BADGE: Record<TenantItem['status'], string> = {
  active: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
  provisioning: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
  suspended: 'bg-rose-500/15 text-rose-300 border-rose-500/30',
  deleting: 'bg-zinc-500/15 text-zinc-300 border-zinc-500/30',
  deleted: 'bg-zinc-700/30 text-zinc-400 border-zinc-700',
};

async function controlFetch<T>(path: string, token: string, init?: RequestInit): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(init?.headers as Record<string, string> | undefined),
  };
  if (token.startsWith('op:')) {
    headers['x-control-operator-token'] = token.slice(3);
  } else {
    headers.Authorization = `Bearer ${token}`;
  }
  const res = await fetch(`${API_BASE}${path}`, { ...init, headers });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error((body as { error?: string }).error ?? `Erro HTTP ${res.status}`) as Error & { code?: string };
    err.code = (body as { code?: string }).code;
    throw err;
  }
  return body as T;
}

export function PlatformAdminApp() {
  const [token, setToken] = useState<string>(() => sessionStorage.getItem(TOKEN_KEY) ?? '');
  const [mustChangePassword, setMustChangePassword] = useState(false);
  const [currentPasswordInput, setCurrentPasswordInput] = useState('');
  const [newPasswordInput, setNewPasswordInput] = useState('');
  const [confirmPasswordInput, setConfirmPasswordInput] = useState('');
  const [tab, setTab] = useState<TabId>('tenants');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  // Login form
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [operatorTokenInput, setOperatorTokenInput] = useState('');
  const [useOperatorToken, setUseOperatorToken] = useState(false);

  // Data
  const [settings, setSettings] = useState<PlatformSettings | null>(null);
  const [tenants, setTenants] = useState<TenantItem[]>([]);
  const [admins, setAdmins] = useState<PlatformAdmin[]>([]);
  const [audit, setAudit] = useState<AuditEvent[]>([]);

  // New tenant form
  const [showNewTenant, setShowNewTenant] = useState(false);
  const [tName, setTName] = useState('');
  const [tSlug, setTSlug] = useState('');
  const [tSegment, setTSegment] = useState<TenantItem['segment_profile']>('barbershop');
  const [tPlan, setTPlan] = useState('standard');
  const [tCustomHost, setTCustomHost] = useState('');
  const [tAdminName, setTAdminName] = useState('');
  const [tAdminEmail, setTAdminEmail] = useState('');

  // Add domain inline
  const [domainInput, setDomainInput] = useState<Record<string, string>>({});

  // New admin form
  const [aName, setAName] = useState('');
  const [aEmail, setAEmail] = useState('');
  const [aRole, setARole] = useState<'OWNER' | 'ADMIN' | 'SUPPORT'>('ADMIN');
  const [aPassword, setAPassword] = useState('');

  // Settings form
  const [sBaseDomain, setSBaseDomain] = useState('tdeti.com.br');
  const [sMaxTenants, setSMaxTenants] = useState(4);

  const loadAll = useCallback(async (activeToken: string) => {
    setLoading(true);
    setError('');
    try {
      const [sRes, tRes, aRes, auRes] = await Promise.all([
        controlFetch<PlatformSettings>('/control/settings', activeToken),
        controlFetch<{ tenants: TenantItem[] }>('/control/tenants', activeToken),
        controlFetch<{ admins: PlatformAdmin[] }>('/control/admins', activeToken).catch(() => ({ admins: [] })),
        controlFetch<{ events: AuditEvent[] }>('/control/audit', activeToken).catch(() => ({ events: [] })),
      ]);
      setSettings(sRes);
      setSBaseDomain(sRes.baseDomain);
      setSMaxTenants(sRes.maxTenantsPerNode);
      setTenants(tRes.tenants);
      setAdmins(aRes.admins);
      setAudit(auRes.events);
    } catch (err) {
      if ((err as { code?: string }).code === 'PASSWORD_CHANGE_REQUIRED') {
        setMustChangePassword(true);
        return;
      }
      setError(err instanceof Error ? err.message : 'Falha ao carregar painel de controle.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (token) void loadAll(token);
  }, [token, loadAll]);

  const handleLogin = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    if (useOperatorToken) {
      const next = `op:${operatorTokenInput.trim()}`;
      sessionStorage.setItem(TOKEN_KEY, next);
      setToken(next);
      return;
    }
    try {
      const res = await fetch(`${API_BASE}/control/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: loginEmail, password: loginPassword }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error((body as { error?: string }).error ?? 'Login inválido.');
      const nextToken = (body as { token: string; mustChangePassword?: boolean }).token;
      const needsChange = Boolean((body as { mustChangePassword?: boolean }).mustChangePassword);
      sessionStorage.setItem(TOKEN_KEY, nextToken);
      setCurrentPasswordInput(needsChange ? loginPassword : '');
      setMustChangePassword(needsChange);
      setToken(nextToken);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Falha no login.');
    }
  };

  const handleChangePassword = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    if (newPasswordInput.length < 12) {
      setError('A nova senha deve ter pelo menos 12 caracteres.');
      return;
    }
    if (newPasswordInput !== confirmPasswordInput) {
      setError('A confirmação não confere com a nova senha.');
      return;
    }
    try {
      await controlFetch('/control/auth/change-password', token, {
        method: 'POST',
        body: JSON.stringify({
          currentPassword: currentPasswordInput,
          newPassword: newPasswordInput,
        }),
      });
      setMustChangePassword(false);
      setCurrentPasswordInput('');
      setNewPasswordInput('');
      setConfirmPasswordInput('');
      setNotice('Senha alterada com sucesso! Acesso ao painel liberado.');
      await loadAll(token);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao alterar senha.');
    }
  };

  const handleLogout = () => {
    sessionStorage.removeItem(TOKEN_KEY);
    setToken('');
    setMustChangePassword(false);
    setTenants([]);
    setAdmins([]);
    setAudit([]);
    setSettings(null);
  };

  const handleCreateTenant = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    try {
      const res = await controlFetch<{
        tenant: { slug: string; hostname?: string };
        bootstrap?: { token: string; expiresAt: string };
      }>('/control/tenants', token, {
        method: 'POST',
        body: JSON.stringify({
          displayName: tName,
          slug: tSlug.toLowerCase().trim(),
          segmentProfile: tSegment,
          planLabel: tPlan,
          hostname: tCustomHost.trim() || undefined,
          domainType: tCustomHost.trim() ? 'custom' : 'subdomain',
          admin: { name: tAdminName, email: tAdminEmail },
        }),
      });
      setNotice(
        `Empresa "${res.tenant.slug}" criada (${res.tenant.hostname ?? 'sem host'}). Token inicial (exibido uma vez): ${res.bootstrap?.token ?? '—'}`
      );
      setShowNewTenant(false);
      setTName('');
      setTSlug('');
      setTCustomHost('');
      setTAdminName('');
      setTAdminEmail('');
      await loadAll(token);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao criar empresa.');
    }
  };

  const handleToggleTenantStatus = async (t: TenantItem) => {
    setError('');
    const nextStatus = t.status === 'active' ? 'suspended' : 'active';
    try {
      await controlFetch(`/control/tenants/${t.id}`, token, {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus }),
      });
      setNotice(`Empresa ${t.slug} marcada como ${nextStatus}.`);
      await loadAll(token);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao atualizar status.');
    }
  };

  const handleAddDomain = async (tenantId: string) => {
    const hostname = (domainInput[tenantId] ?? '').trim().toLowerCase();
    if (!hostname) return;
    setError('');
    try {
      await controlFetch(`/control/tenants/${tenantId}/domains`, token, {
        method: 'POST',
        body: JSON.stringify({ hostname, domainType: 'custom' }),
      });
      setDomainInput((prev) => ({ ...prev, [tenantId]: '' }));
      setNotice(`Domínio ${hostname} adicionado. Valide o DNS para ativar.`);
      await loadAll(token);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao adicionar domínio.');
    }
  };

  const handleVerifyDomain = async (tenantId: string, domainId: string) => {
    setError('');
    try {
      await controlFetch(`/control/tenants/${tenantId}/domains/${domainId}/verify`, token, { method: 'POST' });
      setNotice('Domínio marcado como verificado.');
      await loadAll(token);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao verificar domínio.');
    }
  };

  const handleDeleteDomain = async (tenantId: string, domainId: string) => {
    setError('');
    try {
      await controlFetch(`/control/tenants/${tenantId}/domains/${domainId}`, token, { method: 'DELETE' });
      await loadAll(token);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao remover domínio.');
    }
  };

  const handleImpersonate = async (t: TenantItem) => {
    const reason = window.prompt(`Motivo obrigatório para acessar os dados de "${t.display_name}" (mín. 5 caracteres):`);
    if (!reason || reason.trim().length < 5) return;
    setError('');
    try {
      const res = await controlFetch<{ banner: string; session: { id: string; status: string } }>(
        `/control/tenants/${t.id}/impersonate`,
        token,
        { method: 'POST', body: JSON.stringify({ reason: reason.trim() }) }
      );
      setNotice(`${res.banner} (status: ${res.session.status}, id: ${res.session.id})`);
      await loadAll(token);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao iniciar acesso de suporte.');
    }
  };

  const handleSaveSettings = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    try {
      await controlFetch('/control/settings', token, {
        method: 'PATCH',
        body: JSON.stringify({ baseDomain: sBaseDomain.trim().toLowerCase(), maxTenantsPerNode: Number(sMaxTenants) }),
      });
      setNotice('Configurações da plataforma atualizadas.');
      await loadAll(token);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao salvar configurações.');
    }
  };

  const handleCreateAdmin = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    try {
      const res = await controlFetch<{ admin: PlatformAdmin; invite?: { token: string } }>('/control/admins', token, {
        method: 'POST',
        body: JSON.stringify({
          name: aName,
          email: aEmail,
          role: aRole,
          ...(aPassword.trim() ? { password: aPassword.trim() } : {}),
        }),
      });
      setNotice(
        res.invite?.token
          ? `Admin ${res.admin.email} convidado. Token de convite: ${res.invite.token}`
          : `Admin ${res.admin.email} criado com sucesso.`
      );
      setAName('');
      setAEmail('');
      setAPassword('');
      await loadAll(token);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao criar administrador.');
    }
  };

  const handleToggleAdmin = async (admin: PlatformAdmin) => {
    setError('');
    const nextStatus = admin.status === 'disabled' ? 'active' : 'disabled';
    try {
      await controlFetch(`/control/admins/${admin.id}`, token, {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus }),
      });
      await loadAll(token);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao atualizar administrador.');
    }
  };

  if (!token) {
    return (
      <div className="min-h-screen bg-zinc-950 text-zinc-100 flex items-center justify-center p-4">
        <div className="w-full max-w-md rounded-2xl border border-zinc-800 bg-zinc-900/90 p-6 shadow-xl">
          <div className="flex items-center gap-3 mb-5">
            <div className="p-2 rounded-xl bg-emerald-500/15 text-emerald-400">
              <Shield className="w-6 h-6" />
            </div>
            <div>
              <h1 className="text-lg font-semibold">Admin da Plataforma</h1>
              <p className="text-xs text-zinc-400">Gestão de empresas, domínios, cotas e administradores</p>
            </div>
          </div>

          {error && (
            <div className="mb-4 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-sm text-rose-300">
              {error}
            </div>
          )}

          <form onSubmit={handleLogin} className="space-y-3">
            {useOperatorToken ? (
              <div>
                <label className="block text-xs text-zinc-400 mb-1">Token de operador (`CONTROL_OPERATOR_TOKEN`)</label>
                <input
                  type="password"
                  value={operatorTokenInput}
                  onChange={(e) => setOperatorTokenInput(e.target.value)}
                  className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm"
                  required
                />
              </div>
            ) : (
              <>
                <div>
                  <label className="block text-xs text-zinc-400 mb-1">E-mail</label>
                  <input
                    type="email"
                    value={loginEmail}
                    onChange={(e) => setLoginEmail(e.target.value)}
                    className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs text-zinc-400 mb-1">Senha</label>
                  <input
                    type="password"
                    value={loginPassword}
                    onChange={(e) => setLoginPassword(e.target.value)}
                    className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm"
                    required
                  />
                </div>
              </>
            )}

            <button
              type="submit"
              className="w-full rounded-lg bg-emerald-600 hover:bg-emerald-500 py-2 text-sm font-medium transition"
            >
              Entrar no painel
            </button>
          </form>

          <button
            type="button"
            onClick={() => setUseOperatorToken((v) => !v)}
            className="mt-4 text-xs text-zinc-400 hover:text-zinc-200 underline"
          >
            {useOperatorToken ? 'Entrar com e-mail e senha' : 'Usar token de operador'}
          </button>
        </div>
      </div>
    );
  }

  if (mustChangePassword) {
    return (
      <div className="min-h-screen bg-zinc-950 text-zinc-100 flex items-center justify-center p-4">
        <div className="w-full max-w-md rounded-2xl border border-zinc-800 bg-zinc-900/90 p-6 shadow-xl">
          <div className="flex items-center gap-3 mb-5">
            <div className="p-2 rounded-xl bg-amber-500/15 text-amber-400">
              <Shield className="w-6 h-6" />
            </div>
            <div>
              <h1 className="text-lg font-semibold">Troca obrigatória de senha</h1>
              <p className="text-xs text-zinc-400">Defina uma senha definitiva (mín. 12 caracteres) para liberar o painel.</p>
            </div>
          </div>

          {error && (
            <div className="mb-4 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-sm text-rose-300">
              {error}
            </div>
          )}

          <form onSubmit={handleChangePassword} className="space-y-3">
            <div>
              <label className="block text-xs text-zinc-400 mb-1">Senha temporária atual</label>
              <input
                type="password"
                value={currentPasswordInput}
                onChange={(e) => setCurrentPasswordInput(e.target.value)}
                className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm"
                required
              />
            </div>
            <div>
              <label className="block text-xs text-zinc-400 mb-1">Nova senha (mín. 12 caracteres)</label>
              <input
                type="password"
                value={newPasswordInput}
                onChange={(e) => setNewPasswordInput(e.target.value)}
                className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm"
                required
                minLength={12}
              />
            </div>
            <div>
              <label className="block text-xs text-zinc-400 mb-1">Confirmar nova senha</label>
              <input
                type="password"
                value={confirmPasswordInput}
                onChange={(e) => setConfirmPasswordInput(e.target.value)}
                className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm"
                required
                minLength={12}
              />
            </div>
            <button
              type="submit"
              className="w-full rounded-lg bg-emerald-600 hover:bg-emerald-500 py-2 text-sm font-medium transition"
            >
              Salvar nova senha e continuar
            </button>
          </form>

          <button
            type="button"
            onClick={handleLogout}
            className="mt-4 text-xs text-zinc-400 hover:text-zinc-200 underline"
          >
            Sair
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100">
      <header className="border-b border-zinc-800 bg-zinc-900/70 backdrop-blur sticky top-0 z-10">
        <div className="max-w-6xl mx-auto px-4 h-14 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <Shield className="w-5 h-5 text-emerald-400" />
            <span className="font-semibold text-sm">OmniHub Control Plane</span>
            {settings && (
              <span className="text-xs px-2 py-0.5 rounded-full bg-zinc-800 text-zinc-300">
                *.{settings.baseDomain}
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void loadAll(token)}
              className="p-2 rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800"
              title="Atualizar"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
            <button
              type="button"
              onClick={handleLogout}
              className="flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg border border-zinc-700 hover:bg-zinc-800"
            >
              <LogOut className="w-3.5 h-3.5" /> Sair
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 py-6 space-y-5">
        {settings && (
          <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-4 flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="text-xs text-zinc-400">Capacidade deste servidor</p>
              <p className="text-lg font-semibold">
                {settings.tenantCount} / {settings.maxTenantsPerNode} empresas ({settings.occupancyPct}%)
              </p>
            </div>
            <div className="flex-1 max-w-sm h-2.5 rounded-full bg-zinc-800 overflow-hidden">
              <div
                className={`h-full transition-all ${settings.capacityWarning ? 'bg-amber-400' : 'bg-emerald-500'}`}
                style={{ width: `${Math.min(settings.occupancyPct, 100)}%` }}
              />
            </div>
            {settings.capacityWarning && (
              <div className="flex items-center gap-1.5 text-xs text-amber-300">
                <AlertTriangle className="w-4 h-4" /> Ocupação ≥ 80%
              </div>
            )}
          </div>
        )}

        {error && (
          <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-sm text-rose-300">
            {error}
          </div>
        )}
        {notice && (
          <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-sm text-emerald-200 break-all">
            {notice}
          </div>
        )}

        <nav className="flex gap-2 border-b border-zinc-800 pb-2">
          {(
            [
              { id: 'tenants', label: 'Empresas', icon: Building2 },
              { id: 'admins', label: 'Administradores', icon: Users },
              { id: 'settings', label: 'Configurações', icon: Settings },
              { id: 'audit', label: 'Auditoria', icon: ScrollText },
            ] as const
          ).map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`flex items-center gap-2 px-3 py-1.5 rounded-lg text-sm transition ${
                tab === id ? 'bg-emerald-600 text-white' : 'text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100'
              }`}
            >
              <Icon className="w-4 h-4" /> {label}
            </button>
          ))}
        </nav>

        {tab === 'tenants' && (
          <section className="space-y-4">
            <div className="flex justify-between items-center">
              <h2 className="text-base font-medium">Empresas cadastradas</h2>
              <button
                type="button"
                onClick={() => setShowNewTenant((v) => !v)}
                className="flex items-center gap-1.5 text-sm px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500"
              >
                <Plus className="w-4 h-4" /> Nova empresa
              </button>
            </div>

            {showNewTenant && (
              <form
                onSubmit={handleCreateTenant}
                className="rounded-xl border border-zinc-800 bg-zinc-900 p-4 grid grid-cols-1 md:grid-cols-2 gap-3"
              >
                <input placeholder="Nome da empresa" value={tName} onChange={(e) => setTName(e.target.value)} required className="rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm" />
                <input placeholder="Slug (ex: barbearia-silva)" value={tSlug} onChange={(e) => setTSlug(e.target.value)} required className="rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm" />
                <select value={tSegment} onChange={(e) => setTSegment(e.target.value as TenantItem['segment_profile'])} className="rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm">
                  <option value="barbershop">Barbearia</option>
                  <option value="restaurant">Restaurante</option>
                  <option value="generic">Genérico</option>
                  <option value="clinic">Clínica (opcional)</option>
                </select>
                <input placeholder="Plano (ex: pro)" value={tPlan} onChange={(e) => setTPlan(e.target.value)} className="rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm" />
                <input placeholder={`Domínio próprio (opcional — senão ${tSlug || 'slug'}.${settings?.baseDomain ?? 'tdeti.com.br'})`} value={tCustomHost} onChange={(e) => setTCustomHost(e.target.value)} className="rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm md:col-span-2" />
                <input placeholder="Nome do admin inicial" value={tAdminName} onChange={(e) => setTAdminName(e.target.value)} required className="rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm" />
                <input type="email" placeholder="E-mail do admin inicial" value={tAdminEmail} onChange={(e) => setTAdminEmail(e.target.value)} required className="rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm" />
                <div className="md:col-span-2 flex justify-end gap-2">
                  <button type="button" onClick={() => setShowNewTenant(false)} className="px-3 py-1.5 rounded-lg border border-zinc-700 text-sm">Cancelar</button>
                  <button type="submit" className="px-4 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-sm font-medium">Criar empresa</button>
                </div>
              </form>
            )}

            <div className="space-y-3">
              {tenants.map((t) => (
                <div key={t.id} className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <h3 className="font-medium">{t.display_name}</h3>
                        <span className={`text-[11px] px-2 py-0.5 rounded-full border ${STATUS_BADGE[t.status]}`}>{t.status}</span>
                        <span className="text-[11px] px-2 py-0.5 rounded-full bg-zinc-800 text-zinc-300">{SEGMENT_LABELS[t.segment_profile]}</span>
                      </div>
                      <p className="text-xs text-zinc-400 mt-0.5">
                        slug: {t.slug} · plano: {t.plan_label} · admin: {t.admin_email ?? '—'}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <button type="button" onClick={() => void handleImpersonate(t)} className="flex items-center gap-1 text-xs px-2.5 py-1.5 rounded-lg border border-zinc-700 hover:bg-zinc-800">
                        <Eye className="w-3.5 h-3.5" /> Suporte
                      </button>
                      <button type="button" onClick={() => void handleToggleTenantStatus(t)} className="text-xs px-2.5 py-1.5 rounded-lg border border-zinc-700 hover:bg-zinc-800">
                        {t.status === 'active' ? 'Suspender' : 'Ativar'}
                      </button>
                    </div>
                  </div>

                  <div className="space-y-1.5 pt-2 border-t border-zinc-800/80">
                    <p className="text-xs text-zinc-400 flex items-center gap-1"><Globe className="w-3.5 h-3.5" /> Domínios</p>
                    <div className="flex flex-wrap gap-2">
                      {t.domains.map((d) => (
                        <div key={d.id} className="flex items-center gap-1.5 text-xs rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 py-1">
                          <span>{d.hostname}</span>
                          {d.verified_at ? (
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                          ) : (
                            <button type="button" onClick={() => void handleVerifyDomain(t.id, d.id)} className="text-amber-300 hover:underline">
                              Verificar
                            </button>
                          )}
                          <button type="button" onClick={() => void handleDeleteDomain(t.id, d.id)} className="text-zinc-500 hover:text-rose-400">
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      ))}
                    </div>
                    <div className="flex gap-2 max-w-md pt-1">
                      <input
                        placeholder="Adicionar domínio (ex: app.cliente.com.br)"
                        value={domainInput[t.id] ?? ''}
                        onChange={(e) => setDomainInput((p) => ({ ...p, [t.id]: e.target.value }))}
                        className="flex-1 rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 py-1 text-xs"
                      />
                      <button type="button" onClick={() => void handleAddDomain(t.id)} className="text-xs px-2.5 py-1 rounded-lg bg-zinc-800 hover:bg-zinc-700">
                        Adicionar
                      </button>
                    </div>
                  </div>
                </div>
              ))}
              {tenants.length === 0 && !loading && (
                <p className="text-sm text-zinc-500">Nenhuma empresa cadastrada ainda.</p>
              )}
            </div>
          </section>
        )}

        {tab === 'admins' && (
          <section className="space-y-4">
            <form onSubmit={handleCreateAdmin} className="rounded-xl border border-zinc-800 bg-zinc-900 p-4 grid grid-cols-1 md:grid-cols-4 gap-3">
              <input placeholder="Nome" value={aName} onChange={(e) => setAName(e.target.value)} required className="rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm" />
              <input type="email" placeholder="E-mail" value={aEmail} onChange={(e) => setAEmail(e.target.value)} required className="rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm" />
              <select value={aRole} onChange={(e) => setARole(e.target.value as 'OWNER' | 'ADMIN' | 'SUPPORT')} className="rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm">
                <option value="ADMIN">ADMIN</option>
                <option value="SUPPORT">SUPPORT</option>
                <option value="OWNER">OWNER</option>
              </select>
              <input type="password" placeholder="Senha inicial (opcional = convite)" value={aPassword} onChange={(e) => setAPassword(e.target.value)} className="rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm" />
              <div className="md:col-span-4 flex justify-end">
                <button type="submit" className="px-4 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-sm font-medium">Adicionar administrador</button>
              </div>
            </form>

            <div className="rounded-xl border border-zinc-800 divide-y divide-zinc-800 bg-zinc-900/60">
              {admins.map((a) => (
                <div key={a.id} className="px-4 py-3 flex items-center justify-between text-sm">
                  <div>
                    <p className="font-medium">{a.name} <span className="text-xs text-zinc-400">({a.role})</span></p>
                    <p className="text-xs text-zinc-400">{a.email} · {a.status}</p>
                  </div>
                  <button type="button" onClick={() => void handleToggleAdmin(a)} className="text-xs px-2.5 py-1 rounded-lg border border-zinc-700 hover:bg-zinc-800">
                    {a.status === 'disabled' ? 'Reativar' : 'Desativar'}
                  </button>
                </div>
              ))}
              {admins.length === 0 && <p className="px-4 py-3 text-sm text-zinc-500">Nenhum administrador listado.</p>}
            </div>
          </section>
        )}

        {tab === 'settings' && (
          <form onSubmit={handleSaveSettings} className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-4 max-w-lg space-y-4">
            <div>
              <label className="block text-xs text-zinc-400 mb-1">Domínio base dos subdomínios</label>
              <input value={sBaseDomain} onChange={(e) => setSBaseDomain(e.target.value)} required className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-xs text-zinc-400 mb-1">Limite máximo de empresas por servidor (`max_tenants_per_node`)</label>
              <input type="number" min={1} max={500} value={sMaxTenants} onChange={(e) => setSMaxTenants(Number(e.target.value))} required className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm" />
            </div>
            <button type="submit" className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-sm font-medium">Salvar configurações</button>
          </form>
        )}

        {tab === 'audit' && (
          <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 divide-y divide-zinc-800">
            {audit.map((ev) => (
              <div key={ev.id} className="px-4 py-2.5 text-xs flex flex-wrap justify-between gap-2">
                <div>
                  <span className="font-mono text-emerald-300">{ev.action}</span>{' '}
                  <span className="text-zinc-400">por {ev.actor_email}</span>
                  {ev.reason && <span className="text-amber-300"> — {ev.reason}</span>}
                </div>
                <span className="text-zinc-500">{new Date(ev.created_at).toLocaleString('pt-BR')}</span>
              </div>
            ))}
            {audit.length === 0 && <p className="px-4 py-3 text-sm text-zinc-500">Sem eventos de auditoria registrados.</p>}
          </div>
        )}
      </main>
    </div>
  );
}

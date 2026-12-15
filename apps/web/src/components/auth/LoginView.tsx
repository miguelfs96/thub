import { useState } from 'react';
import { Lock, Mail, Loader2, ArrowRight } from 'lucide-react';
import { apiFetch, setAuthSession, type AuthUserInfo } from '../../lib/api';

interface LoginViewProps {
  onSuccess: (user: AuthUserInfo) => void;
}

export function LoginView({ onSuccess }: LoginViewProps) {
  const [email, setEmail] = useState('admin@omnihub.local');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      const res = await apiFetch<{ token: string; user: AuthUserInfo }>('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email: email.trim(), password }),
      });
      setAuthSession(res.token, res.user);
      onSuccess(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Falha ao autenticar.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex min-h-screen w-full items-center justify-center bg-[#F4F5F7] p-4">
      <div className="w-full max-w-[420px] rounded-3xl border border-[#E5E7EB] bg-white p-8 shadow-[0_20px_50px_-15px_rgba(17,24,39,0.08)]">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-[#5B7BFF] to-[#3B55E6] text-white shadow-sm">
            <span className="text-[17px] font-extrabold">O</span>
          </div>
          <div>
            <h1 className="text-[20px] font-bold tracking-tight text-[#111827]">
              OmniHub
            </h1>
            <p className="text-[12px] text-[#6B7280]">
              Atendimento Omnichannel &amp; Studio de IA
            </p>
          </div>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="mt-7 space-y-4">
          <div>
            <label className="block text-[12px] font-semibold text-[#374151]">
              E-mail
            </label>
            <div className="relative mt-1.5">
              <Mail className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#9CA3AF]" />
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="admin@omnihub.local"
                className="h-11 w-full rounded-xl border border-[#E5E7EB] bg-[#F8F9FB] pr-4 pl-10 text-[13.5px] text-[#111827] focus:border-[#4F6BFF] focus:bg-white focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="block text-[12px] font-semibold text-[#374151]">
              Senha
            </label>
            <div className="relative mt-1.5">
              <Lock className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#9CA3AF]" />
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Digite sua senha"
                className="h-11 w-full rounded-xl border border-[#E5E7EB] bg-[#F8F9FB] pr-4 pl-10 text-[13.5px] text-[#111827] focus:border-[#4F6BFF] focus:bg-white focus:outline-none"
              />
            </div>
          </div>

          {error && (
            <div className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-2.5 text-[12.5px] font-medium text-[#DC2626]">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#4F6BFF] text-[13.5px] font-semibold text-white shadow-sm transition-colors hover:bg-[#3E58E6] disabled:opacity-60"
          >
            {loading ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <>
                <span>Entrar no Painel</span>
                <ArrowRight className="h-4 w-4" />
              </>
            )}
          </button>
        </form>
      </div>
    </div>
  );
}

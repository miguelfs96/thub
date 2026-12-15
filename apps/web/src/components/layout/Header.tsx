import { Search, Bell, Sparkles, LogOut } from 'lucide-react';
import type { ModuleId } from '../../types/navigation';
import type { AuthUserInfo } from '../../lib/api';

interface HeaderProps {
  activeModule: ModuleId;
  user: AuthUserInfo;
  searchQuery: string;
  onSearchChange: (value: string) => void;
  onOpenSettings: () => void;
  onOpenCases: () => void;
  onLogout: () => void;
}

export function Header({
  user,
  searchQuery,
  onSearchChange,
  onOpenSettings,
  onOpenCases,
  onLogout,
}: HeaderProps) {
  const initials = user.name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0].toUpperCase())
    .join('');
  return (
    <header className="flex h-16 shrink-0 items-center justify-between gap-4 border-b border-[#ECEEF2] bg-white px-6">
      {/* Left: Wide Search Bar (estilo PayFlow) */}
      <div className="relative w-full max-w-[380px]">
        <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#9CA3AF]" />
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => onSearchChange(e.target.value)}
          placeholder="Buscar conversas, agentes, casos..."
          className="h-9 w-full rounded-xl border border-[#E5E7EB] bg-[#F8F9FB] pr-4 pl-10 text-[13px] text-[#111827] placeholder-[#9CA3AF] transition-colors focus:border-[#4F6BFF] focus:bg-white focus:outline-none"
        />
      </div>

      {/* Right: Ask AI pill + Notification Bell + User Profile */}
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={onOpenSettings}
          className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[#E5E7EB] bg-white px-3.5 text-[12.5px] font-semibold text-[#111827] transition-colors hover:border-[#4F6BFF]/40 hover:bg-[#EEF2FF] hover:text-[#4F6BFF]"
        >
          <Sparkles className="h-3.5 w-3.5 text-[#4F6BFF]" />
          <span>Studio IA</span>
        </button>

        <button
          type="button"
          onClick={onOpenCases}
          title="Casos da IA pendentes"
          className="relative flex h-9 w-9 items-center justify-center rounded-xl border border-[#E5E7EB] bg-white text-[#4B5563] transition-colors hover:border-[#4F6BFF]/40 hover:bg-[#EEF2FF] hover:text-[#4F6BFF]"
        >
          <Bell className="h-4 w-4" />
          <span className="absolute top-2 right-2.5 h-1.5 w-1.5 rounded-full bg-[#EF4444]" />
        </button>

        <div className="h-5 w-px bg-[#E5E7EB]" />

        <div className="flex items-center gap-2.5 pl-1">
          <div className="flex h-9 w-9 items-center justify-center rounded-full bg-gradient-to-br from-[#4F6BFF] to-[#2E44C4] text-[12px] font-bold text-white">
            {initials || 'AD'}
          </div>
          <div className="hidden text-left sm:block">
            <div className="text-[13px] font-semibold leading-tight text-[#111827]">
              {user.name}
            </div>
            <div className="text-[11px] font-medium text-[#6B7280]">
              {user.role}
            </div>
          </div>
          <button
            type="button"
            onClick={onLogout}
            title="Sair"
            className="ml-1 flex h-8 w-8 items-center justify-center rounded-lg text-[#6B7280] transition-colors hover:bg-[#FEE2E2] hover:text-[#DC2626]"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </div>
    </header>
  );
}

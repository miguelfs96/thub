import { useEffect, useRef } from 'react';
import { Search, PanelLeft, ChevronRight, ArrowLeft } from 'lucide-react';
import { NAV_ITEMS, type ModuleId } from '../../types/navigation';

interface HeaderProps {
  history: ModuleId[];
  activeModule: ModuleId;
  onNavigate: (id: ModuleId) => void;
  onGoBack: () => void;
  onToggleSidebar: () => void;
  searchQuery: string;
  onSearchChange: (value: string) => void;
}

export function Header({
  history,
  activeModule,
  onNavigate,
  onGoBack,
  onToggleSidebar,
  searchQuery,
  onSearchChange,
}: HeaderProps) {
  const canGoBack = history.length > 1;
  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        searchRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  return (
    <header className="flex h-13 shrink-0 items-center justify-between gap-4 border-b border-[#ECEEF2]/80 bg-white/70 px-3 backdrop-blur-xs">
      {/* Esquerda: Botão Sidebar + Voltar + Breadcrumbs */}
      <div className="flex min-w-0 items-center gap-2">
        <button
          type="button"
          onClick={onToggleSidebar}
          aria-label="Recolher ou expandir menu lateral"
          title="Recolher / Expandir menu"
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[#6B7280] transition-colors hover:bg-[#ECEEF2] hover:text-[#111827]"
        >
          <PanelLeft className="h-4 w-4" />
        </button>

        <div className="h-4 w-px bg-[#E5E7EB]" aria-hidden="true" />

        {canGoBack && (
          <button
            type="button"
            onClick={onGoBack}
            aria-label="Voltar para a aba anterior"
            title="Voltar para a aba anterior"
            className="inline-flex h-7 shrink-0 items-center gap-1 rounded-lg px-2 text-[12px] font-medium text-[#6B7280] transition-colors hover:bg-[#ECEEF2] hover:text-[#111827]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Voltar</span>
          </button>
        )}

        <nav
          aria-label="Caminho percorrido"
          className="flex min-w-0 items-center gap-1 overflow-x-auto text-[13px]"
        >
          {history.map((modId, idx) => {
            const info = NAV_ITEMS.find((item) => item.id === modId);
            const isLast = idx === history.length - 1 && modId === activeModule;

            return (
              <div key={`${modId}-${idx}`} className="flex shrink-0 items-center gap-1">
                {idx > 0 && <ChevronRight className="h-3.5 w-3.5 text-[#9CA3AF]" aria-hidden="true" />}
                <button
                  type="button"
                  onClick={() => onNavigate(modId)}
                  aria-current={isLast ? 'page' : undefined}
                  className={`rounded-md px-2 py-1 transition-colors ${
                    isLast
                      ? 'bg-[#F3F4F6] font-semibold text-[#111827]'
                      : 'font-medium text-[#6B7280] hover:bg-[#ECEEF2] hover:text-[#4F6BFF]'
                  }`}
                >
                  {info?.label ?? modId}
                </button>
              </div>
            );
          })}
        </nav>
      </div>

      {/* Direita: Busca rápida com atalho Ctrl+K / ⌘K */}
      <div className="relative hidden w-72 sm:block">
        <Search
          className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[#9CA3AF]"
          aria-hidden="true"
        />
        <input
          ref={searchRef}
          type="search"
          value={searchQuery}
          onChange={(e) => onSearchChange(e.target.value)}
          placeholder="Buscar conversas ou módulos..."
          aria-label="Busca global"
          className="h-8.5 w-full rounded-lg border border-[#E5E7EB] bg-[#F8F9FB] pr-14 pl-8.5 text-[12.5px] text-[#111827] placeholder-[#9CA3AF] transition-colors focus:border-[#4F6BFF] focus:bg-white focus:outline-none"
        />
        {!searchQuery && (
          <kbd className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 rounded border border-[#E5E7EB] bg-white px-1.5 py-0.5 text-[10px] font-semibold text-[#6B7280]">
            Ctrl K
          </kbd>
        )}
      </div>
    </header>
  );
}

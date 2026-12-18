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

  return (
    <header className="flex h-12 shrink-0 items-center justify-between gap-4 px-3">
      {/* Esquerda: Botão Sidebar + Voltar + Caminho percorrido de menus (Breadcrumbs) */}
      <div className="flex min-w-0 items-center gap-2">
        <button
          type="button"
          onClick={onToggleSidebar}
          title="Recolher / Expandir menu"
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[#6B7280] transition-colors hover:bg-[#ECEEF2] hover:text-[#111827]"
        >
          <PanelLeft className="h-4 w-4" />
        </button>

        <div className="h-4 w-px bg-[#E5E7EB]" />

        {canGoBack && (
          <button
            type="button"
            onClick={onGoBack}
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
                {idx > 0 && <ChevronRight className="h-3.5 w-3.5 text-[#9CA3AF]" />}
                <button
                  type="button"
                  onClick={() => onNavigate(modId)}
                  className={`rounded-md px-2 py-1 transition-colors ${
                    isLast
                      ? 'font-semibold text-[#111827]'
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

      {/* Direita: Busca rápida */}
      <div className="relative hidden w-64 sm:block">
        <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[#9CA3AF]" />
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => onSearchChange(e.target.value)}
          placeholder="Buscar..."
          className="h-8 w-full rounded-lg border border-[#E5E7EB] bg-white pr-3 pl-8.5 text-[12.5px] text-[#111827] placeholder-[#9CA3AF] focus:border-[#4F6BFF] focus:outline-none"
        />
      </div>
    </header>
  );
}

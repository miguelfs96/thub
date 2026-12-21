import { useEffect, useRef } from 'react';
import { Search, PanelLeft, ChevronRight, ArrowLeft, Home } from 'lucide-react';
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

const SECTION_BY_MODULE: Record<ModuleId, string> = {
  dashboard: 'Início',
  inbox: 'Atendimento',
  'ai-cases': 'Atendimento',
  kanban: 'CRM & Vendas',
  contacts: 'CRM & Vendas',
  catalog: 'CRM & Vendas',
  tasks: 'CRM & Vendas',
  'quick-replies': 'CRM & Vendas',
  agents: 'Configurações',
  routers: 'Configurações',
  followups: 'Configurações',
  channels: 'Configurações',
  tools: 'Configurações',
  knowledge: 'Configurações',
  team: 'Configurações',
  providers: 'Configurações',
};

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
  const currentInfo = NAV_ITEMS.find((item) => item.id === activeModule);
  const currentSection = SECTION_BY_MODULE[activeModule];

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
    <header className="flex h-13 shrink-0 items-center justify-between gap-4 border-b border-[#DCE5E2]/80 bg-white/70 px-3 backdrop-blur-xs">
      {/* Esquerda: Botão Sidebar + Voltar + Breadcrumb hierárquico */}
      <div className="flex min-w-0 items-center gap-2">
        <button
          type="button"
          onClick={onToggleSidebar}
          aria-label="Recolher ou expandir menu lateral"
          title="Recolher / Expandir menu"
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[#6B7280] transition-colors hover:bg-[#DCE5E2] hover:text-[#111827]"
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
            className="inline-flex h-7 shrink-0 items-center gap-1 rounded-lg px-2 text-[12px] font-medium text-[#6B7280] transition-colors hover:bg-[#DCE5E2] hover:text-[#111827]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Voltar</span>
          </button>
        )}

        <nav
          aria-label="Navegação estrutural"
          className="flex min-w-0 items-center gap-1 overflow-x-auto text-[13px]"
        >
          <button
            type="button"
            onClick={() => onNavigate('dashboard')}
            aria-current={activeModule === 'dashboard' ? 'page' : undefined}
            className={`inline-flex shrink-0 items-center gap-1.5 rounded-md px-2 py-1 transition-colors ${
              activeModule === 'dashboard'
                ? 'bg-[#F3F4F6] font-semibold text-[#111827]'
                : 'font-medium text-[#6B7280] hover:bg-[#DCE5E2] hover:text-[#126B55]'
            }`}
          >
            <Home className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Dashboard</span>
          </button>

          {activeModule !== 'dashboard' && (
            <>
              <ChevronRight className="h-3.5 w-3.5 shrink-0 text-[#9CA3AF]" aria-hidden="true" />
              <span className="shrink-0 px-1 text-[12.5px] font-medium text-[#6B7280]">
                {currentSection}
              </span>
              <ChevronRight className="h-3.5 w-3.5 shrink-0 text-[#9CA3AF]" aria-hidden="true" />
              <span
                aria-current="page"
                className="shrink-0 rounded-md bg-[#F3F4F6] px-2 py-1 font-semibold text-[#111827]"
              >
                {currentInfo?.label ?? activeModule}
              </span>
            </>
          )}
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
          className="h-8.5 w-full rounded-lg border border-[#E5E7EB] bg-[#F6F8F7] pr-14 pl-8.5 text-[12.5px] text-[#111827] placeholder-[#9CA3AF] transition-colors focus:border-[#126B55] focus:bg-white focus:outline-none"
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

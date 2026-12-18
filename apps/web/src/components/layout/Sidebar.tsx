import React from 'react';
import {
  LayoutGrid,
  Inbox,
  AlertCircle,
  Bot,
  GitBranch,
  Clock,
  Wrench,
  Database,
  Users,
  Cpu,
  QrCode,
  Sparkles,
  PanelLeftClose,
  Kanban,
  Calendar,
  Zap,
} from 'lucide-react';
import { NAV_ITEMS, type ModuleId } from '../../types/navigation';

interface SidebarProps {
  activeModule: ModuleId;
  onSelectModule: (id: ModuleId) => void;
  inboxCount?: number;
  casesCount?: number;
}

const ICONS: Record<ModuleId, React.ComponentType<{ className?: string }>> = {
  dashboard: LayoutGrid,
  inbox: Inbox,
  'ai-cases': AlertCircle,
  kanban: Kanban,
  tasks: Calendar,
  'quick-replies': Zap,
  agents: Bot,
  routers: GitBranch,
  followups: Clock,
  tools: Wrench,
  knowledge: Database,
  team: Users,
  providers: Cpu,
  channels: QrCode,
};

const MENU_IDS: ModuleId[] = ['dashboard', 'inbox', 'ai-cases'];
const CRM_IDS: ModuleId[] = ['kanban', 'tasks', 'quick-replies'];
const STUDIO_IDS: ModuleId[] = ['agents', 'routers', 'followups', 'channels', 'tools', 'knowledge', 'team', 'providers'];

export function Sidebar({
  activeModule,
  onSelectModule,
  inboxCount = 0,
  casesCount = 0,
}: SidebarProps) {
  const menuItems = NAV_ITEMS.filter((item) => MENU_IDS.includes(item.id));
  const crmItems = NAV_ITEMS.filter((item) => CRM_IDS.includes(item.id));
  const studioItems = NAV_ITEMS.filter((item) => STUDIO_IDS.includes(item.id));

  const renderItem = (item: (typeof NAV_ITEMS)[number]) => {
    const Icon = ICONS[item.id];
    const isActive = activeModule === item.id;
    const dynamicBadge =
      item.id === 'inbox'
        ? inboxCount > 0
          ? inboxCount
          : undefined
        : item.id === 'ai-cases'
          ? casesCount > 0
            ? casesCount
            : undefined
          : item.badge;

    return (
      <button
        key={item.id}
        type="button"
        onClick={() => onSelectModule(item.id)}
        className={`group flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-[13.5px] transition-all duration-150 ${
          isActive
            ? 'bg-white font-semibold text-[#111827] shadow-[0_1px_3px_rgba(17,24,39,0.06)] ring-1 ring-[#E5E7EB]/80'
            : 'font-medium text-[#6B7280] hover:bg-white/60 hover:text-[#111827]'
        }`}
      >
        <span className="flex items-center gap-3">
          <Icon
            className={`h-[17px] w-[17px] transition-colors ${
              isActive ? 'text-[#4F6BFF]' : 'text-[#9CA3AF] group-hover:text-[#374151]'
            }`}
          />
          <span>{item.label}</span>
        </span>

        {dynamicBadge !== undefined && (
          <span
            className={`rounded-full px-2 py-0.5 text-[11px] font-semibold tabular-nums ${
              isActive
                ? 'bg-[#EEF2FF] text-[#4F6BFF]'
                : item.id === 'ai-cases'
                  ? 'bg-[#FEE2E2] text-[#DC2626]'
                  : 'bg-[#E5E7EB]/80 text-[#4B5563]'
            }`}
          >
            {dynamicBadge}
          </span>
        )}
      </button>
    );
  };

  return (
    <aside className="flex h-full min-h-0 w-[248px] shrink-0 flex-col justify-between overflow-y-auto border-r border-[#E8EAEE] bg-[#F4F5F7] px-3.5 py-4">
      <div className="space-y-6">
        {/* Brand Header */}
        <div className="flex items-center justify-between px-2">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-[#5B7BFF] to-[#3B55E6] text-white shadow-sm">
              <span className="text-[15px] font-extrabold tracking-tight">O</span>
            </div>
            <span className="text-[18px] font-bold tracking-tight text-[#111827]">
              OmniHub
            </span>
          </div>
          <span className="rounded-lg p-1.5 text-[#9CA3AF]">
            <PanelLeftClose className="h-4 w-4" />
          </span>
        </div>

        {/* MENU Section */}
        <div>
          <div className="mb-1.5 px-3 text-[10.5px] font-bold tracking-wider text-[#9CA3AF] uppercase">
            Atendimento
          </div>
          <nav className="space-y-0.5" aria-label="Menu principal">
            {menuItems.map(renderItem)}
          </nav>
        </div>

        {/* CRM Section */}
        <div>
          <div className="mb-1.5 px-3 text-[10.5px] font-bold tracking-wider text-[#9CA3AF] uppercase">
            CRM &amp; Vendas
          </div>
          <nav className="space-y-0.5" aria-label="CRM">
            {crmItems.map(renderItem)}
          </nav>
        </div>

        {/* STUDIO & SISTEMA Section */}
        <div>
          <div className="mb-1.5 px-3 text-[10.5px] font-bold tracking-wider text-[#9CA3AF] uppercase">
            Agentes &amp; Sistema
          </div>
          <nav className="space-y-0.5" aria-label="Studio e sistema">
            {studioItems.map(renderItem)}
          </nav>
        </div>
      </div>

      {/* Bottom Card (estilo "Go Pro!" branco com botão azul da imagem) */}
      <div className="mt-6 rounded-2xl border border-[#E8EAEE] bg-white p-4 shadow-[0_1px_2px_rgba(17,24,39,0.03)]">
        <div className="text-[14px] font-bold text-[#111827]">
          Stack Dedicada
        </div>
        <p className="mt-1 text-[11.5px] leading-relaxed text-[#6B7280]">
          PostgreSQL + pgvector, BullMQ e multi-provider prontos para operação.
        </p>
        <button
          type="button"
          onClick={() => onSelectModule('providers')}
          className="mt-3.5 flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#4F6BFF] px-3 py-2.5 text-[12.5px] font-semibold text-white shadow-sm transition-colors hover:bg-[#3E58E6]"
        >
          <Sparkles className="h-3.5 w-3.5" />
          Configurar Providers
        </button>
      </div>
    </aside>
  );
}

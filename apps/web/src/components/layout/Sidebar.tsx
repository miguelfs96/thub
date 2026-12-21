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
  Kanban,
  BookUser,
  PackageSearch,
  Calendar,
  Zap,
  Bell,
  LogOut,
} from 'lucide-react';
import { NAV_ITEMS, type ModuleId } from '../../types/navigation';
import type { AuthUserInfo } from '../../lib/api';

interface SidebarProps {
  activeModule: ModuleId;
  onSelectModule: (id: ModuleId) => void;
  user: AuthUserInfo;
  onLogout: () => void;
  onOpenCases: () => void;
  collapsed: boolean;
  inboxCount?: number;
  casesCount?: number;
}

const ICONS: Record<ModuleId, React.ComponentType<{ className?: string }>> = {
  dashboard: LayoutGrid,
  inbox: Inbox,
  'ai-cases': AlertCircle,
  kanban: Kanban,
  contacts: BookUser,
  catalog: PackageSearch,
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
const CRM_IDS: ModuleId[] = ['kanban', 'contacts', 'catalog', 'tasks', 'quick-replies'];
const STUDIO_IDS: ModuleId[] = [
  'agents',
  'routers',
  'followups',
  'channels',
  'tools',
  'knowledge',
  'team',
  'providers',
];

export function Sidebar({
  activeModule,
  onSelectModule,
  user,
  onLogout,
  onOpenCases,
  collapsed,
  inboxCount = 0,
  casesCount = 0,
}: SidebarProps) {
  const menuItems = NAV_ITEMS.filter((item) => MENU_IDS.includes(item.id));
  const crmItems = NAV_ITEMS.filter((item) => CRM_IDS.includes(item.id));
  const studioItems = NAV_ITEMS.filter((item) => STUDIO_IDS.includes(item.id));

  const initials = user.name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0].toUpperCase())
    .join('');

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
          : undefined;

    return (
      <button
        key={item.id}
        type="button"
        title={collapsed ? item.label : undefined}
        aria-label={collapsed ? item.label : undefined}
        aria-current={isActive ? 'page' : undefined}
        onClick={() => onSelectModule(item.id)}
        className={`group relative flex w-full items-center ${
          collapsed ? 'justify-center px-2' : 'justify-between px-2.5'
        } rounded-lg py-2 text-[13px] transition-all duration-150 ${
          isActive
            ? 'bg-white font-semibold text-[#126B55] shadow-[0_1px_2px_rgba(15,23,42,0.06)] ring-1 ring-[#D6EAE3]'
            : 'font-medium text-[#4B5563] hover:bg-white/70 hover:text-[#111827]'
        }`}
      >
        {isActive && !collapsed && (
          <span
            aria-hidden="true"
            className="absolute top-1.5 bottom-1.5 left-0 w-[3px] rounded-r-full bg-[#126B55]"
          />
        )}
        <span className="flex items-center gap-2.5 truncate">
          <Icon
            className={`h-4 w-4 shrink-0 transition-colors ${
              isActive ? 'text-[#126B55]' : 'text-[#6B7280] group-hover:text-[#111827]'
            }`}
          />
          {!collapsed && <span className="truncate">{item.label}</span>}
        </span>

        {!collapsed && dynamicBadge !== undefined && (
          <span
            className={`rounded-full px-1.5 py-0.5 text-[10.5px] font-semibold tabular-nums ${
              item.id === 'ai-cases'
                ? 'bg-[#FEE2E2] text-[#DC2626]'
                : 'bg-[#D6EAE3] text-[#126B55]'
            }`}
          >
            {dynamicBadge}
          </span>
        )}
      </button>
    );
  };

  return (
    <aside
      className={`flex h-full min-h-0 shrink-0 flex-col justify-between bg-[#EFF3F1] transition-all duration-200 ${
        collapsed ? 'w-[66px] px-2 py-3.5' : 'w-[236px] px-3 py-3.5'
      }`}
    >
      {/* Topo: Brand + Sino de Notificação */}
      <div className="flex min-h-0 flex-1 flex-col">
        <div
          className={`mb-4 flex items-center ${
            collapsed ? 'justify-center' : 'justify-between px-1.5'
          }`}
        >
          <div className="flex items-center gap-2">
            <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-[#1E8A6E] to-[#0E5644] text-white shadow-2xs">
              <span className="text-[13px] font-extrabold">O</span>
            </div>
            {!collapsed && (
              <span className="text-[15px] font-bold tracking-tight text-[#111827]">
                OmniHub
              </span>
            )}
          </div>

          {!collapsed && (
            <button
              type="button"
              onClick={onOpenCases}
              title="Notificações / Casos da IA"
              className="relative rounded-lg p-1.5 text-[#6B7280] hover:bg-white hover:text-[#111827]"
            >
              <Bell className="h-4 w-4" />
              {casesCount > 0 && (
                <span className="absolute top-1 right-1 h-1.5 w-1.5 rounded-full bg-[#EF4444]" />
              )}
            </button>
          )}
        </div>

        {/* Navegação com rolagem interna */}
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto pr-0.5">
          <div>
            {!collapsed && (
              <div className="mb-1.5 px-2.5 text-[10.5px] font-semibold tracking-wider text-[#9CA3AF] uppercase">
                Atendimento
              </div>
            )}
            <nav aria-label="Atendimento" className="space-y-0.5">{menuItems.map(renderItem)}</nav>
          </div>

          <div>
            {!collapsed && (
              <div className="mb-1.5 px-2.5 text-[10.5px] font-semibold tracking-wider text-[#9CA3AF] uppercase">
                CRM &amp; Vendas
              </div>
            )}
            <nav aria-label="CRM e Vendas" className="space-y-0.5">{crmItems.map(renderItem)}</nav>
          </div>

          <div>
            {!collapsed && (
              <div className="mb-1.5 px-2.5 text-[10.5px] font-semibold tracking-wider text-[#9CA3AF] uppercase">
                Configurações
              </div>
            )}
            <nav aria-label="Configurações" className="space-y-0.5">{studioItems.map(renderItem)}</nav>
          </div>
        </div>
      </div>

      {/* Rodapé da Sidebar: Conta do Usuário (estilo Dokploy) */}
      <div className="mt-3 border-t border-[#E5E7EB] pt-3">
        <div
          className={`flex items-center ${
            collapsed ? 'justify-center' : 'justify-between gap-2 px-1'
          }`}
        >
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#D6EAE3] text-[11px] font-bold text-[#126B55]">
              {initials || 'AD'}
            </div>
            {!collapsed && (
              <div className="min-w-0">
                <div className="truncate text-[12.5px] font-semibold text-[#111827]">
                  {user.name}
                </div>
                <div className="truncate text-[11px] text-[#6B7280]">{user.email}</div>
              </div>
            )}
          </div>

          {!collapsed && (
            <button
              type="button"
              onClick={onLogout}
              title="Sair"
              className="shrink-0 rounded-lg p-1.5 text-[#6B7280] hover:bg-[#FEE2E2] hover:text-[#DC2626]"
            >
              <LogOut className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        {!collapsed && (
          <div className="mt-2 px-1 text-[10.5px] text-[#9CA3AF]">
            Versão v0.1.0
          </div>
        )}
      </div>
    </aside>
  );
}

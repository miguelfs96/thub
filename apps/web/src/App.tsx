import { useEffect, useState } from 'react';
import { Bell, X } from 'lucide-react';
import { Sidebar } from './components/layout/Sidebar';
import { Header } from './components/layout/Header';
import { LoginView } from './components/auth/LoginView';
import { DashboardView } from './components/dashboard/DashboardView';
import { InboxView } from './components/modules/InboxView';
import { AiCasesView } from './components/modules/AiCasesView';
import { AgentsStudioView } from './components/modules/AgentsStudioView';
import { ProvidersView } from './components/modules/ProvidersView';
import { RoutersView } from './components/modules/RoutersView';
import { FollowupsView } from './components/modules/FollowupsView';
import { ToolsView } from './components/modules/ToolsView';
import { KnowledgeView } from './components/modules/KnowledgeView';
import { TeamView } from './components/modules/TeamView';
import { ChannelsView } from './components/modules/ChannelsView';
import { KanbanView } from './components/modules/KanbanView';
import { ContactsView } from './components/modules/ContactsView';
import { CatalogView } from './components/modules/CatalogView';
import { QuickRepliesView } from './components/modules/QuickRepliesView';
import { TasksView } from './components/modules/TasksView';
import {
  apiFetch,
  clearAuthSession,
  getAuthToken,
  getAuthUser,
  type AuthUserInfo,
} from './lib/api';
import type { ModuleId } from './types/navigation';

interface ToastNotification {
  id: number;
  title: string;
  body: string;
  target: ModuleId;
}

function playNotificationPing() {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = 880;
    gain.gain.setValueAtTime(0.06, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.18);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.18);
  } catch {
    // Ignora se autoplay estiver bloqueado
  }
}

export function App() {
  const [user, setUser] = useState<AuthUserInfo | null>(() =>
    getAuthToken() ? getAuthUser() : null
  );
  const [activeModule, setActiveModule] = useState<ModuleId>('dashboard');
  const [navHistory, setNavHistory] = useState<ModuleId[]>(['dashboard']);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [selectedInboxConversationId, setSelectedInboxConversationId] = useState<string | null>(null);
  const [globalSearch, setGlobalSearch] = useState('');
  const [realtimeTick, setRealtimeTick] = useState(0);
  const [counts, setCounts] = useState({ inbox: 0, cases: 0 });
  const [toasts, setToasts] = useState<ToastNotification[]>([]);

  const navigateTo = (target: ModuleId) => {
    setActiveModule(target);
    setNavHistory((prev) => {
      if (target === 'dashboard') return ['dashboard'];
      if (prev[prev.length - 1] === target) return prev;
      const filtered = prev.filter((item) => item !== target);
      return [...filtered, target].slice(-8);
    });
  };

  const handleGoBack = () => {
    if (navHistory.length <= 1) return;
    const next = navHistory.slice(0, -1);
    const previousModule = next[next.length - 1];
    setNavHistory(next);
    setActiveModule(previousModule);
  };

  useEffect(() => {
    const onUnauthorized = () => setUser(null);
    window.addEventListener('omnihub:unauthorized', onUnauthorized);
    return () => window.removeEventListener('omnihub:unauthorized', onUnauthorized);
  }, []);

  useEffect(() => {
    if (!user) return;
    apiFetch<{ counts: { active_inbox: number; open_cases: number } }>('/dashboard/summary')
      .then((res) => {
        setCounts({
          inbox: res.counts?.active_inbox ?? 0,
          cases: res.counts?.open_cases ?? 0,
        });
      })
      .catch(() => {});
  }, [user, realtimeTick]);

  useEffect(() => {
    if (!user) return;
    const token = getAuthToken();
    if (!token) return;

    if (typeof Notification !== 'undefined' && Notification.permission === 'default') {
      void Notification.requestPermission().catch(() => {});
    }

    const es = new EventSource(`/api/events?token=${encodeURIComponent(token)}`);

    es.addEventListener('realtime', (evt) => {
      setRealtimeTick((t) => t + 1);
      try {
        const parsed = JSON.parse((evt as MessageEvent).data) as { type?: string };

        if (parsed.type === 'message.created' || parsed.type === 'ai_case.created') {
          const isCase = parsed.type === 'ai_case.created';
          const title = isCase ? 'Novo Caso Aberto pela IA' : 'Nova Mensagem Recebida';
          const body = isCase
            ? 'Uma conversa foi pausada aguardando sua orientação.'
            : 'Você recebeu uma nova mensagem no Inbox.';
          const target: ModuleId = isCase ? 'ai-cases' : 'inbox';

          const id = Date.now();
          setToasts((prev) => [...prev.slice(-2), { id, title, body, target }]);
          setTimeout(() => {
            setToasts((prev) => prev.filter((t) => t.id !== id));
          }, 5000);

          playNotificationPing();

          if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
            new Notification(`OmniHub — ${title}`, { body });
          }
        }
      } catch {
        // Ignora payload malformado
      }
    });

    return () => {
      es.close();
    };
  }, [user]);

  if (!user) {
    return <LoginView onSuccess={(loggedUser) => setUser(loggedUser)} />;
  }

  const renderModule = () => {
    switch (activeModule) {
      case 'dashboard':
        return (
          <DashboardView
            globalSearch={globalSearch}
            realtimeTick={realtimeTick}
            onNavigate={navigateTo}
          />
        );
      case 'inbox':
        return (
          <InboxView
            globalSearch={globalSearch}
            realtimeTick={realtimeTick}
            initialConversationId={selectedInboxConversationId}
            onNavigateToCases={() => navigateTo('ai-cases')}
          />
        );
      case 'ai-cases':
        return (
          <AiCasesView
            globalSearch={globalSearch}
            onOpenInbox={() => navigateTo('inbox')}
          />
        );
      case 'agents':
        return <AgentsStudioView />;
      case 'providers':
        return <ProvidersView />;
      case 'routers':
        return <RoutersView />;
      case 'followups':
        return <FollowupsView />;
      case 'tools':
        return <ToolsView />;
      case 'knowledge':
        return <KnowledgeView />;
      case 'team':
        return <TeamView />;
      case 'channels':
        return <ChannelsView />;
      case 'kanban':
        return (
          <KanbanView
            realtimeTick={realtimeTick}
            onOpenConversation={(conversationId) => {
              setSelectedInboxConversationId(conversationId);
              navigateTo('inbox');
            }}
          />
        );
      case 'contacts':
        return (
          <ContactsView
            globalSearch={globalSearch}
            onOpenConversation={(conversationId) => {
              setSelectedInboxConversationId(conversationId);
              navigateTo('inbox');
            }}
            onNavigateToKanban={() => navigateTo('kanban')}
          />
        );
      case 'catalog':
        return <CatalogView globalSearch={globalSearch} />;
      case 'quick-replies':
        return <QuickRepliesView />;
      case 'tasks':
        return <TasksView />;
    }
  };

  return (
    <div className="flex h-dvh w-screen overflow-hidden bg-[#EFF3F1]">
      <Sidebar
        activeModule={activeModule}
        onSelectModule={navigateTo}
        user={user}
        onLogout={() => {
          clearAuthSession();
          setUser(null);
        }}
        onOpenCases={() => navigateTo('ai-cases')}
        collapsed={sidebarCollapsed}
        inboxCount={counts.inbox}
        casesCount={counts.cases}
      />

      <div className="flex min-h-0 min-w-0 flex-1 flex-col pr-2.5 pb-2.5">
        <Header
          history={navHistory}
          activeModule={activeModule}
          onNavigate={navigateTo}
          onGoBack={handleGoBack}
          onToggleSidebar={() => setSidebarCollapsed((c) => !c)}
          searchQuery={globalSearch}
          onSearchChange={setGlobalSearch}
        />

        {/* Container arredondado direito (modelo Dokploy) */}
        <main
          className={`min-h-0 flex-1 overflow-hidden rounded-2xl border border-[#E5E7EB] bg-[#F6F8F7] shadow-[0_1px_3px_rgba(17,24,39,0.03)] ${
            activeModule === 'inbox'
              ? 'flex flex-col p-0'
              : activeModule === 'kanban'
                ? 'flex flex-col px-6 pt-5 pb-3'
                : 'overflow-y-auto px-6 py-5'
          }`}
        >
          {renderModule()}
        </main>
      </div>

      {/* Notificações Toast em Tempo Real */}
      {toasts.length > 0 && (
        <div className="fixed right-5 bottom-5 z-50 flex w-80 flex-col gap-2.5">
          {toasts.map((toast) => (
            <div
              key={toast.id}
              onClick={() => {
                navigateTo(toast.target);
                setToasts((prev) => prev.filter((t) => t.id !== toast.id));
              }}
              className="flex cursor-pointer items-start gap-3 rounded-2xl border border-[#B8D6CB] bg-white p-4 shadow-[0_14px_32px_-8px_rgba(18,107,85,0.28)] transition-transform hover:-translate-y-0.5"
            >
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#E9F3F0] text-[#126B55]">
                <Bell className="h-4 w-4" />
              </span>
              <div className="min-w-0 flex-1">
                <div className="text-[13px] font-bold text-[#111827]">{toast.title}</div>
                <div className="mt-0.5 text-[12px] text-[#4B5563]">{toast.body}</div>
              </div>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setToasts((prev) => prev.filter((t) => t.id !== toast.id));
                }}
                className="text-[#9CA3AF] hover:text-[#374151]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default App;

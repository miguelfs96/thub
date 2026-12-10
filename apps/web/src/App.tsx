import { useState } from 'react';
import { Sidebar } from './components/layout/Sidebar';
import { Header } from './components/layout/Header';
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
import type { ModuleId } from './types/navigation';

export function App() {
  const [activeModule, setActiveModule] = useState<ModuleId>('dashboard');
  const [globalSearch, setGlobalSearch] = useState('');

  const renderModule = () => {
    switch (activeModule) {
      case 'dashboard':
        return <DashboardView globalSearch={globalSearch} onNavigate={setActiveModule} />;
      case 'inbox':
        return (
          <InboxView
            globalSearch={globalSearch}
            onNavigateToCases={() => setActiveModule('ai-cases')}
          />
        );
      case 'ai-cases':
        return (
          <AiCasesView
            globalSearch={globalSearch}
            onOpenInbox={() => setActiveModule('inbox')}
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
    }
  };

  return (
    <div className="flex h-screen w-full overflow-hidden bg-[#F8F9FB]">
      <Sidebar activeModule={activeModule} onSelectModule={setActiveModule} />

      <div className="flex min-w-0 flex-1 flex-col">
        <Header
          activeModule={activeModule}
          searchQuery={globalSearch}
          onSearchChange={setGlobalSearch}
          onOpenSettings={() => setActiveModule('providers')}
          onOpenCases={() => setActiveModule('ai-cases')}
        />

        <main className="flex-1 overflow-y-auto px-6 py-5">
          {renderModule()}
        </main>
      </div>
    </div>
  );
}

export default App;

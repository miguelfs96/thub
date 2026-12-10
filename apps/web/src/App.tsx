import { useState } from 'react';
import { Sidebar } from './components/layout/Sidebar';
import { Header } from './components/layout/Header';
import { DashboardView } from './components/dashboard/DashboardView';
import { InboxView } from './components/modules/InboxView';
import { ModulePlaceholder } from './components/modules/ModulePlaceholder';
import type { ModuleId } from './types/navigation';

export function App() {
  const [activeModule, setActiveModule] = useState<ModuleId>('dashboard');
  const [globalSearch, setGlobalSearch] = useState('');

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
          {activeModule === 'dashboard' ? (
            <DashboardView
              globalSearch={globalSearch}
              onNavigate={setActiveModule}
            />
          ) : activeModule === 'inbox' ? (
            <InboxView
              globalSearch={globalSearch}
              onNavigateToCases={() => setActiveModule('ai-cases')}
            />
          ) : (
            <ModulePlaceholder
              moduleId={activeModule}
              onBackToDashboard={() => setActiveModule('dashboard')}
            />
          )}
        </main>
      </div>
    </div>
  );
}

export default App;

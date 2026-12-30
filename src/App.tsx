import React, { lazy, Suspense } from 'react';
import { WorkspaceProvider, useWorkspace } from './state/WorkspaceContext';
import { LandingView } from './views/LandingView';

const AuthScreen = lazy(() =>
  import('./components/auth/AuthScreen').then((m) => ({ default: m.AuthScreen })),
);
const WhyActionModal = lazy(() =>
  import('./components/inspector/WhyActionModal').then((m) => ({ default: m.WhyActionModal })),
);
const NavRail = lazy(() =>
  import('./components/layout/NavRail').then((m) => ({ default: m.NavRail })),
);
const StatusBar = lazy(() =>
  import('./components/layout/StatusBar').then((m) => ({ default: m.StatusBar })),
);
const TopBar = lazy(() =>
  import('./components/layout/TopBar').then((m) => ({ default: m.TopBar })),
);
const BenchmarkView = lazy(() =>
  import('./views/BenchmarkView').then((m) => ({ default: m.BenchmarkView })),
);
const ComparisonView = lazy(() =>
  import('./views/ComparisonView').then((m) => ({ default: m.ComparisonView })),
);
const JudgeModeView = lazy(() =>
  import('./views/JudgeModeView').then((m) => ({ default: m.JudgeModeView })),
);
const LibraryView = lazy(() =>
  import('./views/LibraryView').then((m) => ({ default: m.LibraryView })),
);
const PresentationDeckView = lazy(() =>
  import('./views/PresentationDeckView').then((m) => ({ default: m.PresentationDeckView })),
);
const ReportsView = lazy(() =>
  import('./views/ReportsView').then((m) => ({ default: m.ReportsView })),
);
const SettingsView = lazy(() =>
  import('./views/SettingsView').then((m) => ({ default: m.SettingsView })),
);
const SimulationLabView = lazy(() =>
  import('./views/SimulationLabView').then((m) => ({ default: m.SimulationLabView })),
);
const WorkspaceView = lazy(() =>
  import('./views/WorkspaceView').then((m) => ({ default: m.WorkspaceView })),
);

const ViewFallback: React.FC = () => (
  <div
    className="flex-1 h-full w-full flex items-center justify-center font-mono-tech text-[12px]"
    style={{ backgroundColor: 'var(--bg-app)', color: 'var(--text-secondary)' }}
  >
    OPTIALIGN · LOADING MODULE...
  </div>
);

const IS_DEMO_ONLY = import.meta.env.VITE_DEMO_ONLY === 'true';

const AppShell: React.FC = () => {
  const { activeNav, authMode, currentUser, focusMode, presentationMode, surfaceMode } = useWorkspace();
  const sessionScopeKey = `${authMode}:${currentUser?.id ?? 'anon'}`;

  if (surfaceMode === 'presentation' || presentationMode) {
    return (
      <Suspense fallback={<ViewFallback />}>
        <PresentationDeckView />
      </Suspense>
    );
  }

  if (IS_DEMO_ONLY || surfaceMode === 'landing') {
    return <LandingView />;
  }

  if (authMode === 'checking') {
    return (
      <div
        className="h-screen w-screen flex items-center justify-center font-mono-tech text-[12px]"
        style={{ backgroundColor: 'var(--bg-app)', color: 'var(--text-secondary)' }}
      >
        OPTIALIGN · CHECKING LOCAL SESSION...
      </div>
    );
  }

  if (authMode === 'setup-required' || authMode === 'login-required') {
    return (
      <Suspense fallback={<ViewFallback />}>
        <AuthScreen />
      </Suspense>
    );
  }

  const renderView = () => {
    switch (activeNav) {
      case 'workspace':
        return <WorkspaceView />;
      case 'simulation-lab':
        return <SimulationLabView />;
      case 'comparison':
        return <ComparisonView />;
      case 'judge-mode':
        return <JudgeModeView />;
      case 'benchmark':
        return <BenchmarkView />;
      case 'library':
        return <LibraryView />;
      case 'reports':
        return <ReportsView />;
      case 'settings':
        return <SettingsView />;
      default:
        return <WorkspaceView />;
    }
  };

  return (
    <div
      key={sessionScopeKey}
      className="h-screen w-screen flex flex-col overflow-hidden"
      style={{ backgroundColor: 'var(--bg-app)', color: 'var(--text-primary)' }}
    >
      <Suspense fallback={<ViewFallback />}>
        <TopBar />

        <div className="flex-1 flex min-h-0 overflow-hidden">
          {!focusMode && !presentationMode && <NavRail />}
          <Suspense fallback={<ViewFallback />}>{renderView()}</Suspense>
        </div>

        {!focusMode && !presentationMode && <StatusBar />}
        <WhyActionModal />
      </Suspense>
    </div>
  );
};

export function App() {
  return (
    <WorkspaceProvider>
      <AppShell />
    </WorkspaceProvider>
  );
}

export default App;

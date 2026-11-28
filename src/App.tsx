import { useEffect, useState } from 'react';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { LandingPage } from './components/LandingPage';
import { AuthScreen } from './components/AuthScreen';
import { Layout, type NavSection } from './components/Layout';
import { DashboardView } from './components/DashboardView';
import { VoiceAssistantView } from './components/VoiceAssistantView';
import { InventoryView } from './components/InventoryView';
import { KhataView } from './components/KhataView';
import { SalesView } from './components/SalesView';
import { ExpensesView } from './components/ExpensesView';
import { AnalyticsView } from './components/AnalyticsView';
import { SettingsView } from './components/SettingsView';

function DukaanMitraShell() {
  const {
    loading,
    backendMode,
    isAuthenticated,
    isDemoMode,
    needsShopOnboarding,
    profile,
    shop,
    enterDemoWorkspace,
    updatePassword,
    refreshAccount,
    signOut,
  } = useAuth();

  const [publicScreen, setPublicScreen] = useState<'landing' | 'login' | 'signup'>('landing');
  const [demoLoading, setDemoLoading] = useState(false);
  const [demoError, setDemoError] = useState<string | null>(null);
  const [activeSection, setActiveSection] = useState<NavSection>('dashboard');
  const [pendingVoicePrompt, setPendingVoicePrompt] = useState<string | undefined>(undefined);
  const [refreshTrigger, setRefreshTrigger] = useState(0);

  const [theme, setTheme] = useState<'light' | 'dark'>('light');
  const [spokenResponses, setSpokenResponses] = useState(true);
  const [playbackSpeed, setPlaybackSpeed] = useState(1);

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [theme]);

  const handleDataMutated = () => {
    setRefreshTrigger((n) => n + 1);
  };

  const handleNavigate = (section: NavSection, voicePrompt?: string) => {
    setActiveSection(section);
    if (voicePrompt) {
      setPendingVoicePrompt(voicePrompt);
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F9FAF8] dark:bg-[#192D31]">
        <div className="text-center">
          <div className="mx-auto h-10 w-10 animate-spin rounded-full border-3 border-[#BCE3D0] border-t-[#2A484E]" />
          <p className="mt-3 text-sm font-medium text-[#546E74] dark:text-[#9EC4B2]">
            Loading DukaanMitra...
          </p>
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    if (publicScreen === 'landing') {
      return (
        <LandingPage
          isSupabaseLive={backendMode === 'supabase'}
          demoLoading={demoLoading}
          demoError={demoError}
          onLogin={() => setPublicScreen('login')}
          onGetStarted={() => setPublicScreen('signup')}
          onTryDemo={() => {
            setDemoError(null);
            setDemoLoading(true);
            enterDemoWorkspace()
              .catch((err) => {
                setDemoError(err instanceof Error ? err.message : 'Unable to launch demo store.');
              })
              .finally(() => {
                setDemoLoading(false);
              });
          }}
        />
      );
    }

    return (
      <AuthScreen
        initialMode={publicScreen === 'signup' ? 'signup' : 'login'}
        onBackToLanding={() => setPublicScreen('landing')}
      />
    );
  }

  if (needsShopOnboarding || !shop) {
    return <AuthScreen />;
  }

  return (
    <Layout
      activeSection={activeSection}
      onNavigate={(section) => handleNavigate(section)}
      shop={shop}
      isDemoMode={isDemoMode}
    >
      {activeSection === 'dashboard' && (
        <DashboardView
          shop={shop}
          profile={profile}
          isDemoMode={isDemoMode}
          onNavigate={handleNavigate}
          refreshTrigger={refreshTrigger}
        />
      )}
      {activeSection === 'voice' && (
        <VoiceAssistantView
          shop={shop}
          initialPrompt={pendingVoicePrompt}
          spokenResponsesEnabled={spokenResponses}
          playbackSpeed={playbackSpeed}
          onDataMutated={handleDataMutated}
        />
      )}
      {activeSection === 'inventory' && (
        <InventoryView
          shop={shop}
          onOpenVoice={() => handleNavigate('voice')}
          onDataMutated={handleDataMutated}
          refreshTrigger={refreshTrigger}
        />
      )}
      {activeSection === 'khata' && (
        <KhataView
          shop={shop}
          onDataMutated={handleDataMutated}
          refreshTrigger={refreshTrigger}
        />
      )}
      {activeSection === 'sales' && (
        <SalesView
          shop={shop}
          onDataMutated={handleDataMutated}
          refreshTrigger={refreshTrigger}
        />
      )}
      {activeSection === 'expenses' && (
        <ExpensesView
          shop={shop}
          onDataMutated={handleDataMutated}
          refreshTrigger={refreshTrigger}
        />
      )}
      {activeSection === 'analytics' && (
        <AnalyticsView shop={shop} refreshTrigger={refreshTrigger} />
      )}
      {activeSection === 'settings' && (
        <SettingsView
          shop={shop}
          profile={profile}
          isDemoMode={isDemoMode}
          theme={theme}
          onThemeChange={setTheme}
          spokenResponses={spokenResponses}
          onSpokenResponsesChange={setSpokenResponses}
          playbackSpeed={playbackSpeed}
          onPlaybackSpeedChange={setPlaybackSpeed}
          onUpdatePassword={updatePassword}
          onRefreshAccount={refreshAccount}
          onSignOut={async () => {
            await signOut();
            setPublicScreen('landing');
          }}
        />
      )}
    </Layout>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <DukaanMitraShell />
    </AuthProvider>
  );
}

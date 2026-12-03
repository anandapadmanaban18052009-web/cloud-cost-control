import React, { Suspense, lazy, useEffect, useState, useCallback } from 'react';
import Layout, { NAV_ITEMS } from './components/Layout';
import LoginScreen from './components/LoginScreen';
import { PageSkeleton } from './components/FeedbackStates';
import { api } from './api';

const DashboardOverview = lazy(() => import('./pages/DashboardOverview'));
const ServerMonitoring = lazy(() => import('./pages/ServerMonitoring'));
const AIPredictions = lazy(() => import('./pages/AIPredictions'));
const OptimizationEngine = lazy(() => import('./pages/OptimizationEngine'));
const CostAnalysis = lazy(() => import('./pages/CostAnalysis'));
const WhatIfSimulator = lazy(() => import('./pages/WhatIfSimulator'));
const AlertsPage = lazy(() => import('./pages/AlertsPage'));
const ReportsPage = lazy(() => import('./pages/ReportsPage'));
const SettingsPage = lazy(() => import('./pages/SettingsPage'));
const ChatAssistant = lazy(() => import('./components/ChatAssistant'));

const VALID_TABS = new Set(NAV_ITEMS.map((item) => item.id));

function getTabFromHash() {
  const raw = window.location.hash.replace(/^#\/?/, '').trim();
  return VALID_TABS.has(raw) ? raw : 'dashboard';
}

export default function App() {
  const [user, setUser] = useState(null);
  const [activeTab, setActiveTab] = useState(getTabFromHash);
  const [assistantOpen, setAssistantOpen] = useState(false);
  const [alertCount, setAlertCount] = useState(0);
  const [pendingRecCount, setPendingRecCount] = useState(0);

  const handleTabChange = useCallback((tabId) => {
    const next = VALID_TABS.has(tabId) ? tabId : 'dashboard';
    setActiveTab(next);
    if (window.location.hash !== `#${next}`) {
      window.location.hash = `#${next}`;
    }
  }, []);

  useEffect(() => {
    const onHashChange = () => {
      setActiveTab(getTabFromHash());
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  const refreshBadges = useCallback(async () => {
    try {
      const [alertsRes, recsRes] = await Promise.all([
        api.getAlerts(),
        api.getRecommendations('pending'),
      ]);
      setAlertCount((alertsRes.alerts || []).filter((a) => !a.acknowledged).length);
      setPendingRecCount((recsRes.recommendations || []).length);
    } catch {
      // ignore background badge refresh errors
    }
  }, []);

  useEffect(() => {
    if (user) {
      refreshBadges();
    }
  }, [user, refreshBadges]);

  if (!user) {
    return <LoginScreen onLogin={setUser} />;
  }

  return (
    <>
      <Layout
        activeTab={activeTab}
        onTabChange={handleTabChange}
        user={user}
        onLogout={() => setUser(null)}
        onToggleAssistant={() => setAssistantOpen((prev) => !prev)}
        alertCount={alertCount}
        pendingRecCount={pendingRecCount}
      >
        <Suspense fallback={<PageSkeleton />}>
          {activeTab === 'dashboard' && <DashboardOverview />}
          {activeTab === 'monitoring' && <ServerMonitoring />}
          {activeTab === 'predictions' && <AIPredictions />}
          {activeTab === 'optimization' && (
            <OptimizationEngine onRecommendationsUpdated={refreshBadges} />
          )}
          {activeTab === 'costs' && <CostAnalysis />}
          {activeTab === 'simulator' && <WhatIfSimulator />}
          {activeTab === 'alerts' && <AlertsPage onAlertsUpdated={refreshBadges} />}
          {activeTab === 'reports' && <ReportsPage />}
          {activeTab === 'settings' && <SettingsPage onDataChanged={refreshBadges} />}
        </Suspense>
      </Layout>

      {assistantOpen && (
        <Suspense fallback={null}>
          <ChatAssistant open={assistantOpen} onClose={() => setAssistantOpen(false)} />
        </Suspense>
      )}
    </>
  );
}

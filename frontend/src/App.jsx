import React, { useEffect, useState } from 'react';
import Layout from './components/Layout';
import LoginScreen from './components/LoginScreen';
import ChatAssistant from './components/ChatAssistant';
import DashboardOverview from './pages/DashboardOverview';
import ServerMonitoring from './pages/ServerMonitoring';
import AIPredictions from './pages/AIPredictions';
import OptimizationEngine from './pages/OptimizationEngine';
import CostAnalysis from './pages/CostAnalysis';
import WhatIfSimulator from './pages/WhatIfSimulator';
import AlertsPage from './pages/AlertsPage';
import ReportsPage from './pages/ReportsPage';
import SettingsPage from './pages/SettingsPage';
import { api } from './api';

export default function App() {
  const [user, setUser] = useState(null);
  const [activeTab, setActiveTab] = useState('dashboard');
  const [assistantOpen, setAssistantOpen] = useState(false);
  const [alertCount, setAlertCount] = useState(0);
  const [pendingRecCount, setPendingRecCount] = useState(0);

  const refreshBadges = async () => {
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
  };

  useEffect(() => {
    if (user) {
      refreshBadges();
    }
  }, [user]);

  if (!user) {
    return <LoginScreen onLogin={setUser} />;
  }

  return (
    <>
      <Layout
        activeTab={activeTab}
        onTabChange={setActiveTab}
        user={user}
        onLogout={() => setUser(null)}
        onToggleAssistant={() => setAssistantOpen((prev) => !prev)}
        alertCount={alertCount}
        pendingRecCount={pendingRecCount}
      >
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
      </Layout>

      <ChatAssistant open={assistantOpen} onClose={() => setAssistantOpen(false)} />
    </>
  );
}

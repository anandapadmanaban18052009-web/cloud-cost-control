import React, { useState } from 'react';
import {
  LayoutDashboard,
  Server,
  BrainCircuit,
  Sparkles,
  DollarSign,
  Sliders,
  Bell,
  FileText,
  Settings,
  ShieldCheck,
  MessageSquare,
  Menu,
  X,
  LogOut,
  AlertTriangle,
} from 'lucide-react';

export const NAV_ITEMS = [
  { id: 'dashboard', label: 'Dashboard Overview', icon: LayoutDashboard },
  { id: 'monitoring', label: 'Server Monitoring', icon: Server },
  { id: 'predictions', label: 'AI Predictions', icon: BrainCircuit },
  { id: 'optimization', label: 'Optimization Engine', icon: Sparkles },
  { id: 'costs', label: 'Cost Analysis', icon: DollarSign },
  { id: 'simulator', label: 'What-If Simulator', icon: Sliders },
  { id: 'alerts', label: 'Smart Alerts', icon: Bell },
  { id: 'reports', label: 'Reports', icon: FileText },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export default function Layout({
  activeTab,
  onTabChange,
  user,
  onLogout,
  onToggleAssistant,
  alertCount = 0,
  pendingRecCount = 0,
  children,
}) {
  const [mobileOpen, setMobileOpen] = useState(false);

  const handleNav = (id) => {
    onTabChange(id);
    setMobileOpen(false);
  };

  return (
    <div className="h-screen w-full overflow-hidden flex bg-slate-50 text-slate-900">
      {/* Mobile / Tablet overlay */}
      {mobileOpen && (
        <div
          className="fixed inset-0 bg-black/50 z-30 lg:hidden"
          onClick={() => setMobileOpen(false)}
        />
      )}

      {/* Fixed-Height Dark Navy Sidebar */}
      <aside
        aria-label="Primary Navigation"
        className={`fixed lg:static inset-y-0 left-0 z-40 h-screen w-68 shrink-0 bg-[#0B132B] text-slate-200 flex flex-col border-r border-slate-800/80 transition-transform duration-200 ${
          mobileOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        }`}
      >
        <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-emerald-500/20 border border-emerald-400/40 flex items-center justify-center shrink-0">
              <ShieldCheck className="w-5 h-5 text-emerald-400" />
            </div>
            <div className="min-w-0">
              <div className="text-sm font-bold text-white leading-tight truncate">Cloud Cost</div>
              <div className="text-xs font-semibold text-emerald-400 leading-tight truncate">Guardian AI</div>
            </div>
          </div>
          <button
            onClick={() => setMobileOpen(false)}
            className="lg:hidden p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 cursor-pointer"
            aria-label="Close navigation menu"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => handleNav(item.id)}
                aria-current={active ? 'page' : undefined}
                className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl text-sm font-medium text-left transition focus:outline-none focus:ring-2 focus:ring-emerald-400 cursor-pointer ${
                  active
                    ? 'bg-emerald-600 text-white shadow-sm'
                    : 'text-slate-300 hover:bg-white/5 hover:text-white'
                }`}
              >
                <span className="flex items-center gap-3 min-w-0">
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="whitespace-nowrap truncate">{item.label}</span>
                </span>
                {item.id === 'alerts' && alertCount > 0 && (
                  <span
                    className={`px-1.5 py-0.5 text-[10px] font-bold rounded-full shrink-0 ${
                      active ? 'bg-white text-emerald-700' : 'bg-amber-500 text-slate-950'
                    }`}
                  >
                    {alertCount}
                  </span>
                )}
                {item.id === 'optimization' && pendingRecCount > 0 && (
                  <span
                    className={`px-1.5 py-0.5 text-[10px] font-bold rounded-full shrink-0 ${
                      active ? 'bg-white text-emerald-700' : 'bg-emerald-500/20 text-emerald-300'
                    }`}
                  >
                    {pendingRecCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-800 space-y-2.5 shrink-0">
          <div className="px-3 py-2 rounded-xl bg-slate-900/80 border border-slate-800">
            <div className="text-[11px] font-semibold text-slate-400">Signed in as</div>
            <div className="text-xs font-medium text-white truncate">{user.email}</div>
            <div className="text-[10px] text-emerald-400 truncate">{user.role}</div>
          </div>
          <button
            onClick={onLogout}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-xs font-medium text-slate-300 hover:text-white hover:bg-white/5 focus:outline-none focus:ring-2 focus:ring-emerald-400 transition cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign Out
          </button>
        </div>
      </aside>

      {/* Right Column: Fixed Header + Independently Scrollable Main Content */}
      <div className="flex-1 flex flex-col min-w-0 h-screen overflow-hidden">
        <header className="shrink-0 z-20 bg-white border-b border-slate-200 px-4 lg:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-2 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100 cursor-pointer"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-amber-50 border border-amber-300 text-amber-800 text-xs font-semibold truncate">
              <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
              <span className="truncate">SIMULATION MODE – Using Sample Cloud Data</span>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              onClick={onToggleAssistant}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-[#0B132B] hover:bg-[#162447] focus:outline-none focus:ring-2 focus:ring-emerald-500 text-white text-xs font-semibold transition shadow-xs cursor-pointer"
            >
              <MessageSquare className="w-3.5 h-3.5 text-emerald-400" />
              <span>AI Cost Assistant</span>
            </button>
          </div>
        </header>

        <main className="flex-1 overflow-y-auto overflow-x-hidden p-4 lg:p-6">
          <div className="max-w-[1440px] w-full mx-auto">{children}</div>
        </main>
      </div>
    </div>
  );
}

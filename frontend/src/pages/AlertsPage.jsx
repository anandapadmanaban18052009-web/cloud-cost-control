import React, { useEffect, useState } from 'react';
import { Bell, AlertOctagon, AlertTriangle, Info, Check } from 'lucide-react';
import { api } from '../api';
import { PageSkeleton, ErrorBanner, EmptyState } from '../components/FeedbackStates';

const SEV_STYLE = {
  Critical: {
    badge: 'bg-red-100 text-red-800 border-red-200',
    border: 'border-l-red-600',
    icon: AlertOctagon,
    iconColor: 'text-red-600',
  },
  Warning: {
    badge: 'bg-amber-100 text-amber-800 border-amber-200',
    border: 'border-l-amber-500',
    icon: AlertTriangle,
    iconColor: 'text-amber-600',
  },
  Information: {
    badge: 'bg-sky-100 text-sky-800 border-sky-200',
    border: 'border-l-sky-500',
    icon: Info,
    iconColor: 'text-sky-600',
  },
};

export default function AlertsPage({ onAlertsUpdated }) {
  const [data, setData] = useState(null);
  const [severity, setSeverity] = useState('ALL');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = async (force = false) => {
    setLoading(true);
    setError('');
    try {
      const res = await api.getAlerts(severity, force);
      setData(res);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load(false);
  }, [severity]);

  const handleAck = async (id) => {
    await api.acknowledgeAlert(id);
    await load(true);
    onAlertsUpdated?.();
  };

  if (loading && !data) {
    return <PageSkeleton cards={3} charts={0} />;
  }

  if (error && !data) {
    return <ErrorBanner title="Failed to load smart alerts" message={error} onRetry={() => load(true)} />;
  }

  const s = data?.summary || {};
  const alerts = data?.alerts || [];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#0B132B]">Smart Alert System</h1>
          <p className="text-sm text-slate-500">
            Automated detection for CPU spikes, RAM pressure, cost anomalies, idle nodes, and ML capacity shortages.
          </p>
        </div>

        <select
          value={severity}
          onChange={(e) => setSeverity(e.target.value)}
          className="px-3.5 py-2 text-xs font-semibold bg-white border border-slate-200 rounded-xl shadow-xs focus:outline-none"
        >
          <option value="ALL">All Severities ({s.total || 0})</option>
          <option value="Critical">Critical ({s.critical || 0})</option>
          <option value="Warning">Warning ({s.warning || 0})</option>
          <option value="Information">Information ({s.information || 0})</option>
        </select>
      </div>

      <div className="space-y-3">
        {alerts.map((a) => {
          const cfg = SEV_STYLE[a.severity] || SEV_STYLE.Information;
          const Icon = cfg.icon;
          return (
            <div
              key={a.id}
              className={`bg-white rounded-xl border border-slate-200 border-l-4 ${cfg.border} p-4 shadow-xs flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3`}
            >
              <div className="flex items-start gap-3">
                <Icon className={`w-5 h-5 shrink-0 mt-0.5 ${cfg.iconColor}`} />
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold border ${cfg.badge}`}>
                      {a.severity}
                    </span>
                    <span className="text-xs font-semibold text-slate-500">{a.category}</span>
                    <span className="text-xs text-slate-400">· {a.server_name}</span>
                  </div>
                  <h3 className="text-sm font-bold text-[#0B132B]">{a.title}</h3>
                  <p className="text-xs text-slate-600">{a.message}</p>
                  <div className="text-[11px] text-slate-400">
                    Timestamp: {a.timestamp} · Observed: {a.metric_value} (Threshold: {a.threshold_value})
                  </div>
                </div>
              </div>

              <div className="shrink-0">
                {a.acknowledged ? (
                  <span className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-50 text-emerald-700 text-xs font-semibold">
                    <Check className="w-3.5 h-3.5" />
                    Acknowledged
                  </span>
                ) : (
                  <button
                    onClick={() => handleAck(a.id)}
                    className="px-3 py-1.5 rounded-lg bg-[#0B132B] hover:bg-[#162447] text-white text-xs font-semibold transition cursor-pointer"
                  >
                    Acknowledge
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

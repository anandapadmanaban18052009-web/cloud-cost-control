import React, { useEffect, useState } from 'react';
import { Settings, RotateCcw, Save, Cloud, CheckCircle2 } from 'lucide-react';
import { api } from '../api';
import { PageSkeleton, ErrorBanner } from '../components/FeedbackStates';

export default function SettingsPage({ onDataChanged }) {
  const [catalog, setCatalog] = useState([]);
  const [rates, setRates] = useState({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [savingId, setSavingId] = useState(null);
  const [resetting, setResetting] = useState(false);
  const [message, setMessage] = useState('');

  const load = async (force = false) => {
    setLoading(true);
    setError('');
    try {
      const res = await api.getPricing(force);
      setCatalog(res.catalog || []);
      const map = {};
      for (const item of res.catalog || []) {
        map[item.instance_type] = item.hourly_rate;
      }
      setRates(map);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load(false);
  }, []);

  const handleSaveRate = async (instanceType) => {
    const val = Number(rates[instanceType]);
    if (!Number.isFinite(val) || val <= 0) {
      setError(`Hourly rate for ${instanceType} must be a positive number.`);
      return;
    }
    setSavingId(instanceType);
    setMessage('');
    setError('');
    try {
      await api.updatePricingRate(instanceType, val);
      setMessage(`Updated simulated hourly rate for ${instanceType} and recalculated recommendations.`);
      onDataChanged?.();
    } catch (err) {
      setError(err.message);
    } finally {
      setSavingId(null);
    }
  };

  const handleReset = async () => {
    setResetting(true);
    setMessage('');
    setError('');
    try {
      await api.resetSimulation();
      await load(true);
      setMessage('Simulated 30-day telemetry, ML predictions, recommendations, and alerts have been reset.');
      onDataChanged?.();
    } catch (err) {
      setError(err.message);
    } finally {
      setResetting(false);
    }
  };

  if (loading && catalog.length === 0) {
    return <PageSkeleton cards={2} charts={0} />;
  }

  if (error && catalog.length === 0) {
    return <ErrorBanner title="Failed to load settings" message={error} onRetry={() => load(true)} />;
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#0B132B]">Platform Settings & Pricing Catalog</h1>
        <p className="text-sm text-slate-500">
          Configure simulated instance pricing, reset demonstration telemetry, and view future AWS integration readiness.
        </p>
      </div>

      {error && (
        <ErrorBanner title="Action failed" message={error} onRetry={() => load(true)} />
      )}
      {message && (
        <div className="flex items-center gap-2 p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 font-medium">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>{message}</span>
        </div>
      )}

      {/* Configurable Sample Pricing Dataset */}
      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-xs">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h2 className="text-sm font-bold text-[#0B132B]">Configurable Sample Pricing Dataset</h2>
            <p className="text-xs text-slate-500">
              Simulated rates only (not live AWS pricing). Editing a rate recalculates all server costs & savings.
            </p>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 text-slate-600 uppercase text-[11px]">
              <tr>
                <th className="px-4 py-3">Instance Type</th>
                <th className="px-4 py-3">Family</th>
                <th className="px-4 py-3">vCPU / RAM</th>
                <th className="px-4 py-3">Hourly Rate ($/hr)</th>
                <th className="px-4 py-3">Monthly Est. (730h)</th>
                <th className="px-4 py-3">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {catalog.map((item) => (
                <tr key={item.instance_type}>
                  <td className="px-4 py-3 font-semibold text-[#0B132B]">{item.instance_type}</td>
                  <td className="px-4 py-3 text-slate-600">{item.family}</td>
                  <td className="px-4 py-3">
                    {item.vcpu} vCPU · {item.ram_gb} GB
                  </td>
                  <td className="px-4 py-3">
                    <input
                      type="number"
                      step="0.005"
                      min="0.005"
                      value={rates[item.instance_type] ?? item.hourly_rate}
                      onChange={(e) =>
                        setRates((prev) => ({ ...prev, [item.instance_type]: e.target.value }))
                      }
                      className="w-24 px-2 py-1 border border-slate-300 rounded-md text-xs font-semibold"
                    />
                  </td>
                  <td className="px-4 py-3 font-semibold text-slate-700">
                    ${((Number(rates[item.instance_type] ?? item.hourly_rate)) * 730).toFixed(2)}/mo
                  </td>
                  <td className="px-4 py-3">
                    <button
                      onClick={() => handleSaveRate(item.instance_type)}
                      disabled={savingId === item.instance_type}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#0B132B] hover:bg-[#162447] text-white text-xs font-semibold cursor-pointer"
                    >
                      <Save className="w-3 h-3" />
                      {savingId === item.instance_type ? 'Saving...' : 'Apply'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Simulation & Future AWS Integration */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs space-y-3">
          <div className="flex items-center gap-2">
            <Settings className="w-4 h-4 text-[#0B132B]" />
            <h3 className="text-sm font-bold text-[#0B132B]">Simulation Data Controls</h3>
          </div>
          <p className="text-xs text-slate-600">
            Regenerate the 30-day hourly telemetry dataset and reset all approval statuses back to pending.
          </p>
          <button
            onClick={handleReset}
            disabled={resetting}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-600 text-slate-950 text-xs font-bold transition cursor-pointer"
          >
            <RotateCcw className={`w-3.5 h-3.5 ${resetting ? 'animate-spin' : ''}`} />
            {resetting ? 'Resetting Simulation...' : 'Reset Simulation Dataset'}
          </button>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs space-y-3">
          <div className="flex items-center gap-2">
            <Cloud className="w-4 h-4 text-emerald-600" />
            <h3 className="text-sm font-bold text-[#0B132B]">Future AWS Integration Architecture</h3>
          </div>
          <p className="text-xs text-slate-600 leading-relaxed">
            Currently running on <span className="font-semibold">SimulatedCloudProvider</span>. The backend
            implements an abstract <code className="px-1 py-0.5 bg-slate-100 rounded">CloudDataProvider</code>{' '}
            interface ready to connect <strong>AWS CloudWatch</strong>, <strong>AWS Cost Explorer</strong>, and{' '}
            <strong>authorized EC2 APIs</strong> without modifying the ML, optimization, or UI layers.
          </p>
        </div>
      </div>
    </div>
  );
}

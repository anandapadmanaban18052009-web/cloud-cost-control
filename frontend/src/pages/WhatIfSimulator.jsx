import React, { useEffect, useState } from 'react';
import { Sliders, Flame, Activity, ArrowDownCircle, Users } from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import { api } from '../api';
import { PageSkeleton, ErrorBanner } from '../components/FeedbackStates';

const PRESETS = [
  {
    id: 'HIGH_DEMAND',
    label: 'HIGH DEMAND',
    users: 10000,
    mult: 2.0,
    desc: 'Traffic spike (2.0x) — tests scale-up capacity & cost impact',
    icon: Flame,
    style: 'border-red-300 bg-red-50 text-red-800',
  },
  {
    id: 'NORMAL_DEMAND',
    label: 'NORMAL DEMAND',
    users: 5000,
    mult: 1.0,
    desc: 'Baseline workload (1.0x) — balanced steady-state',
    icon: Activity,
    style: 'border-sky-300 bg-sky-50 text-sky-800',
  },
  {
    id: 'LOW_DEMAND',
    label: 'LOW DEMAND',
    users: 2000,
    mult: 0.4,
    desc: 'Off-peak demand (0.4x) — evaluates excess capacity reduction',
    icon: ArrowDownCircle,
    style: 'border-emerald-300 bg-emerald-50 text-emerald-800',
  },
];

export default function WhatIfSimulator() {
  const [scenario, setScenario] = useState('NORMAL_DEMAND');
  const [concurrentUsers, setConcurrentUsers] = useState(5000);
  const [serverId, setServerId] = useState('ALL');
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const runSim = async (nextScenario = scenario, nextUsers = concurrentUsers, nextSrv = serverId) => {
    setLoading(true);
    setError('');
    try {
      const res = await api.runWhatIf({
        scenario: nextScenario,
        concurrent_users: nextUsers,
        server_id: nextSrv,
      });
      setResult(res);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    runSim('NORMAL_DEMAND', 5000, 'ALL');
  }, []);

  const selectPreset = (p) => {
    setScenario(p.id);
    setConcurrentUsers(p.users);
    runSim(p.id, p.users, serverId);
  };

  const handleSliderChange = (val) => {
    const u = Number(val);
    setConcurrentUsers(u);
    const derived = u >= 7500 ? 'HIGH_DEMAND' : u <= 3000 ? 'LOW_DEMAND' : 'NORMAL_DEMAND';
    setScenario(derived);
  };

  const summary = result?.summary || {};
  const servers = result?.servers || [];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#0B132B]">Interactive What-If Workload Simulator</h1>
        <p className="text-sm text-slate-500">
          Test demand surges or drops using real capacity headroom calculations and the configurable pricing catalog.
        </p>
      </div>

      {/* Scenario Presets */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {PRESETS.map((p) => {
          const Icon = p.icon;
          const active = scenario === p.id;
          return (
            <button
              key={p.id}
              onClick={() => selectPreset(p)}
              className={`text-left p-4 rounded-xl border-2 transition cursor-pointer ${
                active ? p.style : 'bg-white border-slate-200 hover:border-slate-300'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold tracking-wider">{p.label}</span>
                <Icon className="w-4 h-4" />
              </div>
              <div className="text-lg font-bold mt-1">{p.users.toLocaleString()} Users ({p.mult}x)</div>
              <p className="text-xs opacity-85 mt-1">{p.desc}</p>
            </button>
          );
        })}
      </div>

      {/* Interactive Controls */}
      <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="flex-1 space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-xs font-bold text-[#0B132B] flex items-center gap-1.5">
                <Users className="w-4 h-4 text-emerald-600" />
                Simulated Concurrent Users: {concurrentUsers.toLocaleString()} (
                {(concurrentUsers / 5000).toFixed(2)}x baseline)
              </label>
              <span className="text-xs text-slate-500">Range: 500 – 20,000 users</span>
            </div>
            <input
              type="range"
              min={500}
              max={20000}
              step={500}
              value={concurrentUsers}
              onChange={(e) => handleSliderChange(e.target.value)}
              onMouseUp={() => runSim(scenario, concurrentUsers, serverId)}
              onTouchEnd={() => runSim(scenario, concurrentUsers, serverId)}
              className="w-full accent-emerald-600 cursor-pointer"
            />
          </div>

          <div className="flex items-center gap-3">
            <select
              value={serverId}
              onChange={(e) => {
                setServerId(e.target.value);
                runSim(scenario, concurrentUsers, e.target.value);
              }}
              className="px-3 py-2 text-xs font-semibold bg-slate-50 border border-slate-200 rounded-lg"
            >
              <option value="ALL">Entire Server Fleet</option>
              {servers.map((s) => (
                <option key={s.server_id} value={s.server_id}>
                  {s.server_name}
                </option>
              ))}
            </select>

            <button
              onClick={() => runSim(scenario, concurrentUsers, serverId)}
              disabled={loading}
              className="px-4 py-2 rounded-lg bg-[#0B132B] hover:bg-[#162447] text-white text-xs font-semibold transition cursor-pointer"
            >
              {loading ? 'Calculating...' : 'Run Simulation'}
            </button>
          </div>
        </div>
      </div>

      {/* Simulation Results KPIs */}
      {loading && !result ? (
        <PageSkeleton cards={4} charts={2} />
      ) : error && !result ? (
        <ErrorBanner title="Simulation failed" message={error} onRetry={() => runSim(scenario, concurrentUsers, serverId)} />
      ) : result && (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs">
              <div className="text-xs text-slate-500">Current Monthly Cost</div>
              <div className="text-2xl font-bold text-[#0B132B] mt-1">
                ${summary.current_monthly_cost?.toLocaleString()}
              </div>
            </div>
            <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs">
              <div className="text-xs text-slate-500">Simulated Recommended Cost</div>
              <div className="text-2xl font-bold text-emerald-600 mt-1">
                ${summary.simulated_monthly_cost?.toLocaleString()}
              </div>
            </div>
            <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs">
              <div className="text-xs text-slate-500">Cost Difference</div>
              <div
                className={`text-2xl font-bold mt-1 ${
                  summary.cost_difference <= 0 ? 'text-emerald-600' : 'text-amber-600'
                }`}
              >
                {summary.cost_difference >= 0 ? '+' : ''}
                ${summary.cost_difference?.toLocaleString()} ({summary.cost_difference_pct >= 0 ? '+' : ''}
                {summary.cost_difference_pct}%)
              </div>
            </div>
            <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs">
              <div className="text-xs text-slate-500">Capacity Actions</div>
              <div className="text-sm font-bold text-[#0B132B] mt-2">
                {summary.servers_needing_scale_up} Scale-Up · {summary.servers_with_savings} Downsize
              </div>
            </div>
          </div>

          {/* Dynamic Charts */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs">
              <h2 className="text-sm font-bold text-[#0B132B] mb-1">Baseline vs Simulated CPU (%)</h2>
              <p className="text-xs text-slate-500 mb-4">Projected compute utilization under {concurrentUsers.toLocaleString()} users</p>
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={servers}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                    <XAxis dataKey="server_name" tick={{ fontSize: 10 }} interval={0} angle={-15} textAnchor="end" height={50} />
                    <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} unit="%" />
                    <Tooltip />
                    <Legend />
                    <Bar dataKey="current_cpu_pct" name="Baseline CPU %" fill="#94A3B8" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="simulated_cpu_pct" name="Simulated CPU %" fill="#0B132B" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs">
              <h2 className="text-sm font-bold text-[#0B132B] mb-1">Current vs Simulated Monthly Cost ($)</h2>
              <p className="text-xs text-slate-500 mb-4">Instance cost impact after capacity matching</p>
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={servers}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                    <XAxis dataKey="server_name" tick={{ fontSize: 10 }} interval={0} angle={-15} textAnchor="end" height={50} />
                    <YAxis tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Legend />
                    <Bar dataKey="current_monthly_cost" name="Current ($/mo)" fill="#0B132B" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="simulated_monthly_cost" name="Simulated ($/mo)" fill="#10B981" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          {/* Per-Server Action Table */}
          <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-xs">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h2 className="text-sm font-bold text-[#0B132B]">Simulated Capacity & Cost Breakdown</h2>
              <span className="text-[11px] text-slate-500">{result.note}</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 text-slate-600 uppercase text-[11px]">
                  <tr>
                    <th className="px-4 py-3">Server</th>
                    <th className="px-4 py-3">Current Config</th>
                    <th className="px-4 py-3">Sim CPU / RAM</th>
                    <th className="px-4 py-3">Recommended Action</th>
                    <th className="px-4 py-3">Current Cost</th>
                    <th className="px-4 py-3">Simulated Cost</th>
                    <th className="px-4 py-3">Delta</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {servers.map((s) => (
                    <tr key={s.server_id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3 font-semibold text-[#0B132B]">{s.server_name}</td>
                      <td className="px-4 py-3 text-slate-600">{s.current_instance}</td>
                      <td className="px-4 py-3">
                        CPU <strong>{s.simulated_cpu_pct}%</strong> · RAM <strong>{s.simulated_ram_pct}%</strong>
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`px-2 py-0.5 rounded-full font-semibold ${
                            s.status_flag === 'Scale Up Required'
                              ? 'bg-red-50 text-red-700'
                              : s.status_flag === 'Optimization Opportunity'
                              ? 'bg-emerald-50 text-emerald-700'
                              : 'bg-slate-100 text-slate-700'
                          }`}
                        >
                          {s.recommended_action}
                        </span>
                      </td>
                      <td className="px-4 py-3">${s.current_monthly_cost}</td>
                      <td className="px-4 py-3 font-semibold">${s.simulated_monthly_cost}</td>
                      <td
                        className={`px-4 py-3 font-bold ${
                          s.cost_difference <= 0 ? 'text-emerald-600' : 'text-amber-600'
                        }`}
                      >
                        {s.cost_difference >= 0 ? '+' : ''}
                        ${s.cost_difference}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

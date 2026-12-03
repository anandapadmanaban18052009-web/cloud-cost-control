import React, { useEffect, useState } from 'react';
import {
  DollarSign,
  Server,
  Cpu,
  HardDrive,
  TrendingDown,
  PauseCircle,
  Calendar,
  Filter,
  RefreshCw,
} from 'lucide-react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  LineChart,
  Line,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import { api } from '../api';

function KpiCard({ title, value, subtitle, icon: Icon, accent = 'navy' }) {
  const accentClasses = {
    navy: 'bg-[#0B132B]/10 text-[#0B132B]',
    emerald: 'bg-emerald-50 text-emerald-700',
    amber: 'bg-amber-50 text-amber-700',
    blue: 'bg-sky-50 text-sky-700',
  };
  return (
    <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs">
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="text-xs font-medium text-slate-500">{title}</p>
          <p className="text-xl font-bold text-slate-900 mt-1">{value}</p>
          {subtitle && <p className="text-[11px] text-slate-500 mt-1">{subtitle}</p>}
        </div>
        <div className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${accentClasses[accent]}`}>
          <Icon className="w-4 h-4" />
        </div>
      </div>
    </div>
  );
}

export default function DashboardOverview() {
  const [days, setDays] = useState(14);
  const [serverId, setServerId] = useState('ALL');
  const [category, setCategory] = useState('ALL');
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const fetchDashboard = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.getDashboard({ days, serverId, category });
      setData(res);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchDashboard();
  }, [days, serverId, category]);

  if (loading && !data) {
    return (
      <div className="flex flex-col items-center justify-center h-64 gap-3 text-sm text-slate-600">
        <RefreshCw className="w-6 h-6 text-emerald-600 animate-spin" />
        <span>Loading cloud telemetry & ML analytics...</span>
      </div>
    );
  }

  if (error) {
    return (
      <div className="p-5 rounded-xl bg-red-50 border border-red-200 text-sm text-red-800 space-y-3">
        <div className="font-semibold">Failed to load dashboard: {error}</div>
        <p className="text-xs text-red-700">
          Ensure the FastAPI backend is reachable at <code className="px-1 py-0.5 bg-red-100 rounded">/api/dashboard</code> (or configured via <code className="px-1 py-0.5 bg-red-100 rounded">VITE_API_BASE_URL</code>).
        </p>
        <button
          onClick={fetchDashboard}
          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-red-700 hover:bg-red-800 text-white text-xs font-semibold cursor-pointer"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          Retry
        </button>
      </div>
    );
  }

  const ov = data.overview;
  const costCompData = [
    {
      name: 'Monthly Spend',
      Before: data.cost_comparison.before_optimization,
      After: data.cost_comparison.after_optimization,
    },
  ];

  return (
    <div className="space-y-6">
      {/* Header & Filters */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#0B132B]">Cloud Cost & Resource Overview</h1>
          <p className="text-sm text-slate-500">
            Real-time simulated monitoring, ML demand forecasting, and optimization insights.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 bg-white p-2 rounded-xl border border-slate-200 shadow-xs">
          <div className="flex items-center gap-1.5 px-2 text-xs font-medium text-slate-500">
            <Calendar className="w-3.5 h-3.5" />
            <select
              value={days}
              onChange={(e) => setDays(Number(e.target.value))}
              className="bg-transparent text-slate-800 font-semibold focus:outline-none cursor-pointer"
            >
              <option value={7}>Last 7 Days</option>
              <option value={14}>Last 14 Days</option>
              <option value={30}>Last 30 Days</option>
            </select>
          </div>

          <div className="h-4 w-px bg-slate-200" />

          <div className="flex items-center gap-1.5 px-2 text-xs font-medium text-slate-500">
            <Filter className="w-3.5 h-3.5" />
            <select
              value={category}
              onChange={(e) => {
                setCategory(e.target.value);
                setServerId('ALL');
              }}
              className="bg-transparent text-slate-800 font-semibold focus:outline-none cursor-pointer"
            >
              <option value="ALL">All Workloads</option>
              {data.filters.categories.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <div className="h-4 w-px bg-slate-200" />

          <div className="flex items-center gap-1.5 px-2 text-xs font-medium text-slate-500">
            <Server className="w-3.5 h-3.5" />
            <select
              value={serverId}
              onChange={(e) => setServerId(e.target.value)}
              className="bg-transparent text-slate-800 font-semibold focus:outline-none cursor-pointer"
            >
              <option value="ALL">All Servers</option>
              {data.filters.servers
                .filter((s) => category === 'ALL' || s.workload_category === category)
                .map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
            </select>
          </div>

          <button
            onClick={fetchDashboard}
            className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-600 cursor-pointer"
            title="Refresh data"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* 7 Overview Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7 gap-4">
        <KpiCard
          title="Total Cloud Resources"
          value={ov.total_active_servers}
          subtitle="Active monitored nodes"
          icon={Server}
          accent="navy"
        />
        <KpiCard
          title="Estimated Monthly Cost"
          value={`$${ov.estimated_monthly_expenses.toLocaleString()}`}
          subtitle="730 hrs/mo run-rate"
          icon={DollarSign}
          accent="blue"
        />
        <KpiCard
          title="Potential Cost Savings"
          value={`$${ov.estimated_potential_savings.toLocaleString()}/mo`}
          subtitle="Est. simulated savings"
          icon={TrendingDown}
          accent="emerald"
        />
        <KpiCard
          title="Average CPU Usage"
          value={`${ov.avg_cpu_utilization}%`}
          subtitle="Across selected scope"
          icon={Cpu}
          accent="blue"
        />
        <KpiCard
          title="Average RAM Usage"
          value={`${ov.avg_ram_utilization}%`}
          subtitle="Memory utilization"
          icon={HardDrive}
          accent="blue"
        />
        <KpiCard
          title={`Cloud Spend (${days}d)`}
          value={`$${ov.total_cloud_expenses.toLocaleString()}`}
          subtitle="Simulated period total"
          icon={DollarSign}
          accent="navy"
        />
        <KpiCard
          title="Potentially Idle"
          value={ov.potentially_idle_servers}
          subtitle="Multi-factor check"
          icon={PauseCircle}
          accent="amber"
        />
      </div>

      {/* Charts Row 1: CPU & RAM over time */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs">
          <h2 className="text-sm font-bold text-[#0B132B] mb-1">CPU Utilization Over Time (%)</h2>
          <p className="text-xs text-slate-500 mb-4">6-hour averaged compute utilization</p>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={data.time_series}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="timestamp" tick={{ fontSize: 10 }} minTickGap={24} />
                <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} unit="%" />
                <Tooltip />
                <Area
                  type="monotone"
                  dataKey="cpu_pct"
                  name="CPU %"
                  stroke="#0B132B"
                  fill="#0B132B"
                  fillOpacity={0.14}
                  strokeWidth={2}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs">
          <h2 className="text-sm font-bold text-[#0B132B] mb-1">RAM Utilization Over Time (%)</h2>
          <p className="text-xs text-slate-500 mb-4">6-hour averaged memory consumption</p>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={data.time_series}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="timestamp" tick={{ fontSize: 10 }} minTickGap={24} />
                <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} unit="%" />
                <Tooltip />
                <Area
                  type="monotone"
                  dataKey="ram_pct"
                  name="RAM %"
                  stroke="#10B981"
                  fill="#10B981"
                  fillOpacity={0.18}
                  strokeWidth={2}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Charts Row 2: Network & Server Comparison */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs">
          <h2 className="text-sm font-bold text-[#0B132B] mb-1">Network I/O Over Time (Mbps)</h2>
          <p className="text-xs text-slate-500 mb-4">Inbound vs outbound traffic volume</p>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={data.time_series}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="timestamp" tick={{ fontSize: 10 }} minTickGap={24} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Legend />
                <Line type="monotone" dataKey="network_in_mbps" name="Net In (Mbps)" stroke="#0284C7" dot={false} strokeWidth={2} />
                <Line type="monotone" dataKey="network_out_mbps" name="Net Out (Mbps)" stroke="#10B981" dot={false} strokeWidth={2} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs">
          <h2 className="text-sm font-bold text-[#0B132B] mb-1">Server Utilization Comparison</h2>
          <p className="text-xs text-slate-500 mb-4">Average CPU vs RAM across filtered servers</p>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.server_comparison}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="name" tick={{ fontSize: 10 }} interval={0} angle={-15} textAnchor="end" height={50} />
                <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} unit="%" />
                <Tooltip />
                <Legend />
                <Bar dataKey="cpu_pct" name="Avg CPU %" fill="#0B132B" radius={[4, 4, 0, 0]} />
                <Bar dataKey="ram_pct" name="Avg RAM %" fill="#10B981" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Charts Row 3: Daily Spend, Predicted vs Actual, Before vs After Optimization */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs">
          <h2 className="text-sm font-bold text-[#0B132B] mb-1">Daily Spending Trend ($)</h2>
          <p className="text-xs text-slate-500 mb-4">Current vs optimized daily run-rate</p>
          <div className="h-60">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={data.daily_spending}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="date" tick={{ fontSize: 10 }} minTickGap={16} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Legend />
                <Line type="monotone" dataKey="spend" name="Current ($)" stroke="#0B132B" dot={false} strokeWidth={2} />
                <Line type="monotone" dataKey="optimized_spend" name="Optimized ($)" stroke="#10B981" dot={false} strokeWidth={2} strokeDasharray="4 4" />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs">
          <h2 className="text-sm font-bold text-[#0B132B] mb-1">Predicted vs Actual CPU</h2>
          <p className="text-xs text-slate-500 mb-4">
            Holdout test validation ({data.predicted_vs_actual_server})
          </p>
          <div className="h-60">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={data.predicted_vs_actual}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="timestamp" tick={{ fontSize: 10 }} minTickGap={20} />
                <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} />
                <Tooltip />
                <Legend />
                <Line type="monotone" dataKey="actual_cpu" name="Actual CPU %" stroke="#0B132B" dot={false} strokeWidth={2} />
                <Line type="monotone" dataKey="predicted_cpu" name="Predicted CPU %" stroke="#10B981" dot={false} strokeWidth={2} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs">
          <h2 className="text-sm font-bold text-[#0B132B] mb-1">Cost Before vs After Optimization</h2>
          <p className="text-xs text-slate-500 mb-4">Estimated monthly savings impact</p>
          <div className="h-60">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={costCompData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Legend />
                <Bar dataKey="Before" name="Before ($/mo)" fill="#0B132B" radius={[6, 6, 0, 0]} />
                <Bar dataKey="After" name="After ($/mo)" fill="#10B981" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
    </div>
  );
}

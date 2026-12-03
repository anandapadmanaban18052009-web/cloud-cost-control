import React, { useEffect, useState } from 'react';
import { Server, Cpu, HardDrive, Activity, Network, Database } from 'lucide-react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import { api } from '../api';
import { PageSkeleton, ErrorBanner, EmptyState } from '../components/FeedbackStates';

const HEALTH_BADGES = {
  Healthy: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  'Healthy (Memory-Bound)': 'bg-sky-50 text-sky-700 border-sky-200',
  'Healthy (Peak-Sensitive)': 'bg-indigo-50 text-indigo-700 border-indigo-200',
  'Over-Provisioned': 'bg-amber-50 text-amber-700 border-amber-200',
  'Low Utilization': 'bg-amber-50 text-amber-700 border-amber-200',
  'High Utilization': 'bg-red-50 text-red-700 border-red-200',
  'Potentially Idle': 'bg-slate-100 text-slate-700 border-slate-300',
};

export default function ServerMonitoring() {
  const [servers, setServers] = useState([]);
  const [selected, setSelected] = useState(null);
  const [category, setCategory] = useState('ALL');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadServers = async (force = false) => {
    setLoading(true);
    setError('');
    try {
      const res = await api.getServers({ days: 7, category, force });
      setServers(res.servers);
      if (res.servers.length > 0 && !res.servers.find((s) => s.id === selected?.id)) {
        setSelected(res.servers[0]);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadServers(false);
  }, [category]);

  const categories = ['ALL', 'Web / API', 'Database', 'Cache / Queue', 'Analytics / ML', 'Batch / Worker', 'Staging / Dev'];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#0B132B]">Cloud Resource Monitoring</h1>
          <p className="text-sm text-slate-500">
            Per-server telemetry & multi-factor classification (CPU, memory, peak demand, workload, and availability).
          </p>
        </div>

        <select
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          className="px-3 py-2 text-xs font-semibold bg-white border border-slate-200 rounded-xl shadow-xs focus:outline-none"
        >
          {categories.map((c) => (
            <option key={c} value={c}>
              {c === 'ALL' ? 'All Workload Categories' : c}
            </option>
          ))}
        </select>
      </div>

      {loading && servers.length === 0 ? (
        <PageSkeleton cards={4} charts={1} />
      ) : error && servers.length === 0 ? (
        <ErrorBanner title="Failed to load server monitoring" message={error} onRetry={() => loadServers(true)} />
      ) : servers.length === 0 ? (
        <EmptyState title="No servers match this filter" description="Try selecting All Workload Categories to view the full fleet." />
      ) : (
        <>
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
            {servers.map((srv) => {
              const isSelected = selected?.id === srv.id;
              return (
                <div
                  key={srv.id}
                  onClick={() => setSelected(srv)}
                  className={`bg-white rounded-xl border p-4 shadow-xs cursor-pointer transition ${
                    isSelected
                      ? 'border-emerald-500 ring-2 ring-emerald-500/20'
                      : 'border-slate-200 hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
                        <h3 className="text-sm font-bold text-[#0B132B] truncate">{srv.name}</h3>
                      </div>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        {srv.instance_type} · {srv.vcpu} vCPU · {srv.ram_gb} GB
                      </p>
                    </div>
                    <span className="text-xs font-bold text-slate-700">${srv.monthly_cost}/mo</span>
                  </div>

                  <div className="mt-3">
                    <span
                      className={`inline-block px-2 py-0.5 text-[11px] font-semibold rounded-full border ${
                        HEALTH_BADGES[srv.health_classification] || HEALTH_BADGES.Healthy
                      }`}
                    >
                      {srv.health_classification}
                    </span>
                  </div>

                  <div className="mt-4 space-y-2 text-xs">
                    <div>
                      <div className="flex justify-between text-slate-600 mb-0.5">
                        <span className="flex items-center gap-1"><Cpu className="w-3 h-3" /> CPU (Avg / Peak)</span>
                        <span className="font-semibold">{srv.avg_cpu_pct}% / {srv.peak_cpu_pct}%</span>
                      </div>
                      <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden">
                        <div
                          className={`h-full rounded-full ${
                            srv.avg_cpu_pct > 75 ? 'bg-red-500' : 'bg-[#0B132B]'
                          }`}
                          style={{ width: `${Math.min(100, srv.avg_cpu_pct)}%` }}
                        />
                      </div>
                    </div>

                    <div>
                      <div className="flex justify-between text-slate-600 mb-0.5">
                        <span className="flex items-center gap-1"><HardDrive className="w-3 h-3" /> RAM (Avg / Peak)</span>
                        <span className="font-semibold">{srv.avg_ram_pct}% / {srv.peak_ram_pct}%</span>
                      </div>
                      <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden">
                        <div
                          className={`h-full rounded-full ${
                            srv.avg_ram_pct > 80 ? 'bg-amber-500' : 'bg-emerald-500'
                          }`}
                          style={{ width: `${Math.min(100, srv.avg_ram_pct)}%` }}
                        />
                      </div>
                    </div>
                  </div>

                  <div className="mt-3 pt-3 border-t border-slate-100 grid grid-cols-3 gap-2 text-[11px] text-slate-500">
                    <div>
                      <div className="font-medium text-slate-700">{srv.network_in_mbps}/{srv.network_out_mbps}</div>
                      <div>Net Mbps</div>
                    </div>
                    <div>
                      <div className="font-medium text-slate-700">{srv.storage_pct}%</div>
                      <div>Storage</div>
                    </div>
                    <div>
                      <div className="font-medium text-slate-700">{srv.request_volume.toLocaleString()}</div>
                      <div>Req/hr</div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Selected Server Detailed History */}
          {selected && (
            <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 mb-4">
                <div>
                  <h2 className="text-base font-bold text-[#0B132B]">
                    {selected.name} — 48-Hour Resource Usage History
                  </h2>
                  <p className="text-xs text-slate-500">
                    Workload: {selected.workload_category} · Availability: {selected.availability_tier} · Environment: {selected.environment}
                  </p>
                </div>
                <span
                  className={`px-2.5 py-1 text-xs font-semibold rounded-full border self-start ${
                    HEALTH_BADGES[selected.health_classification] || HEALTH_BADGES.Healthy
                  }`}
                >
                  {selected.health_classification}
                </span>
              </div>

              <div className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart
                    data={selected.history.map((h) => ({
                      ...h,
                      ts: h.timestamp.slice(5, 16).replace('T', ' '),
                    }))}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                    <XAxis dataKey="ts" tick={{ fontSize: 10 }} minTickGap={24} />
                    <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} unit="%" />
                    <Tooltip />
                    <Legend />
                    <Area
                      type="monotone"
                      dataKey="cpu_pct"
                      name="CPU %"
                      stroke="#0B132B"
                      fill="#0B132B"
                      fillOpacity={0.12}
                      strokeWidth={2}
                    />
                    <Area
                      type="monotone"
                      dataKey="ram_pct"
                      name="RAM %"
                      stroke="#10B981"
                      fill="#10B981"
                      fillOpacity={0.15}
                      strokeWidth={2}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}

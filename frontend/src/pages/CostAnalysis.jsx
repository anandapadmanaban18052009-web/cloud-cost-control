import React, { useEffect, useState } from 'react';
import { Info } from 'lucide-react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import { api } from '../api';
import { PageSkeleton, ErrorBanner } from '../components/FeedbackStates';

const PIE_COLORS = ['#0B132B', '#10B981', '#0284C7', '#F59E0B', '#6366F1', '#64748B'];

export default function CostAnalysis() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadCosts = async (force = false) => {
    setLoading(true);
    setError('');
    try {
      const res = await api.getCosts(force);
      setData(res);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadCosts(false);
  }, []);

  if (loading && !data) {
    return <PageSkeleton cards={5} charts={2} />;
  }

  if (error && !data) {
    return (
      <ErrorBanner
        title="Failed to load cost analysis"
        message={error}
        onRetry={() => loadCosts(true)}
      />
    );
  }

  const s = data.summary;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#0B132B]">Cloud Cost Analysis & Forecasting</h1>
        <p className="text-sm text-slate-500">
          Daily, weekly, and monthly spending analysis, service/server cost allocation, and 6-month forecast.
        </p>
      </div>

      <div className="flex items-start gap-2.5 p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900">
        <Info className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
        <span>{data.disclaimer}</span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs">
          <div className="text-xs text-slate-500">30-Day Spend</div>
          <div className="text-xl font-bold text-[#0B132B] mt-1">${s.total_30d_spend.toLocaleString()}</div>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs">
          <div className="text-xs text-slate-500">Monthly Run-Rate</div>
          <div className="text-xl font-bold text-[#0B132B] mt-1">${s.current_monthly_run_rate.toLocaleString()}</div>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs">
          <div className="text-xs text-slate-500">Post-Optimization</div>
          <div className="text-xl font-bold text-emerald-600 mt-1">${s.post_optimization_monthly.toLocaleString()}</div>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs">
          <div className="text-xs text-slate-500">Est. Monthly Savings</div>
          <div className="text-xl font-bold text-emerald-600 mt-1">${s.estimated_monthly_savings.toLocaleString()}</div>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs">
          <div className="text-xs text-slate-500">Est. Yearly Savings</div>
          <div className="text-xl font-bold text-emerald-700 mt-1">${s.estimated_yearly_savings.toLocaleString()}</div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs">
          <h2 className="text-sm font-bold text-[#0B132B] mb-1">Daily Cloud Spending ($)</h2>
          <p className="text-xs text-slate-500 mb-4">30-day historical simulated daily cost</p>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={data.daily_spending}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="date" tick={{ fontSize: 10 }} minTickGap={16} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Area type="monotone" dataKey="cost" name="Daily Cost ($)" stroke="#0B132B" fill="#0B132B" fillOpacity={0.14} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs">
          <h2 className="text-sm font-bold text-[#0B132B] mb-1">6-Month Spending Forecast ($)</h2>
          <p className="text-xs text-slate-500 mb-4">Unoptimized trajectory vs optimized run-rate</p>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={data.forecast_6m}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Legend />
                <Line type="monotone" dataKey="projected_unoptimized" name="Before Optimization" stroke="#0B132B" strokeWidth={2} />
                <Line type="monotone" dataKey="projected_optimized" name="After Optimization" stroke="#10B981" strokeWidth={2} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs">
          <h2 className="text-sm font-bold text-[#0B132B] mb-1">Service-Wise Cost Breakdown</h2>
          <p className="text-xs text-slate-500 mb-4">30-day simulated spend by workload category</p>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={data.service_breakdown}
                  dataKey="cost_30d"
                  nameKey="service"
                  cx="50%"
                  cy="50%"
                  outerRadius={88}
                  label={({ service, share_pct }) => `${service} (${share_pct}%)`}
                >
                  {data.service_breakdown.map((_, i) => (
                    <Cell key={i} fill={PIE_COLORS[i % PIE_COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs">
          <h2 className="text-sm font-bold text-[#0B132B] mb-1">Server-Wise Cost: Current vs Optimized</h2>
          <p className="text-xs text-slate-500 mb-4">Monthly simulated cost per virtual server</p>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.server_breakdown}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="name" tick={{ fontSize: 10 }} interval={0} angle={-15} textAnchor="end" height={50} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Legend />
                <Bar dataKey="monthly_cost" name="Current ($/mo)" fill="#0B132B" radius={[4, 4, 0, 0]} />
                <Bar dataKey="optimized_monthly_cost" name="Optimized ($/mo)" fill="#10B981" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
    </div>
  );
}

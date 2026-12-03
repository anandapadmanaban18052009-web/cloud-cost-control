import React, { useEffect, useState } from 'react';
import { BrainCircuit, Info, TrendingUp, TrendingDown } from 'lucide-react';
import {
  ResponsiveContainer,
  LineChart,
  Line,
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

export default function AIPredictions() {
  const [predictions, setPredictions] = useState([]);
  const [selectedId, setSelectedId] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadPredictions = async (force = false) => {
    setLoading(true);
    setError('');
    try {
      const res = await api.getPredictions('ALL', force);
      setPredictions(res.predictions || []);
      if (res.predictions?.length > 0 && !selectedId) {
        setSelectedId(res.predictions[0].server_id);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadPredictions(false);
  }, []);

  if (loading && predictions.length === 0) {
    return <PageSkeleton cards={4} charts={2} />;
  }

  if (error && predictions.length === 0) {
    return (
      <ErrorBanner
        title="Failed to load AI predictions"
        message={error}
        onRetry={() => loadPredictions(true)}
      />
    );
  }

  const current = predictions.find((p) => p.server_id === selectedId) || predictions[0];
  if (!current) {
    return <EmptyState title="No predictions available" description="Telemetry data is required to generate ML forecasts." />;
  }

  const actualVsPredData = current.actual_vs_predicted.map((pt) => ({
    ...pt,
    ts: pt.timestamp.slice(5, 16).replace('T', ' '),
  }));

  const forecastData = current.forecast.map((pt) => ({
    ...pt,
    ts: pt.timestamp.slice(5, 16).replace('T', ' '),
  }));

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#0B132B]">AI-Powered Demand Prediction</h1>
          <p className="text-sm text-slate-500">
            Scikit-learn RandomForestRegressor trained on lagged CPU/RAM, network, request volume, and temporal features.
          </p>
        </div>

        <select
          value={current.server_id}
          onChange={(e) => setSelectedId(e.target.value)}
          className="px-3.5 py-2 text-xs font-semibold bg-white border border-slate-200 rounded-xl shadow-xs focus:outline-none"
        >
          {predictions.map((p) => (
            <option key={p.server_id} value={p.server_id}>
              {p.server_name} ({p.workload_category})
            </option>
          ))}
        </select>
      </div>

      {/* Statistical Estimate Disclaimer */}
      <div className="flex items-start gap-2.5 p-3.5 rounded-xl bg-sky-50 border border-sky-200 text-xs text-sky-900">
        <Info className="w-4 h-4 text-sky-600 shrink-0 mt-0.5" />
        <div>
          <span className="font-semibold">Model Validation & Disclaimer: </span>
          {current.disclaimer} Accuracy metrics below are computed on a real chronological 20% holdout test split (
          {current.train_samples} train / {current.test_samples} test hourly samples).
        </div>
      </div>

      {/* Real MAE & R² Metrics */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs">
          <div className="text-xs font-medium text-slate-500">CPU Test MAE</div>
          <div className="text-2xl font-bold text-[#0B132B] mt-1">{current.metrics.cpu_mae}%</div>
          <div className="text-[11px] text-slate-500 mt-1">Mean Absolute Error (holdout)</div>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs">
          <div className="text-xs font-medium text-slate-500">CPU Test R² Score</div>
          <div className="text-2xl font-bold text-emerald-600 mt-1">{current.metrics.cpu_r2}</div>
          <div className="text-[11px] text-slate-500 mt-1">Explained variance on test data</div>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs">
          <div className="text-xs font-medium text-slate-500">RAM Test MAE</div>
          <div className="text-2xl font-bold text-[#0B132B] mt-1">{current.metrics.ram_mae}%</div>
          <div className="text-[11px] text-slate-500 mt-1">Mean Absolute Error (holdout)</div>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs">
          <div className="text-xs font-medium text-slate-500">RAM Test R² Score</div>
          <div className="text-2xl font-bold text-emerald-600 mt-1">{current.metrics.ram_r2}</div>
          <div className="text-[11px] text-slate-500 mt-1">Explained variance on test data</div>
        </div>
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs">
          <h2 className="text-sm font-bold text-[#0B132B] mb-1">
            48-Hour Forward Demand Forecast ({current.server_name})
          </h2>
          <p className="text-xs text-slate-500 mb-4">
            Projected Avg CPU: {current.summary.avg_predicted_cpu_pct}% (Peak {current.summary.peak_predicted_cpu_pct}%) · RAM: {current.summary.avg_predicted_ram_pct}%
          </p>
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={forecastData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="ts" tick={{ fontSize: 10 }} minTickGap={20} />
                <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} unit="%" />
                <Tooltip />
                <Legend />
                <Area
                  type="monotone"
                  dataKey="predicted_cpu_pct"
                  name="Forecast CPU %"
                  stroke="#0B132B"
                  fill="#0B132B"
                  fillOpacity={0.14}
                  strokeWidth={2}
                />
                <Area
                  type="monotone"
                  dataKey="predicted_ram_pct"
                  name="Forecast RAM %"
                  stroke="#10B981"
                  fill="#10B981"
                  fillOpacity={0.16}
                  strokeWidth={2}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs">
          <h2 className="text-sm font-bold text-[#0B132B] mb-1">
            Actual vs Predicted Usage (Holdout Test Window)
          </h2>
          <p className="text-xs text-slate-500 mb-4">
            Comparing Scikit-learn predictions against unseen test telemetry
          </p>
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={actualVsPredData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="ts" tick={{ fontSize: 10 }} minTickGap={20} />
                <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} unit="%" />
                <Tooltip />
                <Legend />
                <Line type="monotone" dataKey="actual_cpu_pct" name="Actual CPU %" stroke="#0B132B" dot={false} strokeWidth={2} />
                <Line type="monotone" dataKey="predicted_cpu_pct" name="Predicted CPU %" stroke="#10B981" dot={false} strokeWidth={2} strokeDasharray="4 4" />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Recurring High & Low Demand Periods */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs">
          <div className="flex items-center gap-2 mb-3">
            <TrendingUp className="w-4 h-4 text-amber-600" />
            <h3 className="text-sm font-bold text-[#0B132B]">Recurring High-Demand Periods</h3>
          </div>
          <div className="flex flex-wrap gap-2">
            {current.recurring_patterns.high_demand_periods.map((hr) => (
              <span
                key={hr}
                className="px-2.5 py-1 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 text-xs font-semibold"
              >
                {hr}
              </span>
            ))}
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs">
          <div className="flex items-center gap-2 mb-3">
            <TrendingDown className="w-4 h-4 text-emerald-600" />
            <h3 className="text-sm font-bold text-[#0B132B]">Recurring Low-Demand Periods</h3>
          </div>
          <div className="flex flex-wrap gap-2">
            {current.recurring_patterns.low_demand_periods.map((hr) => (
              <span
                key={hr}
                className="px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold"
              >
                {hr}
              </span>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

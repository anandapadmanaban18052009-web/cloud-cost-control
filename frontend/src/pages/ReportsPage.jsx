import React, { useEffect, useState } from 'react';
import { FileDown, FileText, CheckCircle2, Clock, XCircle } from 'lucide-react';
import { api } from '../api';
import { PageSkeleton, ErrorBanner } from '../components/FeedbackStates';

export default function ReportsPage() {
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadSummary = async (force = false) => {
    setLoading(true);
    setError('');
    try {
      const res = await api.getReportSummary(force);
      setSummary(res);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadSummary(false);
  }, []);

  if (loading && !summary) {
    return <PageSkeleton cards={4} charts={0} />;
  }

  if (error && !summary) {
    return <ErrorBanner title="Failed to load report summary" message={error} onRetry={() => loadSummary(true)} />;
  }

  const recs = summary.recommendations || [];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#0B132B]">Cloud Optimization Reports</h1>
          <p className="text-sm text-slate-500">
            Export an executive PDF report with server utilization, ML accuracy, cost comparisons, and approval status.
          </p>
        </div>

        <a
          href="/api/reports/pdf"
          download="smart-cloud-cost-guardian-report.pdf"
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold shadow-xs transition"
        >
          <FileDown className="w-4 h-4" />
          Download PDF Report
        </a>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs">
          <div className="text-xs text-slate-500">Monitored Servers</div>
          <div className="text-2xl font-bold text-[#0B132B] mt-1">{summary.total_servers}</div>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs">
          <div className="text-xs text-slate-500">Current Monthly Spend</div>
          <div className="text-2xl font-bold text-[#0B132B] mt-1">${summary.current_monthly_cost}</div>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs">
          <div className="text-xs text-slate-500">Post-Optimization Cost</div>
          <div className="text-2xl font-bold text-emerald-600 mt-1">${summary.post_optimization_cost}</div>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs">
          <div className="text-xs text-slate-500">Est. Yearly Savings</div>
          <div className="text-2xl font-bold text-emerald-700 mt-1">${summary.estimated_yearly_savings}</div>
        </div>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-xs">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center gap-2">
          <FileText className="w-4 h-4 text-[#0B132B]" />
          <h2 className="text-sm font-bold text-[#0B132B]">Included Recommendations & Approval Status</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 text-slate-600 uppercase text-[11px]">
              <tr>
                <th className="px-4 py-3">Server</th>
                <th className="px-4 py-3">Type</th>
                <th className="px-4 py-3">Current → Suggested</th>
                <th className="px-4 py-3">Monthly Impact</th>
                <th className="px-4 py-3">Approval Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {recs.map((r) => (
                <tr key={r.id}>
                  <td className="px-4 py-3 font-semibold text-[#0B132B]">{r.server_name}</td>
                  <td className="px-4 py-3">{r.rec_type}</td>
                  <td className="px-4 py-3 text-slate-600">
                    {r.current_config} → <span className="font-semibold text-emerald-700">{r.suggested_config}</span>
                  </td>
                  <td className="px-4 py-3 font-semibold">
                    {r.estimated_monthly_savings >= 0
                      ? `Save $${r.estimated_monthly_savings.toFixed(2)}/mo`
                      : `+$${Math.abs(r.estimated_monthly_savings).toFixed(2)}/mo`}
                  </td>
                  <td className="px-4 py-3">
                    <span className="inline-flex items-center gap-1 uppercase font-bold text-[11px]">
                      {r.status === 'approved' && <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />}
                      {r.status === 'pending' && <Clock className="w-3.5 h-3.5 text-amber-600" />}
                      {r.status === 'rejected' && <XCircle className="w-3.5 h-3.5 text-red-600" />}
                      {r.status}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

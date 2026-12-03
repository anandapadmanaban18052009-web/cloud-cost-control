import React, { useEffect, useState } from 'react';
import { CheckCircle2, XCircle, Clock, ShieldAlert, ArrowRight, Sparkles } from 'lucide-react';
import { api } from '../api';
import { PageSkeleton, ErrorBanner, EmptyState } from '../components/FeedbackStates';

const STATUS_BADGE = {
  pending: 'bg-amber-50 text-amber-800 border-amber-200',
  approved: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  rejected: 'bg-red-50 text-red-800 border-red-200',
};

export default function OptimizationEngine({ onRecommendationsUpdated }) {
  const [data, setData] = useState(null);
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState(null);

  const load = async (force = false) => {
    setLoading(true);
    setError('');
    try {
      const res = await api.getRecommendations(statusFilter, force);
      setData(res);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load(false);
  }, [statusFilter]);

  const handleReview = async (recId, action) => {
    setBusyId(recId);
    try {
      await api.reviewRecommendation(recId, action);
      await load(true);
      onRecommendationsUpdated?.();
    } finally {
      setBusyId(null);
    }
  };

  if (loading && !data) {
    return <PageSkeleton cards={4} charts={0} />;
  }

  if (error && !data) {
    return (
      <ErrorBanner
        title="Failed to load optimization recommendations"
        message={error}
        onRetry={() => load(true)}
      />
    );
  }

  const summary = data?.summary || {};
  const recs = data?.recommendations || [];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#0B132B]">Intelligent Optimization & Approval Queue</h1>
          <p className="text-sm text-slate-500">
            Explainable rightsizing, scaling, and idle detection. Approvals update workflow status only (no live AWS mutations).
          </p>
        </div>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="px-3.5 py-2 text-xs font-semibold bg-white border border-slate-200 rounded-xl shadow-xs focus:outline-none"
        >
          <option value="ALL">All Statuses</option>
          <option value="pending">Pending Review</option>
          <option value="approved">Approved</option>
          <option value="rejected">Rejected</option>
        </select>
      </div>

      {/* Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs">
          <div className="text-xs text-slate-500">Total Potential Savings</div>
          <div className="text-2xl font-bold text-emerald-600 mt-1">
            ${(summary.total_monthly_savings || 0).toLocaleString()}/mo
          </div>
          <div className="text-[11px] text-slate-500 mt-1">Simulated estimate</div>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs">
          <div className="text-xs text-slate-500">Approved Monthly Savings</div>
          <div className="text-2xl font-bold text-[#0B132B] mt-1">
            ${(summary.approved_monthly_savings || 0).toLocaleString()}/mo
          </div>
          <div className="text-[11px] text-slate-500 mt-1">{summary.approved_count || 0} approved</div>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs">
          <div className="text-xs text-slate-500">Pending Review</div>
          <div className="text-2xl font-bold text-amber-600 mt-1">{summary.pending_count || 0}</div>
          <div className="text-[11px] text-slate-500 mt-1">Awaiting administrator decision</div>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs">
          <div className="text-xs text-slate-500">Rejected</div>
          <div className="text-2xl font-bold text-slate-700 mt-1">{summary.rejected_count || 0}</div>
          <div className="text-[11px] text-slate-500 mt-1">Retained current config</div>
        </div>
      </div>

      {/* Recommendations List */}
      <div className="space-y-4">
        {recs.map((rec) => {
          const isSaving = rec.estimated_monthly_savings >= 0;
          return (
            <div key={rec.id} className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs">
              <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4">
                <div className="space-y-2 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[#0B132B] text-white">
                      {rec.rec_type}
                    </span>
                    <h3 className="text-base font-bold text-[#0B132B]">{rec.server_name}</h3>
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold border uppercase ${
                        STATUS_BADGE[rec.status] || STATUS_BADGE.pending
                      }`}
                    >
                      {rec.status}
                    </span>
                    <span className="text-xs text-slate-500">
                      Confidence: {Math.round(rec.confidence_score * 100)}%
                    </span>
                  </div>

                  {/* Config comparison */}
                  <div className="flex flex-wrap items-center gap-2 text-xs bg-slate-50 p-3 rounded-lg border border-slate-200">
                    <span className="font-semibold text-slate-700">Current:</span>
                    <span className="px-2 py-0.5 bg-white border border-slate-200 rounded">{rec.current_config}</span>
                    <ArrowRight className="w-4 h-4 text-emerald-600" />
                    <span className="font-semibold text-slate-700">Suggested:</span>
                    <span className="px-2 py-0.5 bg-emerald-50 border border-emerald-200 text-emerald-800 font-semibold rounded">
                      {rec.suggested_config}
                    </span>
                  </div>

                  {/* Metrics Grid */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs pt-1">
                    <div className="p-2.5 rounded-lg bg-slate-50">
                      <div className="text-slate-500">Observed Avg</div>
                      <div className="font-bold text-slate-800">
                        CPU {rec.observed_avg_cpu}% · RAM {rec.observed_avg_ram}%
                      </div>
                    </div>
                    <div className="p-2.5 rounded-lg bg-slate-50">
                      <div className="text-slate-500">Historical Peak (P98)</div>
                      <div className="font-bold text-slate-800">
                        CPU {rec.peak_cpu}% · RAM {rec.peak_ram}%
                      </div>
                    </div>
                    <div className="p-2.5 rounded-lg bg-slate-50">
                      <div className="text-slate-500">ML Predicted Avg</div>
                      <div className="font-bold text-slate-800">
                        CPU {rec.predicted_cpu}% · RAM {rec.predicted_ram}%
                      </div>
                    </div>
                    <div className="p-2.5 rounded-lg bg-slate-50">
                      <div className="text-slate-500">Monthly Cost Impact</div>
                      <div className={`font-bold ${isSaving ? 'text-emerald-700' : 'text-amber-700'}`}>
                        {isSaving
                          ? `Save $${rec.estimated_monthly_savings.toFixed(2)}/mo ($${rec.estimated_yearly_savings.toFixed(0)}/yr)`
                          : `+$${Math.abs(rec.estimated_monthly_savings).toFixed(2)}/mo (Capacity)`}
                      </div>
                    </div>
                  </div>

                  <p className="text-xs text-slate-700 leading-relaxed">
                    <strong className="text-[#0B132B]">Reason: </strong>
                    {rec.reason}
                  </p>
                  <div className="flex items-start gap-1.5 text-xs text-amber-800 bg-amber-50/70 border border-amber-200/80 rounded-lg p-2.5">
                    <ShieldAlert className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                    <div>
                      <strong>Risk & Performance Considerations: </strong>
                      {rec.risk_considerations}
                    </div>
                  </div>
                </div>

                {/* Approval Actions */}
                <div className="flex lg:flex-col gap-2 shrink-0 lg:w-44">
                  <button
                    disabled={busyId === rec.id || rec.status === 'approved'}
                    onClick={() => handleReview(rec.id, 'approved')}
                    className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-45 text-white text-xs font-semibold transition cursor-pointer"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    Approve
                  </button>
                  <button
                    disabled={busyId === rec.id || rec.status === 'rejected'}
                    onClick={() => handleReview(rec.id, 'rejected')}
                    className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-white hover:bg-red-50 border border-red-300 text-red-700 disabled:opacity-45 text-xs font-semibold transition cursor-pointer"
                  >
                    <XCircle className="w-4 h-4" />
                    Reject
                  </button>
                  {rec.status !== 'pending' && (
                    <button
                      disabled={busyId === rec.id}
                      onClick={() => handleReview(rec.id, 'pending')}
                      className="flex-1 flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-medium transition cursor-pointer"
                    >
                      <Clock className="w-3.5 h-3.5" />
                      Reset to Pending
                    </button>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

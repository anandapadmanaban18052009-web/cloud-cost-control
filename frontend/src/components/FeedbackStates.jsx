import React from 'react';
import { RefreshCw, AlertCircle, Inbox } from 'lucide-react';

export function PageSkeleton({ cards = 4, charts = 2 }) {
  return (
    <div className="space-y-6 animate-pulse" aria-label="Loading content">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="space-y-2">
          <div className="h-7 w-64 bg-slate-200 rounded-lg" />
          <div className="h-4 w-96 max-w-full bg-slate-200/70 rounded-lg" />
        </div>
        <div className="h-9 w-44 bg-slate-200 rounded-xl" />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {Array.from({ length: cards }).map((_, i) => (
          <div key={i} className="bg-white rounded-xl border border-slate-200 p-4 h-24 flex flex-col justify-between">
            <div className="h-3.5 w-28 bg-slate-200 rounded" />
            <div className="h-7 w-24 bg-slate-200 rounded" />
          </div>
        ))}
      </div>

      {charts > 0 && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {Array.from({ length: charts }).map((_, i) => (
            <div key={i} className="bg-white rounded-xl border border-slate-200 p-5 h-80 flex flex-col justify-between">
              <div className="space-y-1.5">
                <div className="h-4 w-48 bg-slate-200 rounded" />
                <div className="h-3 w-64 bg-slate-200/70 rounded" />
              </div>
              <div className="h-56 bg-slate-100 rounded-lg" />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function ErrorBanner({ title = 'Unable to load data', message, onRetry }) {
  return (
    <div className="p-5 rounded-xl bg-red-50 border border-red-200 text-sm text-red-800 space-y-3">
      <div className="flex items-start gap-2.5">
        <AlertCircle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
        <div className="space-y-1">
          <div className="font-semibold">{title}</div>
          <p className="text-xs text-red-700">{message}</p>
        </div>
      </div>
      {onRetry && (
        <button
          onClick={onRetry}
          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-red-700 hover:bg-red-800 focus:outline-none focus:ring-2 focus:ring-red-500 text-white text-xs font-semibold transition cursor-pointer"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          Retry
        </button>
      )}
    </div>
  );
}

export function EmptyState({ title = 'No data available', description }) {
  return (
    <div className="bg-white rounded-xl border border-slate-200 p-10 text-center space-y-2">
      <div className="w-10 h-10 rounded-full bg-slate-100 text-slate-400 flex items-center justify-center mx-auto">
        <Inbox className="w-5 h-5" />
      </div>
      <h3 className="text-sm font-bold text-[#0B132B]">{title}</h3>
      {description && <p className="text-xs text-slate-500 max-w-md mx-auto">{description}</p>}
    </div>
  );
}

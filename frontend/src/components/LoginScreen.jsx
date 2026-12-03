import React, { useState } from 'react';
import { ShieldCheck, Lock, Mail, Sparkles } from 'lucide-react';

export default function LoginScreen({ onLogin }) {
  const [email, setEmail] = useState('admin@cloudguardian.local');
  const [password, setPassword] = useState('guardian-demo');
  const [error, setError] = useState('');

  const handleSubmit = (e) => {
    e.preventDefault();
    if (email.trim() === 'admin@cloudguardian.local' && password === 'guardian-demo') {
      onLogin({ email: email.trim(), role: 'Cloud FinOps Administrator' });
    } else {
      setError('Invalid demo credentials. Use admin@cloudguardian.local / guardian-demo.');
    }
  };

  return (
    <div className="min-h-screen bg-[#0B132B] flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-white rounded-2xl shadow-2xl overflow-hidden border border-slate-200">
        <div className="bg-[#0F1B3D] px-6 py-6 text-white border-b border-slate-700/60">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-500/20 border border-emerald-400/40 flex items-center justify-center">
              <ShieldCheck className="w-6 h-6 text-emerald-400" />
            </div>
            <div>
              <h1 className="text-lg font-bold tracking-tight">Smart Cloud Cost Guardian</h1>
              <p className="text-xs text-slate-300">AI-Powered FinOps & Resource Optimization</p>
            </div>
          </div>
          <div className="mt-4 inline-flex items-center gap-2 px-2.5 py-1 rounded-full bg-amber-500/20 border border-amber-400/30 text-amber-200 text-xs font-medium">
            SIMULATION MODE – Using Sample Cloud Data
          </div>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {error && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
              {error}
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-slate-600 uppercase tracking-wider mb-1.5">
              Demo Admin Email
            </label>
            <div className="relative">
              <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 uppercase tracking-wider mb-1.5">
              Demo Password
            </label>
            <div className="relative">
              <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>
          </div>

          <button
            type="submit"
            className="w-full py-2.5 px-4 bg-[#0B132B] hover:bg-[#162447] text-white text-sm font-semibold rounded-lg transition cursor-pointer"
          >
            Sign In to Dashboard
          </button>

          <button
            type="button"
            onClick={() =>
              onLogin({ email: 'admin@cloudguardian.local', role: 'Cloud FinOps Administrator' })
            }
            className="w-full py-2.5 px-4 bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold rounded-lg transition flex items-center justify-center gap-2 cursor-pointer"
          >
            <Sparkles className="w-4 h-4" />
            Enter Demo Mode Instantly
          </button>

          <p className="text-[11px] text-center text-slate-500 pt-1">
            Sample credentials pre-filled. No AWS account or cloud billing required.
          </p>
        </form>
      </div>
    </div>
  );
}

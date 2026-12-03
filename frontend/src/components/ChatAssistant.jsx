import React, { useState } from 'react';
import { MessageSquare, X, Send, Bot, Sparkles } from 'lucide-react';
import { api } from '../api';

const QUICK_QUESTIONS = [
  'Why is my cloud cost increasing?',
  'Which server is underutilized?',
  'Why is the system recommending a smaller server?',
  'How much could I potentially save?',
  'What happens if user demand increases?',
  'Which resources need attention?',
];

export default function ChatAssistant({ open, onClose }) {
  const [messages, setMessages] = useState([
    {
      role: 'assistant',
      text:
        'Hello! I am the **Smart Cloud Cost Assistant**. I answer questions directly from your live telemetry, Scikit-learn predictions, optimization recommendations, and alerts.',
      sources: ['Live Telemetry', 'ML Predictor', 'Optimization Engine'],
    },
  ]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);

  const sendQuestion = async (q) => {
    const trimmed = q.trim();
    if (!trimmed || loading) return;
    setMessages((prev) => [...prev, { role: 'user', text: trimmed }]);
    setInput('');
    setLoading(true);
    try {
      const res = await api.askAssistant(trimmed);
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          text: res.answer,
          sources: res.sources || [],
          followups: res.suggested_followups || [],
        },
      ]);
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        { role: 'assistant', text: `Error querying assistant: ${err.message}`, sources: [] },
      ]);
    } finally {
      setLoading(false);
    }
  };

  if (!open) return null;

  return (
    <div className="fixed bottom-4 right-4 z-50 w-[390px] max-w-[calc(100vw-2rem)] h-[560px] max-h-[calc(100vh-5rem)] bg-white rounded-2xl shadow-2xl border border-slate-200 flex flex-col overflow-hidden">
      <div className="bg-[#0B132B] text-white px-4 py-3 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-emerald-500/20 border border-emerald-400/40 flex items-center justify-center">
            <Bot className="w-4 h-4 text-emerald-400" />
          </div>
          <div>
            <h3 className="text-sm font-semibold">AI Cloud Cost Assistant</h3>
            <p className="text-[11px] text-emerald-300">Grounded in live platform data</p>
          </div>
        </div>
        <button
          onClick={onClose}
          className="p-1 rounded-lg hover:bg-white/10 text-slate-300 hover:text-white cursor-pointer"
          aria-label="Close assistant"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-3 space-y-3 bg-slate-50">
        {messages.map((m, idx) => (
          <div
            key={idx}
            className={`flex flex-col ${m.role === 'user' ? 'items-end' : 'items-start'}`}
          >
            <div
              className={`max-w-[90%] rounded-xl px-3.5 py-2.5 text-xs leading-relaxed whitespace-pre-line ${
                m.role === 'user'
                  ? 'bg-[#0B132B] text-white'
                  : 'bg-white border border-slate-200 text-slate-800 shadow-xs'
              }`}
            >
              {m.text.split('**').map((part, i) =>
                i % 2 === 1 ? <strong key={i}>{part}</strong> : <span key={i}>{part}</span>
              )}
              {m.sources && m.sources.length > 0 && (
                <div className="mt-2 pt-1.5 border-t border-slate-100 flex flex-wrap gap-1">
                  {m.sources.map((s) => (
                    <span
                      key={s}
                      className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 text-[10px] font-medium"
                    >
                      {s}
                    </span>
                  ))}
                </div>
              )}
            </div>
            {m.followups && m.followups.length > 0 && (
              <div className="mt-1.5 flex flex-wrap gap-1">
                {m.followups.map((f) => (
                  <button
                    key={f}
                    onClick={() => sendQuestion(f)}
                    className="text-[11px] px-2 py-1 rounded-full bg-white border border-slate-200 hover:border-emerald-400 text-slate-600 hover:text-emerald-700 transition cursor-pointer"
                  >
                    {f}
                  </button>
                ))}
              </div>
            )}
          </div>
        ))}
        {loading && (
          <div className="text-xs text-slate-500 flex items-center gap-1.5 px-2">
            <Sparkles className="w-3.5 h-3.5 text-emerald-600 animate-pulse" />
            Analyzing telemetry & recommendations...
          </div>
        )}
      </div>

      <div className="px-3 py-2 bg-white border-t border-slate-100">
        <div className="flex gap-1.5 overflow-x-auto pb-2">
          {QUICK_QUESTIONS.map((q) => (
            <button
              key={q}
              onClick={() => sendQuestion(q)}
              className="shrink-0 text-[11px] px-2.5 py-1 rounded-full bg-slate-100 hover:bg-emerald-50 text-slate-700 hover:text-emerald-700 border border-slate-200 transition cursor-pointer"
            >
              {q}
            </button>
          ))}
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            sendQuestion(input);
          }}
          className="flex items-center gap-2"
        >
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask about costs, servers, savings..."
            className="flex-1 px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500"
          />
          <button
            type="submit"
            disabled={loading || !input.trim()}
            className="p-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white cursor-pointer"
          >
            <Send className="w-4 h-4" />
          </button>
        </form>
      </div>
    </div>
  );
}

const RAW_BASE = import.meta.env.VITE_API_BASE_URL || '/api';
const API_BASE = RAW_BASE.replace(/\/+$/, '');

// In-memory GET response cache & in-flight request deduplication
const responseCache = new Map();
const inflightRequests = new Map();
const CACHE_TTL_MS = 60_000;

export function invalidateApiCache(prefix = '') {
  if (!prefix) {
    responseCache.clear();
    return;
  }
  for (const key of responseCache.keys()) {
    if (key.startsWith(prefix)) {
      responseCache.delete(key);
    }
  }
}

async function request(path, options = {}) {
  const { force = false, ...fetchOptions } = options;
  const method = (fetchOptions.method || 'GET').toUpperCase();
  const url = `${API_BASE}${path}`;

  if (method === 'GET' && !force) {
    const cached = responseCache.get(path);
    if (cached && Date.now() - cached.ts < CACHE_TTL_MS) {
      return cached.data;
    }
    if (inflightRequests.has(path)) {
      return inflightRequests.get(path);
    }
  }

  const exec = (async () => {
    let res;
    try {
      res = await fetch(url, {
        headers: { 'Content-Type': 'application/json', ...(fetchOptions.headers || {}) },
        ...fetchOptions,
      });
    } catch (networkErr) {
      throw new Error(`Network error reaching ${url}: ${networkErr.message}`);
    }

    if (!res.ok) {
      let msg = `${res.status} ${res.statusText || 'Request failed'}`.trim();
      try {
        const data = await res.json();
        if (data?.detail) msg = `${data.detail} (HTTP ${res.status} at ${path})`;
      } catch {
        // ignore non-json error body
      }
      throw new Error(msg);
    }

    const data = await res.json();
    if (method === 'GET') {
      responseCache.set(path, { data, ts: Date.now() });
    }
    return data;
  })();

  if (method === 'GET') {
    inflightRequests.set(path, exec);
    try {
      return await exec;
    } finally {
      inflightRequests.delete(path);
    }
  }

  return exec;
}

export const api = {
  getDashboard: ({ days = 14, serverId = 'ALL', category = 'ALL', force = false } = {}) =>
    request(
      `/dashboard?days=${days}&server_id=${encodeURIComponent(serverId)}&workload_category=${encodeURIComponent(category)}`,
      { force }
    ),
  getServers: ({ days = 7, category = 'ALL', force = false } = {}) =>
    request(`/servers?days=${days}&workload_category=${encodeURIComponent(category)}`, { force }),
  getPredictions: (serverId = 'ALL', force = false) =>
    request(`/predictions?server_id=${encodeURIComponent(serverId)}`, { force }),
  retrainPredictions: async () => {
    const res = await request('/predictions/retrain', { method: 'POST' });
    invalidateApiCache('/predictions');
    return res;
  },
  getRecommendations: (status = 'ALL', force = false) =>
    request(`/recommendations?status=${encodeURIComponent(status)}`, { force }),
  reviewRecommendation: async (recId, action) => {
    const res = await request(`/recommendations/${encodeURIComponent(recId)}/review`, {
      method: 'POST',
      body: JSON.stringify({ action, reviewer: 'admin@cloudguardian.local' }),
    });
    invalidateApiCache('/recommendations');
    invalidateApiCache('/dashboard');
    invalidateApiCache('/reports');
    return res;
  },
  recomputeRecommendations: async () => {
    const res = await request('/recommendations/recompute', { method: 'POST' });
    invalidateApiCache();
    return res;
  },
  getCosts: (force = false) => request('/costs', { force }),
  runWhatIf: (payload) =>
    request('/simulator/what-if', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getAlerts: (severity = 'ALL', force = false) =>
    request(`/alerts?severity=${encodeURIComponent(severity)}`, { force }),
  acknowledgeAlert: async (alertId) => {
    const res = await request(`/alerts/${encodeURIComponent(alertId)}/acknowledge`, {
      method: 'POST',
    });
    invalidateApiCache('/alerts');
    return res;
  },
  askAssistant: (question) =>
    request('/assistant/chat', {
      method: 'POST',
      body: JSON.stringify({ question }),
    }),
  getReportSummary: (force = false) => request('/reports/summary', { force }),
  getPricing: (force = false) => request('/pricing', { force }),
  updatePricingRate: async (instanceType, hourlyRate) => {
    const res = await request(`/pricing/${encodeURIComponent(instanceType)}`, {
      method: 'PUT',
      body: JSON.stringify({ hourly_rate: hourlyRate }),
    });
    invalidateApiCache();
    return res;
  },
  resetSimulation: async () => {
    const res = await request('/simulation/reset', { method: 'POST' });
    invalidateApiCache();
    return res;
  },
};

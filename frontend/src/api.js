const RAW_BASE = import.meta.env.VITE_API_BASE_URL || '/api';
const API_BASE = RAW_BASE.replace(/\/+$/, '');

async function request(path, options = {}) {
  const url = `${API_BASE}${path}`;
  let res;
  try {
    res = await fetch(url, {
      headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
      ...options,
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
  return res.json();
}

export const api = {
  getDashboard: ({ days = 14, serverId = 'ALL', category = 'ALL' } = {}) =>
    request(
      `/dashboard?days=${days}&server_id=${encodeURIComponent(serverId)}&workload_category=${encodeURIComponent(category)}`
    ),
  getServers: ({ days = 7, category = 'ALL' } = {}) =>
    request(`/servers?days=${days}&workload_category=${encodeURIComponent(category)}`),
  getPredictions: (serverId = 'ALL') =>
    request(`/predictions?server_id=${encodeURIComponent(serverId)}`),
  getRecommendations: (status = 'ALL') =>
    request(`/recommendations?status=${encodeURIComponent(status)}`),
  reviewRecommendation: (recId, action) =>
    request(`/recommendations/${encodeURIComponent(recId)}/review`, {
      method: 'POST',
      body: JSON.stringify({ action, reviewer: 'admin@cloudguardian.local' }),
    }),
  recomputeRecommendations: () =>
    request('/recommendations/recompute', { method: 'POST' }),
  getCosts: () => request('/costs'),
  runWhatIf: (payload) =>
    request('/simulator/what-if', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getAlerts: (severity = 'ALL') =>
    request(`/alerts?severity=${encodeURIComponent(severity)}`),
  acknowledgeAlert: (alertId) =>
    request(`/alerts/${encodeURIComponent(alertId)}/acknowledge`, {
      method: 'POST',
    }),
  askAssistant: (question) =>
    request('/assistant/chat', {
      method: 'POST',
      body: JSON.stringify({ question }),
    }),
  getReportSummary: () => request('/reports/summary'),
  getPricing: () => request('/pricing'),
  updatePricingRate: (instanceType, hourlyRate) =>
    request(`/pricing/${encodeURIComponent(instanceType)}`, {
      method: 'PUT',
      body: JSON.stringify({ hourly_rate: hourlyRate }),
    }),
  resetSimulation: () => request('/simulation/reset', { method: 'POST' }),
};

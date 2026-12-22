const TOKEN_KEY = "krikbuzz_token";
const USER_KEY = "krikbuzz_user";

export function loadSession() {
  try {
    const token = sessionStorage.getItem(TOKEN_KEY);
    const rawUser = sessionStorage.getItem(USER_KEY);
    if (!token || !rawUser) return null;
    return { token, user: JSON.parse(rawUser) };
  } catch {
    return null;
  }
}

export function saveSession(session) {
  try {
    sessionStorage.setItem(TOKEN_KEY, session.token);
    sessionStorage.setItem(USER_KEY, JSON.stringify(session.user));
  } catch {
    // Ignore storage errors (e.g. strict private mode).
  }
}

export function clearSession() {
  try {
    sessionStorage.removeItem(TOKEN_KEY);
    sessionStorage.removeItem(USER_KEY);
  } catch {
    // Ignore storage errors.
  }
}

async function request(path, { method = "GET", body, token } = {}) {
  const headers = {};
  if (body !== undefined) headers["content-type"] = "application/json";
  if (token) headers.authorization = `Bearer ${token}`;

  const res = await fetch(path, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || `Request failed (${res.status})`);
    err.status = res.status;
    throw err;
  }
  return data;
}

export const api = {
  getMatches: () => request("/api/matches"),
  getBallsSince: (matchId, since = 0) => request(`/api/matches/${matchId}/balls?since=${since}`),
  getChat: (matchId) => request(`/api/matches/${matchId}/chat?limit=50`),
  getLeaderboard: (matchId) => request(`/api/matches/${matchId}/leaderboard`),
  getMyPredictions: (matchId, token) =>
    request(`/api/matches/${matchId}/predictions/me`, { token }),
  getPredictionSummary: (matchId, innings, over) =>
    request(`/api/matches/${matchId}/predictions/summary?innings=${innings}&over=${over}`),
  signup: (payload) => request("/api/auth/signup", { method: "POST", body: payload }),
  login: (payload) => request("/api/auth/login", { method: "POST", body: payload }),
  predict: (matchId, payload, token) =>
    request(`/api/matches/${matchId}/predictions`, { method: "POST", body: payload, token }),
  sendChat: (matchId, text, token) =>
    request(`/api/matches/${matchId}/chat`, { method: "POST", body: { text }, token }),
  ask: (matchId, question) =>
    request(`/api/matches/${matchId}/ask`, { method: "POST", body: { question } }),
  simulate: (matchId, token, step = true) =>
    request(`/api/matches/${matchId}/simulate`, { method: "POST", body: { step }, token }),
};

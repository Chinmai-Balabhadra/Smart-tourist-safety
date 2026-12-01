const API_BASE_URL = (
  import.meta.env?.VITE_API_BASE_URL || "http://127.0.0.1:8000/api/v1"
).replace(/\/+$/, "");

let unauthorizedHandler = null;

export function setUnauthorizedHandler(handler) {
  unauthorizedHandler = typeof handler === "function" ? handler : null;
}

function getCookie(name) {
  const prefix = `${name}=`;
  const parts = document.cookie ? document.cookie.split(";") : [];
  for (const rawPart of parts) {
    const part = rawPart.trim();
    if (part.startsWith(prefix)) {
      return decodeURIComponent(part.slice(prefix.length));
    }
  }
  return "";
}

async function ensureCsrfToken() {
  let token = getCookie("sts_csrf_token");
  if (token) return token;

  const res = await requestJson("/auth/csrf", { method: "GET" });
  if (res.ok && res.data?.csrf_token) {
    return res.data.csrf_token;
  }
  return getCookie("sts_csrf_token");
}

async function requestJson(path, options = {}) {
  const controller = new AbortController();
  const timeoutMs =
    Number.isFinite(options.timeoutMs) && options.timeoutMs > 0 ? options.timeoutMs : 8000;
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
  const method = (options.method || "GET").toUpperCase();

  const headers = {
    Accept: "application/json",
    ...(options.body ? { "Content-Type": "application/json" } : {}),
    ...(options.headers || {}),
  };

  if (["POST", "PATCH", "PUT", "DELETE"].includes(method) && path !== "/auth/csrf") {
    const csrfToken = getCookie("sts_csrf_token");
    if (csrfToken) {
      headers["X-CSRF-Token"] = csrfToken;
    }
  }

  try {
    const response = await fetch(`${API_BASE_URL}${path}`, {
      method,
      headers,
      credentials: "include",
      body: options.body ? JSON.stringify(options.body) : undefined,
      signal: controller.signal,
    });

    let data = null;
    try {
      data = await response.json();
    } catch {
      data = null;
    }

    if (
      response.status === 401 &&
      path !== "/auth/login" &&
      path !== "/auth/register" &&
      unauthorizedHandler
    ) {
      unauthorizedHandler();
    }

    return { ok: response.ok, status: response.status, data };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      data: null,
      error: err?.name === "AbortError" ? "Request timed out" : "Network error",
    };
  } finally {
    clearTimeout(timeoutId);
  }
}

export function extractErrorMessage(res, fallback = "An unexpected error occurred.") {
  if (res?.error) return res.error;
  const detail = res?.data?.detail;
  if (typeof detail === "string") return detail;
  if (Array.isArray(detail) && detail.length > 0) {
    return detail.map((item) => item?.msg || "Validation error").join(" ");
  }
  return fallback;
}

export async function fetchBackendHealth() {
  return requestJson("/health");
}

export async function fetchDatabaseHealth() {
  return requestJson("/health/db");
}

export async function registerTourist(payload) {
  return requestJson("/auth/register", { method: "POST", body: payload });
}

export async function loginUser(payload) {
  return requestJson("/auth/login", { method: "POST", body: payload });
}

export async function fetchCurrentUser() {
  return requestJson("/auth/me");
}

export async function logoutUser() {
  await ensureCsrfToken();
  return requestJson("/auth/logout", { method: "POST" });
}

export async function fetchOwnProfile() {
  return requestJson("/users/me");
}

export async function updateOwnProfile(payload) {
  await ensureCsrfToken();
  return requestJson("/users/me", { method: "PATCH", body: payload });
}

export async function fetchAdminUsers(page = 1, pageSize = 10) {
  return requestJson(`/admin/users?page=${page}&page_size=${pageSize}`);
}

export async function startLocationSession(payload) {
  await ensureCsrfToken();
  return requestJson("/location/sessions", { method: "POST", body: payload });
}

export async function fetchCurrentLocationSession() {
  return requestJson("/location/sessions/current");
}

export async function submitSessionPosition(sessionId, payload) {
  await ensureCsrfToken();
  return requestJson(`/location/sessions/${encodeURIComponent(sessionId)}/position`, {
    method: "POST",
    body: payload,
  });
}

export async function stopLocationSession(sessionId) {
  await ensureCsrfToken();
  return requestJson(`/location/sessions/${encodeURIComponent(sessionId)}/stop`, {
    method: "POST",
  });
}

export async function reverseGeocodeCoordinates(payload) {
  await ensureCsrfToken();
  return requestJson("/location/reverse-geocode", {
    method: "POST",
    body: payload,
  });
}

export async function searchDestinations(query, limit = 6) {
  const params = new URLSearchParams();
  params.set("q", String(query || "").trim());
  params.set("limit", String(limit));
  return requestJson(`/location/search-destinations?${params.toString()}`);
}

export async function fetchActiveGeofences({
  lat = null,
  lon = null,
  radiusM = 50000,
  minLat = null,
  minLon = null,
  maxLat = null,
  maxLon = null,
  isDemo = null,
  zoneCategory = "",
  includeExpired = false,
  limit = 80,
} = {}) {
  const params = new URLSearchParams();
  if (typeof lat === "number" && typeof lon === "number") {
    params.set("lat", String(lat));
    params.set("lon", String(lon));
    params.set("radius_m", String(radiusM));
  }
  if (
    typeof minLat === "number" &&
    typeof minLon === "number" &&
    typeof maxLat === "number" &&
    typeof maxLon === "number"
  ) {
    params.set("min_lat", String(minLat));
    params.set("min_lon", String(minLon));
    params.set("max_lat", String(maxLat));
    params.set("max_lon", String(maxLon));
  }
  if (isDemo === true) params.set("is_demo", "true");
  if (isDemo === false) params.set("is_demo", "false");
  if (zoneCategory) params.set("zone_category", zoneCategory);
  if (includeExpired) params.set("include_expired", "true");
  if (limit) params.set("limit", String(limit));
  const qs = params.toString();
  return requestJson(`/geofences${qs ? `?${qs}` : ""}`);
}

export async function fetchHazardSyncStatus() {
  return requestJson("/geofences/sync-status");
}

export async function triggerAdminSachetSync() {
  await ensureCsrfToken();
  return requestJson("/admin/geofences/sync-sachet", { method: "POST" });
}

export async function fetchMyGeofenceEvents(page = 1, pageSize = 15) {
  return requestJson(`/geofences/events?page=${page}&page_size=${pageSize}`);
}

export async function fetchAdminGeofences({
  activeOnly = null,
  geofenceType = "",
  isDemo = null,
  includeExpired = true,
} = {}) {
  const params = new URLSearchParams();
  if (activeOnly === true) params.set("active_only", "true");
  if (activeOnly === false) params.set("active_only", "false");
  if (geofenceType === "circle" || geofenceType === "polygon") {
    params.set("geofence_type", geofenceType);
  }
  if (isDemo === true) params.set("is_demo", "true");
  if (isDemo === false) params.set("is_demo", "false");
  if (!includeExpired) params.set("include_expired", "false");
  const qs = params.toString();
  return requestJson(`/admin/geofences${qs ? `?${qs}` : ""}`);
}

export async function createAdminGeofence(payload) {
  await ensureCsrfToken();
  return requestJson("/admin/geofences", { method: "POST", body: payload });
}

export async function updateAdminGeofence(geofenceId, payload) {
  await ensureCsrfToken();
  return requestJson(`/admin/geofences/${encodeURIComponent(geofenceId)}`, {
    method: "PATCH",
    body: payload,
  });
}

export async function submitSosIncident(payload) {
  await ensureCsrfToken();
  return requestJson("/incidents/sos", { method: "POST", body: payload });
}

export async function createStandardIncident(payload) {
  await ensureCsrfToken();
  return requestJson("/incidents", { method: "POST", body: payload });
}

export async function fetchMyIncidents({
  page = 1,
  pageSize = 10,
  status = "",
  category = "",
} = {}) {
  const params = new URLSearchParams();
  params.set("page", String(page));
  params.set("page_size", String(pageSize));
  if (status) params.set("status", status);
  if (category) params.set("category", category);
  return requestJson(`/incidents?${params.toString()}`);
}

export async function fetchMyIncidentDetail(incidentId) {
  return requestJson(`/incidents/${encodeURIComponent(incidentId)}`);
}

export async function fetchMyIncidentHistory(incidentId) {
  return requestJson(`/incidents/${encodeURIComponent(incidentId)}/history`);
}

export async function fetchAdminIncidentsSummary() {
  return requestJson("/admin/incidents/summary");
}

export async function fetchAdminIncidents({
  page = 1,
  pageSize = 10,
  category = "",
  status = "",
  priority = "",
  search = "",
} = {}) {
  const params = new URLSearchParams();
  params.set("page", String(page));
  params.set("page_size", String(pageSize));
  if (category) params.set("category", category);
  if (status) params.set("status", status);
  if (priority) params.set("priority", priority);
  if (search && search.trim()) params.set("search", search.trim());
  return requestJson(`/admin/incidents?${params.toString()}`);
}

export async function fetchAdminIncidentDetail(incidentId) {
  return requestJson(`/admin/incidents/${encodeURIComponent(incidentId)}`);
}

export async function updateAdminIncidentStatus(incidentId, payload) {
  await ensureCsrfToken();
  return requestJson(`/admin/incidents/${encodeURIComponent(incidentId)}/status`, {
    method: "PATCH",
    body: payload,
  });
}

export async function updateAdminIncidentPriority(incidentId, payload) {
  await ensureCsrfToken();
  return requestJson(`/admin/incidents/${encodeURIComponent(incidentId)}/priority`, {
    method: "PATCH",
    body: payload,
  });
}

export async function fetchCurrentWeather({ latitude, longitude, refresh = false } = {}) {
  const params = new URLSearchParams({
    latitude: String(latitude),
    longitude: String(longitude),
  });
  if (refresh) {
    params.set("refresh", "true");
  }
  return requestJson(`/weather/current?${params.toString()}`);
}

export async function fetchNearbyFacilities({
  latitude,
  longitude,
  radius_m = 5000,
  category = "all",
  limit = 10,
  refresh = false,
  allow_demo_fallback = false,
} = {}) {
  const params = new URLSearchParams({
    latitude: String(latitude),
    longitude: String(longitude),
    radius_m: String(radius_m),
    category,
    limit: String(limit),
  });
  if (refresh) {
    params.set("refresh", "true");
  }
  if (allow_demo_fallback) {
    params.set("allow_demo_fallback", "true");
  }
  return requestJson(`/facilities/nearby?${params.toString()}`, { timeoutMs: 30000 });
}

export async function assessRisk(payload) {
  await ensureCsrfToken();
  return requestJson("/risk/assess", {
    method: "POST",
    body: payload,
    timeoutMs: 20000,
  });
}

export async function fetchRiskHistory({ page = 1, pageSize = 10 } = {}) {
  const params = new URLSearchParams({
    page: String(page),
    page_size: String(pageSize),
  });
  return requestJson(`/risk/history?${params.toString()}`);
}

export async function fetchLatestRisk() {
  return requestJson("/risk/latest");
}

export async function fetchAdminRiskSummary() {
  return requestJson("/admin/risk/summary");
}

export async function fetchAssistantStatus() {
  return requestJson("/assistant/status");
}

export async function fetchAssistantKnowledgeBase() {
  return requestJson("/assistant/knowledge-base");
}

export async function sendAssistantChat({ question, history = [] }) {
  await ensureCsrfToken();
  return requestJson("/assistant/chat", {
    method: "POST",
    body: { question, history },
    timeoutMs: 30000,
  });
}

export async function fetchAdminKnowledgeSummary() {
  return requestJson("/admin/knowledge-base/summary");
}

export async function fetchAgentsStatus() {
  return requestJson("/agents/status");
}

export async function fetchAgentTools() {
  return requestJson("/agents/tools");
}

export async function sendAgentChat({ question, history = [], location_context = null }) {
  await ensureCsrfToken();
  return requestJson("/agents/chat", {
    method: "POST",
    body: { question, history, location_context },
    timeoutMs: 45000,
  });
}

export async function fetchAdminAgentSummary() {
  return requestJson("/admin/agents/summary");
}

export async function fetchAdminAgentLogs({ page = 1, pageSize = 10 } = {}) {
  const params = new URLSearchParams({
    page: String(page),
    page_size: String(pageSize),
  });
  return requestJson(`/admin/agents/logs?${params.toString()}`);
}

export async function fetchNotifications({ page = 1, pageSize = 20, unreadOnly = false } = {}) {
  const params = new URLSearchParams({
    page: String(page),
    page_size: String(pageSize),
    unread_only: String(Boolean(unreadOnly)),
  });
  return requestJson(`/notifications?${params.toString()}`);
}

export async function fetchUnreadNotificationCount() {
  return requestJson("/notifications/unread-count");
}

export async function markNotificationRead(notificationId) {
  await ensureCsrfToken();
  return requestJson(`/notifications/${encodeURIComponent(notificationId)}/read`, {
    method: "PATCH",
  });
}

export async function markAllNotificationsRead() {
  await ensureCsrfToken();
  return requestJson("/notifications/read-all", { method: "POST" });
}

export async function fetchTouristDashboardSummary() {
  return requestJson("/dashboard/tourist");
}

export async function fetchAdminDashboardSummary() {
  return requestJson("/admin/dashboard/summary");
}

export function getNotificationsWebSocketUrl() {
  const base = API_BASE_URL.replace(/\/api\/v1\/?$/, "");
  const wsBase = base.replace(/^https:/i, "wss:").replace(/^http:/i, "ws:");
  return `${wsBase}/api/v1/ws/notifications`;
}

export { API_BASE_URL };

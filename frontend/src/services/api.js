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
  const timeoutId = setTimeout(() => controller.abort(), 8000);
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

export { API_BASE_URL };

const API_BASE_URL = (
  import.meta.env.VITE_API_BASE_URL || "http://127.0.0.1:8000/api/v1"
).replace(/\/+$/, "");

async function requestJson(path) {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 5000);

  try {
    const response = await fetch(`${API_BASE_URL}${path}`, {
      method: "GET",
      headers: { Accept: "application/json" },
      signal: controller.signal,
    });

    let data = null;
    try {
      data = await response.json();
    } catch {
      data = null;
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

export async function fetchBackendHealth() {
  return requestJson("/health");
}

export async function fetchDatabaseHealth() {
  return requestJson("/health/db");
}

export { API_BASE_URL };

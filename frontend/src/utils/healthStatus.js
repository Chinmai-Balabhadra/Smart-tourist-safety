function readNonEmptyString(value) {
  return typeof value === "string" && value.trim().length > 0 ? value.trim() : null;
}

function formatHealthTimestamp(value) {
  const raw = readNonEmptyString(value);
  if (!raw) return null;
  const parsed = Date.parse(raw);
  if (Number.isNaN(parsed)) return null;
  return new Date(parsed).toLocaleString();
}

export function mapBackendHealthResponse(res, apiBaseUrl = "") {
  const data = res?.data && typeof res.data === "object" ? res.data : null;
  const appName = readNonEmptyString(data?.app_name);
  const version = readNonEmptyString(data?.version);
  const environment = readNonEmptyString(data?.environment);
  const checkedAt = formatHealthTimestamp(data?.timestamp);
  const isHealthy = Boolean(res?.ok && data?.status === "ok" && appName);

  if (isHealthy) {
    const versionSuffix = version ? ` (v${version})` : "";
    const metaParts = [];
    if (environment) metaParts.push(`Environment: ${environment}`);
    if (checkedAt) metaParts.push(`Checked at ${checkedAt}`);
    if (metaParts.length === 0) metaParts.push("Backend health response validated.");

    return {
      badgeTone: "connected",
      statusLabel: "Backend connected",
      detail: `${appName}${versionSuffix} responded normally (status: ${data.status}).`,
      meta: metaParts.join(" | "),
    };
  }

  return {
    badgeTone: "unavailable",
    statusLabel: "Backend unavailable",
    detail:
      readNonEmptyString(res?.error) ||
      readNonEmptyString(data?.detail) ||
      "Unable to reach or validate FastAPI health endpoint.",
    meta: res?.status
      ? `HTTP ${res.status}`
      : apiBaseUrl
        ? `Configured API URL: ${apiBaseUrl}`
        : "Ensure FastAPI is running on port 8000.",
  };
}

export function mapDatabaseHealthResponse(res) {
  const data = res?.data && typeof res.data === "object" ? res.data : null;
  const databaseStatus = readNonEmptyString(data?.database);
  const postgisAvailable = data?.postgis_available === true;
  const postgisVersion = readNonEmptyString(data?.postgis_version);
  const postgisFullVersion = readNonEmptyString(data?.postgis_full_version);
  const detailNote = readNonEmptyString(data?.detail);
  const checkedAt = formatHealthTimestamp(data?.timestamp);
  const isDbConnected = Boolean(
    res?.ok && data?.status === "ok" && databaseStatus === "connected",
  );

  if (isDbConnected && postgisAvailable) {
    const metaParts = [];
    if (postgisFullVersion) metaParts.push(`PostGIS full: ${postgisFullVersion}`);
    if (detailNote) metaParts.push(detailNote);
    if (checkedAt) metaParts.push(`Checked at ${checkedAt}`);
    if (metaParts.length === 0) {
      metaParts.push("Lightweight SELECT 1 + PostGIS spatial check passed.");
    }

    return {
      badgeTone: "connected",
      statusLabel: "Database connected",
      detail: postgisVersion
        ? `PostgreSQL ${databaseStatus}. PostGIS ${postgisVersion} active.`
        : `PostgreSQL ${databaseStatus}. PostGIS active.`,
      meta: metaParts.join(" | "),
    };
  }

  if (isDbConnected && !postgisAvailable) {
    return {
      badgeTone: "warning",
      statusLabel: "PostGIS unavailable",
      detail: `PostgreSQL ${databaseStatus} (PostGIS extension not enabled).`,
      meta:
        detailNote ||
        (checkedAt
          ? `Checked at ${checkedAt}`
          : "Enable the PostGIS extension in PostgreSQL."),
    };
  }

  return {
    badgeTone: "unavailable",
    statusLabel: "Database unavailable",
    detail:
      detailNote ||
      readNonEmptyString(res?.error) ||
      "Database or PostGIS health check failed.",
    meta: res?.status
      ? `HTTP ${res.status}`
      : "Ensure PostgreSQL 17 and FastAPI backend are running.",
  };
}

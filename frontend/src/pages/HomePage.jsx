import { useCallback, useEffect, useState } from "react";
import StatusCard from "../components/StatusCard";
import { API_BASE_URL, fetchBackendHealth, fetchDatabaseHealth } from "../services/api";

export default function HomePage() {
  const [loading, setLoading] = useState(true);
  const [backendState, setBackendState] = useState({
    tone: "loading",
    label: "Checking...",
    detail: "Contacting FastAPI health endpoint.",
    meta: "",
  });
  const [databaseState, setDatabaseState] = useState({
    tone: "loading",
    label: "Checking...",
    detail: "Contacting database readiness endpoint.",
    meta: "",
  });
  const [lastChecked, setLastChecked] = useState(null);

  const runChecks = useCallback(async () => {
    setLoading(true);
    setBackendState({
      tone: "loading",
      label: "Checking...",
      detail: "Requesting /api/v1/health...",
      meta: "",
    });
    setDatabaseState({
      tone: "loading",
      label: "Checking...",
      detail: "Requesting /api/v1/health/db...",
      meta: "",
    });

    const [backendRes, dbRes] = await Promise.all([
      fetchBackendHealth(),
      fetchDatabaseHealth(),
    ]);

    if (backendRes.ok && backendRes.data?.status === "ok") {
      setBackendState({
        tone: "connected",
        label: "Backend connected",
        detail: `${backendRes.data.app_name} (v${backendRes.data.version})`,
        meta: `Environment: ${backendRes.data.environment}`,
      });
    } else {
      setBackendState({
        tone: "unavailable",
        label: "Backend unavailable",
        detail:
          backendRes.error ||
          backendRes.data?.detail ||
          "Unable to reach FastAPI server.",
        meta: `Configured API URL: ${API_BASE_URL}`,
      });
    }

    if (dbRes.ok && dbRes.data?.database === "connected") {
      const postgisText = dbRes.data.postgis_available
        ? `PostGIS ${dbRes.data.postgis_version} enabled`
        : "PostgreSQL connected (PostGIS extension not enabled)";
      setDatabaseState({
        tone: dbRes.data.postgis_available ? "connected" : "warning",
        label: "Database connected",
        detail: postgisText,
        meta: dbRes.data.detail || "Lightweight SELECT 1 + PostGIS check passed.",
      });
    } else {
      setDatabaseState({
        tone: "unavailable",
        label: "Database unavailable",
        detail:
          dbRes.data?.detail ||
          dbRes.error ||
          "Database readiness check failed or backend unreachable.",
        meta: dbRes.status ? `HTTP ${dbRes.status}` : "No response from backend",
      });
    }

    setLastChecked(new Date().toLocaleTimeString());
    setLoading(false);
  }, []);

  useEffect(() => {
    runChecks();
  }, [runChecks]);

  return (
    <main className="mx-auto max-w-4xl px-4 py-10 sm:px-6 lg:px-8">
      <header className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <span className="inline-flex items-center rounded-md bg-teal-50 px-2.5 py-1 text-xs font-semibold text-teal-800 ring-1 ring-inset ring-teal-600/20">
            CSE473 Academic Proof of Concept • Module 2 Setup
          </span>
          <span className="text-xs text-slate-500">
            {lastChecked ? `Last checked: ${lastChecked}` : "Checking connectivity..."}
          </span>
        </div>

        <h1 className="mt-4 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
          Smart Tourist Safety Monitoring &amp; Incident Response System
        </h1>
        <p className="mt-2 text-sm text-slate-600">
          AI and Geo-Fencing Academic Prototype. This foundation view verifies live
          connectivity between the React frontend, FastAPI backend, and PostgreSQL/PostGIS
          database prior to feature modules.
        </p>

        <div className="mt-4 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
          <strong>Academic Prototype Notice:</strong> Intended strictly for college
          demonstration. Does not contact real emergency dispatch services (in India,
          dial <strong>112</strong> for real emergencies).
        </div>

        <div className="mt-5">
          <button
            type="button"
            onClick={runChecks}
            disabled={loading}
            className="inline-flex items-center justify-center rounded-lg bg-teal-700 px-4 py-2 text-sm font-medium text-white shadow-sm transition hover:bg-teal-800 focus:outline-none focus:ring-2 focus:ring-teal-500 focus:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {loading ? "Refreshing Checks..." : "Refresh Connectivity Checks"}
          </button>
        </div>
      </header>

      <div className="mt-6 grid gap-4 sm:grid-cols-3">
        <StatusCard
          title="Frontend Status"
          statusLabel="Frontend ready"
          badgeTone="connected"
          detail="React + Vite + Tailwind CSS running."
          meta={`API Base: ${API_BASE_URL}`}
        />
        <StatusCard
          title="Backend Status"
          statusLabel={backendState.label}
          badgeTone={backendState.tone}
          detail={backendState.detail}
          meta={backendState.meta}
        />
        <StatusCard
          title="Database Status"
          statusLabel={databaseState.label}
          badgeTone={databaseState.tone}
          detail={databaseState.detail}
          meta={databaseState.meta}
        />
      </div>
    </main>
  );
}

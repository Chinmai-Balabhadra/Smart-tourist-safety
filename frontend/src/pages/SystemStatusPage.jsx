import { useCallback, useEffect, useState } from "react";

import StatusCard from "../components/StatusCard";
import { fetchBackendHealth, fetchDatabaseHealth } from "../services/api";

export default function SystemStatusPage() {
  const [backendStatus, setBackendStatus] = useState({
    badgeTone: "loading",
    statusLabel: "Checking",
    detail: "Checking FastAPI backend availability...",
    meta: "",
  });

  const [databaseStatus, setDatabaseStatus] = useState({
    badgeTone: "loading",
    statusLabel: "Checking",
    detail: "Checking PostgreSQL and PostGIS connectivity...",
    meta: "",
  });

  const [checking, setChecking] = useState(false);
  const [lastChecked, setLastChecked] = useState("");

  const runHealthChecks = useCallback(async () => {
    setChecking(true);
    setBackendStatus({
      badgeTone: "loading",
      statusLabel: "Checking",
      detail: "Checking FastAPI backend availability...",
      meta: "",
    });
    setDatabaseStatus({
      badgeTone: "loading",
      statusLabel: "Checking",
      detail: "Checking PostgreSQL and PostGIS connectivity...",
      meta: "",
    });

    try {
      const data = await fetchBackendHealth();
      setBackendStatus({
        badgeTone: "connected",
        statusLabel: "Backend connected",
        detail: `Service "${data.service}" responded normally (status: ${data.status}).`,
        meta: `Environment: ${data.environment} | Checked at ${data.timestamp}`,
      });
    } catch (error) {
      setBackendStatus({
        badgeTone: "unavailable",
        statusLabel: "Backend unavailable",
        detail: error.message || "Unable to reach FastAPI health endpoint.",
        meta: "Ensure FastAPI is running on port 8000.",
      });
    }

    try {
      const dbData = await fetchDatabaseHealth();
      setDatabaseStatus({
        badgeTone: "connected",
        statusLabel: "Database connected",
        detail: `PostgreSQL connected (${dbData.database}). PostGIS ${dbData.postgis_version} active.`,
        meta: `PostGIS full: ${dbData.postgis_full_version}`,
      });
    } catch (error) {
      setDatabaseStatus({
        badgeTone: "unavailable",
        statusLabel: "Database unavailable",
        detail: error.message || "Database or PostGIS health check failed.",
        meta: "Ensure PostgreSQL 17 and FastAPI backend are running.",
      });
    }

    setLastChecked(new Date().toLocaleTimeString());
    setChecking(false);
  }, []);

  useEffect(() => {
    runHealthChecks();
  }, [runHealthChecks]);

  return (
    <main className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
      <div className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-teal-700">
            Module 2 &amp; 3 Infrastructure Diagnostics
          </p>
          <h1 className="mt-1 text-2xl font-bold text-slate-900">
            System Connectivity &amp; Health Status
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Live status verification for the React frontend, FastAPI backend, PostgreSQL database,
            and PostGIS spatial extension.
          </p>
        </div>

        <button
          type="button"
          onClick={runHealthChecks}
          disabled={checking}
          className="inline-flex items-center justify-center rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {checking ? "Refreshing..." : "Refresh Status"}
        </button>
      </div>

      <div className="grid gap-5 md:grid-cols-3">
        <StatusCard
          title="React Frontend"
          statusLabel="Frontend ready"
          badgeTone="connected"
          detail="Vite + React + Tailwind CSS application loaded and responsive."
          meta={lastChecked ? `Last checked: ${lastChecked}` : "Initial check running"}
        />

        <StatusCard
          title="FastAPI Backend"
          statusLabel={backendStatus.statusLabel}
          badgeTone={backendStatus.badgeTone}
          detail={backendStatus.detail}
          meta={backendStatus.meta}
        />

        <StatusCard
          title="PostgreSQL + PostGIS"
          statusLabel={databaseStatus.statusLabel}
          badgeTone={databaseStatus.badgeTone}
          detail={databaseStatus.detail}
          meta={databaseStatus.meta}
        />
      </div>
    </main>
  );
}

import { useCallback, useEffect, useState } from "react";
import { RefreshIcon } from "../components/Icons";
import StatusCard from "../components/StatusCard";
import { API_BASE_URL, fetchBackendHealth, fetchDatabaseHealth } from "../services/api";
import {
  mapBackendHealthResponse,
  mapDatabaseHealthResponse,
} from "../utils/healthStatus";

export default function SystemStatusPage() {
  const [backendStatus, setBackendStatus] = useState({
    badgeTone: "loading",
    statusLabel: "Checking...",
    detail: "Checking FastAPI backend availability...",
    meta: "",
  });

  const [databaseStatus, setDatabaseStatus] = useState({
    badgeTone: "loading",
    statusLabel: "Checking...",
    detail: "Checking PostgreSQL and PostGIS connectivity...",
    meta: "",
  });

  const [checking, setChecking] = useState(false);
  const [lastChecked, setLastChecked] = useState("");

  const runHealthChecks = useCallback(async () => {
    setChecking(true);
    setBackendStatus({
      badgeTone: "loading",
      statusLabel: "Checking...",
      detail: "Checking FastAPI backend availability...",
      meta: "",
    });
    setDatabaseStatus({
      badgeTone: "loading",
      statusLabel: "Checking...",
      detail: "Checking PostgreSQL and PostGIS connectivity...",
      meta: "",
    });

    const [backendRes, dbRes] = await Promise.all([
      fetchBackendHealth(),
      fetchDatabaseHealth(),
    ]);

    setBackendStatus(mapBackendHealthResponse(backendRes, API_BASE_URL));
    setDatabaseStatus(mapDatabaseHealthResponse(dbRes));
    setLastChecked(new Date().toLocaleTimeString());
    setChecking(false);
  }, []);

  useEffect(() => {
    runHealthChecks();
  }, [runHealthChecks]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-lg font-bold text-[#172B2A]">
            System Connectivity &amp; Diagnostics
          </h2>
          <p className="mt-1 text-xs text-[#64748B]">
            Live health verification for the frontend, FastAPI backend, and PostgreSQL + PostGIS
            database.
          </p>
        </div>

        <button
          type="button"
          onClick={runHealthChecks}
          disabled={checking}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#124C46] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#0E3B36] disabled:opacity-60"
        >
          <RefreshIcon className="h-3.5 w-3.5" />
          {checking ? "Refreshing..." : "Refresh Status"}
        </button>
      </div>

      <div className="grid gap-5 md:grid-cols-3">
        <StatusCard
          title="React Frontend"
          statusLabel="Frontend ready"
          badgeTone="connected"
          detail="Vite + React + Tailwind CSS application loaded and responsive."
          meta={
            lastChecked
              ? `API Base: ${API_BASE_URL} | Last checked: ${lastChecked}`
              : `API Base: ${API_BASE_URL} | Initial check running`
          }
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
    </div>
  );
}

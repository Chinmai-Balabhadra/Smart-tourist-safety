import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import SosModal from "../components/SosModal";
import { useAuth } from "../context/AuthContext";
import { fetchCurrentLocationSession, fetchMyIncidents } from "../services/api";

const UPCOMING_TOURIST_MODULES = [
  {
    name: "Multi-Step Agentic Safety Copilot",
    module: "Module 8 — Upcoming",
    detail:
      "LangGraph / ReAct orchestration combining live weather, geofencing, and RAG tools.",
  },
];

export default function TouristDashboardPage() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [recentIncidents, setRecentIncidents] = useState([]);
  const [activeSession, setActiveSession] = useState(null);

  useEffect(() => {
    let active = true;
    Promise.all([
      fetchMyIncidents({ page: 1, pageSize: 3 }),
      fetchCurrentLocationSession(),
    ]).then(([incRes, sessRes]) => {
      if (!active) return;
      if (incRes.ok && incRes.data?.items) {
        setRecentIncidents(incRes.data.items);
      }
      if (sessRes.ok && sessRes.data?.session) {
        setActiveSession(sessRes.data.session);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  const sessionPos =
    activeSession &&
    typeof activeSession.latest_latitude === "number" &&
    typeof activeSession.latest_longitude === "number"
      ? {
          latitude: activeSession.latest_latitude,
          longitude: activeSession.latest_longitude,
          accuracy_m: activeSession.latest_accuracy_m,
        }
      : null;

  const handleLogout = async () => {
    await logout();
    navigate("/login", { replace: true });
  };

  return (
    <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
      <header className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <span className="inline-flex items-center rounded-full bg-teal-50 px-3 py-1 text-xs font-semibold text-teal-800 ring-1 ring-inset ring-teal-600/20">
              Role: Tourist
            </span>
            <h1 className="mt-3 text-2xl font-bold text-slate-900">
              Welcome, {user?.full_name}
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              Authenticated tourist portal ({user?.email}). Safety monitoring features
              are added progressively across Modules 4–9.
            </p>
          </div>

          <div className="flex flex-wrap gap-2.5">
            <SosModal
              sessionPosition={sessionPos}
              sessionMode={activeSession?.mode === "simulation" ? "simulation" : "live"}
              positionTimestampIso={activeSession?.latest_position_at}
              onIncidentCreated={(created) =>
                setRecentIncidents((prev) => [created, ...prev.filter((i) => i.id !== created.id)].slice(0, 3))
              }
            />
            <Link
              to="/tourist/map"
              className="rounded-lg bg-teal-700 px-4 py-2 text-sm font-semibold text-white transition hover:bg-teal-800"
            >
              Open Map &amp; Geofencing
            </Link>
            <Link
              to="/tourist/incidents"
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
            >
              My Incidents
            </Link>
            <Link
              to="/tourist/safety"
              className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white transition hover:bg-slate-800"
            >
              Safety &amp; Weather
            </Link>
            <Link
              to="/tourist/assistant"
              className="rounded-lg bg-indigo-700 px-4 py-2 text-sm font-semibold text-white transition hover:bg-indigo-800"
            >
              AI Safety Assistant
            </Link>
            <Link
              to="/profile"
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
            >
              View Profile
            </Link>
            <button
              type="button"
              onClick={handleLogout}
              className="rounded-lg bg-rose-700 px-4 py-2 text-sm font-medium text-white transition hover:bg-rose-800"
            >
              Logout
            </button>
          </div>
        </div>
      </header>

      {recentIncidents.length > 0 && (
        <section className="mt-6 rounded-2xl border border-sky-200 bg-sky-50/70 p-4 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-slate-900">
              Recent Incident Status Notifications
            </h2>
            <Link to="/tourist/incidents" className="text-xs font-semibold text-teal-800 hover:underline">
              View All Incidents &rarr;
            </Link>
          </div>
          <ul className="mt-2 space-y-1.5 text-xs text-slate-800">
            {recentIncidents.map((inc) => (
              <li key={inc.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-white px-3 py-2 border border-slate-200">
                <div>
                  <span className="font-mono font-bold">{inc.incident_ref}</span> &bull; {inc.title}{" "}
                  &mdash; Status: <strong>{inc.status}</strong>
                  {inc.latest_admin_note ? ` (${inc.latest_admin_note})` : ""}
                </div>
                <Link to={`/tourist/incidents/${inc.id}`} className="font-semibold text-teal-700 hover:underline">
                  Details
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="mt-6">
        <h2 className="text-lg font-semibold text-slate-900">
          Active Safety Modules (Modules 4–6)
        </h2>
        <div className="mt-3 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <article className="rounded-xl border border-teal-200 bg-white p-5 shadow-sm">
            <span className="inline-flex rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800 ring-1 ring-inset ring-emerald-600/20">
              Module 4 &mdash; Active
            </span>
            <h3 className="mt-2.5 text-base font-semibold text-slate-900">
              Live GPS &amp; Demonstration Map
            </h3>
            <p className="mt-1.5 text-sm text-slate-600">
              Consent-based browser GPS monitoring, OpenStreetMap + Leaflet visualization,
              optional Nominatim place lookup, and Simulation Mode across Indian destinations.
            </p>
            <Link
              to="/tourist/map"
              className="mt-3 inline-flex text-xs font-semibold text-teal-700 hover:underline"
            >
              Launch Interactive Map &rarr;
            </Link>
          </article>

          <article className="rounded-xl border border-teal-200 bg-white p-5 shadow-sm">
            <span className="inline-flex rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800 ring-1 ring-inset ring-emerald-600/20">
              Module 4 &mdash; Active
            </span>
            <h3 className="mt-2.5 text-base font-semibold text-slate-900">
              PostGIS Circular &amp; Polygon Geofence Alerts
            </h3>
            <p className="mt-1.5 text-sm text-slate-600">
              Real-time entry and exit detection backed by PostgreSQL/PostGIS spatial queries,
              boundary hysteresis, and personal transition event history.
            </p>
            <Link
              to="/tourist/map"
              className="mt-3 inline-flex text-xs font-semibold text-teal-700 hover:underline"
            >
              Inspect Active Zones &amp; Events &rarr;
            </Link>
          </article>

          <article className="rounded-xl border border-rose-200 bg-white p-5 shadow-sm">
            <span className="inline-flex rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800 ring-1 ring-inset ring-emerald-600/20">
              Module 5 &mdash; Active
            </span>
            <h3 className="mt-2.5 text-base font-semibold text-slate-900">
              SOS &amp; Incident Reporting
            </h3>
            <p className="mt-1.5 text-sm text-slate-600">
              Idempotent internal SOS &amp; incident reporting (optional GPS/demo/manual location)
              with administrator response timelines. Real emergencies: dial 112.
            </p>
            <Link
              to="/tourist/incidents"
              className="mt-3 inline-flex text-xs font-semibold text-teal-700 hover:underline"
            >
              Open Incidents &amp; SOS Portal &rarr;
            </Link>
          </article>

          <article className="rounded-xl border border-sky-200 bg-white p-5 shadow-sm">
            <span className="inline-flex rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800 ring-1 ring-inset ring-emerald-600/20">
              Module 6 &mdash; Active
            </span>
            <h3 className="mt-2.5 text-base font-semibold text-slate-900">
              Weather, Nearby Help &amp; Risk Assessment
            </h3>
            <p className="mt-1.5 text-sm text-slate-600">
              Live OpenWeatherMap telemetry, OpenStreetMap Overpass hospitals/police discovery,
              and transparent rule-based safety risk explanations.
            </p>
            <Link
              to="/tourist/safety"
              className="mt-3 inline-flex text-xs font-semibold text-teal-700 hover:underline"
            >
              Open Safety &amp; Weather &rarr;
            </Link>
          </article>
          <article className="rounded-xl border border-indigo-200 bg-white p-5 shadow-sm">
            <span className="inline-flex rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800 ring-1 ring-inset ring-emerald-600/20">
              Module 7 &mdash; Active
            </span>
            <h3 className="mt-2.5 text-base font-semibold text-slate-900">
              AI Safety Assistant (RAG)
            </h3>
            <p className="mt-1.5 text-sm text-slate-600">
              Ask Gemini-powered tourist safety questions grounded in official NDMA, IMD, and Indian Red Cross documents with source citations.
            </p>
            <Link
              to="/tourist/assistant"
              className="mt-3 inline-flex text-xs font-semibold text-teal-700 hover:underline"
            >
              Open AI Assistant &rarr;
            </Link>
          </article>
        </div>
      </section>

      <section className="mt-6">
        <h2 className="text-lg font-semibold text-slate-900">
          Upcoming Safety Modules
        </h2>
        <div className="mt-3 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {UPCOMING_TOURIST_MODULES.map((item) => (
            <article
              key={item.name}
              className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
            >
              <span className="inline-flex rounded-full bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800 ring-1 ring-inset ring-amber-600/20">
                {item.module}
              </span>
              <h3 className="mt-2.5 text-base font-semibold text-slate-900">
                {item.name}
              </h3>
              <p className="mt-1.5 text-sm text-slate-600">{item.detail}</p>
            </article>
          ))}
        </div>
      </section>
    </main>
  );
}

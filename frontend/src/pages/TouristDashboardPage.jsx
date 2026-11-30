import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";

const UPCOMING_TOURIST_MODULES = [
  {
    name: "SOS and Incident Reporting",
    module: "Module 5 — Not Yet Implemented",
    detail:
      "Internal prototype SOS submission (GPS optional) and status tracking.",
  },
  {
    name: "Weather and Risk Assessment",
    module: "Module 6 — Not Yet Implemented",
    detail:
      "OpenWeatherMap conditions, nearby hospitals/police, and explainable rule-based risk indicators.",
  },
  {
    name: "AI Safety Assistant",
    module: "Module 7 — Not Yet Implemented",
    detail:
      "Gemini + FAISS RAG safety Q&A backed by curated official guidelines.",
  },
];

export default function TouristDashboardPage() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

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
              will be added progressively in Modules 4–9.
            </p>
          </div>

          <div className="flex flex-wrap gap-2.5">
            <Link
              to="/tourist/map"
              className="rounded-lg bg-teal-700 px-4 py-2 text-sm font-semibold text-white transition hover:bg-teal-800"
            >
              Open Map &amp; Geofencing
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

      <section className="mt-6">
        <h2 className="text-lg font-semibold text-slate-900">
          Active Module 4 Features
        </h2>
        <div className="mt-3 grid gap-4 sm:grid-cols-2">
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

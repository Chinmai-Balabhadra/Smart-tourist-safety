import { Link } from "react-router-dom";
import { useAuth } from "../context/AuthContext";

const PLANNED_MODULES = [
  {
    title: "Live Location & Interactive Maps",
    module: "Module 4 — Upcoming",
    description:
      "Consent-based browser geolocation with Leaflet + OpenStreetMap and clearly labelled Demonstration Mode.",
  },
  {
    title: "Geofence Boundary Alerts",
    module: "Module 4 — Upcoming",
    description:
      "PostGIS circular and polygon demonstration geofences with in-app entry and exit alerts.",
  },
  {
    title: "Internal SOS & Incident Tracking",
    module: "Module 5 — Upcoming",
    description:
      "Deterministic internal SOS submission (GPS optional) with manual administrator status updates.",
  },
  {
    title: "Weather, Facilities & Risk Rules",
    module: "Module 6 — Upcoming",
    description:
      "OpenWeatherMap context, Overpass hospitals/police discovery, and explainable rule-based risk indicators.",
  },
  {
    title: "Gemini AI Assistant & FAISS RAG",
    module: "Module 7 — Upcoming",
    description:
      "Source-grounded safety guidance over official Indian disaster and tourism guidelines.",
  },
  {
    title: "ReAct & Multi-Agent Tools",
    module: "Module 8 — Upcoming",
    description:
      "Lightweight LangGraph coordination with strictly read-only tools for safety, knowledge, and support.",
  },
];

export default function LandingPage() {
  const { user } = useAuth();
  const dashboardPath =
    user?.role === "admin" ? "/admin/dashboard" : "/tourist/dashboard";

  return (
    <main className="mx-auto max-w-6xl px-4 py-10 sm:px-6 lg:px-8">
      <section className="rounded-2xl bg-gradient-to-br from-slate-900 via-slate-800 to-teal-900 p-8 text-white shadow-lg sm:p-10">
        <span className="inline-flex items-center rounded-full bg-teal-500/20 px-3 py-1 text-xs font-semibold text-teal-200 ring-1 ring-inset ring-teal-400/30">
          CSE473 Large Language Models and Agentic AI • Module 3
        </span>

        <h1 className="mt-4 text-3xl font-bold tracking-tight sm:text-4xl">
          Smart Tourist Safety Monitoring &amp; Incident Response System
        </h1>
        <p className="mt-3 max-w-3xl text-sm leading-relaxed text-slate-200 sm:text-base">
          An academic proof-of-concept web platform integrating consent-based location
          awareness, PostGIS geo-fencing, internal incident reporting, explainable
          rule-based risk indicators, and grounded Agentic AI assistance.
        </p>

        <div className="mt-6 flex flex-wrap gap-3">
          {!user ? (
            <>
              <Link
                to="/register"
                className="inline-flex items-center justify-center rounded-lg bg-teal-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-400"
              >
                Tourist Registration
              </Link>
              <Link
                to="/login"
                className="inline-flex items-center justify-center rounded-lg border border-slate-500 bg-white/10 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-white/20 focus:outline-none focus:ring-2 focus:ring-white/60"
              >
                Login
              </Link>
            </>
          ) : (
            <Link
              to={dashboardPath}
              className="inline-flex items-center justify-center rounded-lg bg-teal-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-teal-500"
            >
              Go to {user.role === "admin" ? "Admin Dashboard" : "Tourist Dashboard"}
            </Link>
          )}
          <Link
            to="/system-status"
            className="inline-flex items-center justify-center rounded-lg border border-slate-600 px-4 py-2.5 text-sm font-medium text-slate-200 transition hover:bg-slate-800"
          >
            System Connectivity Status
          </Link>
        </div>

        <div className="mt-6 rounded-lg border border-amber-400/30 bg-amber-950/50 px-4 py-3 text-xs text-amber-100">
          <strong>Academic Prototype Disclaimer:</strong> This application is a college
          academic prototype and does <strong>not</strong> connect to real police,
          ambulance, or emergency dispatch services. For real emergencies in India, dial{" "}
          <strong>112</strong>.
        </div>
      </section>

      <section className="mt-10">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-xl font-bold text-slate-900">
            Planned Platform Capabilities
          </h2>
          <span className="text-xs font-medium text-slate-500">
            Authentication active in Module 3 • Features below scheduled for Modules 4–8
          </span>
        </div>

        <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {PLANNED_MODULES.map((item) => (
            <article
              key={item.title}
              className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
            >
              <span className="inline-flex rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-700">
                {item.module}
              </span>
              <h3 className="mt-2.5 text-base font-semibold text-slate-900">
                {item.title}
              </h3>
              <p className="mt-1.5 text-sm text-slate-600">{item.description}</p>
            </article>
          ))}
        </div>
      </section>
    </main>
  );
}

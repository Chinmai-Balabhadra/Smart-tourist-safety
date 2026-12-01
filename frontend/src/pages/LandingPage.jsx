import { useState } from "react";
import { Link } from "react-router-dom";
import himalayanSunrise from "../assets/himalayan-sunrise.jpg";
import { useAuth } from "../context/AuthContext";
import "./LandingPage.css";

const PLATFORM_CAPABILITIES = [
  {
    title: "Live Location & Interactive Maps",
    tag: "PostGIS & Leaflet",
    description:
      "Consent-based browser GPS or Simulation Mode with Leaflet + OpenStreetMap visualization and coordinate minimization.",
  },
  {
    title: "Geofence Boundary Alerts",
    tag: "Real-Time Alerts",
    description:
      "PostGIS circular and polygon demonstration geofences with hysteresis, accuracy checks, and persisted WebSocket notifications.",
  },
  {
    title: "Internal SOS & Incident Tracking",
    tag: "Emergency Support",
    description:
      "Idempotent internal SOS and incident reporting with chronological audit history and administrator status updates.",
  },
  {
    title: "Weather, Facilities & Risk Rules",
    tag: "Safety Intelligence",
    description:
      "OpenWeatherMap context, Overpass nearby hospital and police discovery, and explainable rule-based risk indicators.",
  },
  {
    title: "Gemini AI Assistant & FAISS RAG",
    tag: "Grounded Guidance",
    description:
      "Source-grounded disaster preparedness and first-aid Q&A over 12 Indian safety documents with deterministic 112 policy.",
  },
  {
    title: "ReAct & Multi-Agent System",
    tag: "LangGraph Agents",
    description:
      "Supervisor-coordinated Safety, Knowledge, and Incident Support agents with 8 strictly read-only tools and bounded execution.",
  },
];

export default function LandingPage() {
  const { user } = useAuth();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const dashboardPath =
    user?.role === "admin" ? "/admin/dashboard" : "/tourist/dashboard";
  const enterTarget = user ? dashboardPath : "/login";
  const getStartedTarget = user ? dashboardPath : "/register";

  const scrollToSection = (sectionId) => {
    setMobileMenuOpen(false);
    const el = document.getElementById(sectionId);
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  };

  return (
    <div className="sts-landing bg-[#0B2336] text-white">
      {/* Full-Screen Cinematic Hero Viewport */}
      <section
        id="home"
        className="sts-landing-hero flex flex-col justify-between"
        style={{ backgroundImage: `url(${himalayanSunrise})` }}
      >
        <div className="sts-landing-scrim" aria-hidden="true" />

        {/* Transparent Top Navigation */}
        <header className="relative z-20 mx-auto flex w-full max-w-7xl items-center justify-between px-5 py-5 sm:px-8 lg:px-12">
          <Link
            to="/"
            className="text-lg font-semibold tracking-tight text-white focus:outline-none focus:ring-2 focus:ring-[#2DE2D0] rounded"
          >
            Smart Tourist <span className="text-[#2DE2D0]">Safety</span>
          </Link>

          {/* Desktop Navigation */}
          <nav aria-label="Landing navigation" className="hidden items-center gap-8 md:flex">
            <button
              type="button"
              onClick={() => scrollToSection("home")}
              className="border-b-2 border-[#2DE2D0] pb-1 text-sm font-medium text-white transition hover:text-[#2DE2D0]"
            >
              Home
            </button>
            <button
              type="button"
              onClick={() => scrollToSection("features")}
              className="pb-1 text-sm font-medium text-[#DCE5EA] transition hover:text-white"
            >
              Features
            </button>
            <button
              type="button"
              onClick={() => scrollToSection("about")}
              className="pb-1 text-sm font-medium text-[#DCE5EA] transition hover:text-white"
            >
              About
            </button>
            <Link
              to={getStartedTarget}
              className="rounded-full border border-white/75 px-5 py-2 text-sm font-medium text-white transition hover:border-[#2DE2D0] hover:bg-white/10 focus:outline-none focus:ring-2 focus:ring-[#2DE2D0]"
            >
              {user ? "Dashboard" : "Get Started"}
            </Link>
          </nav>

          {/* Mobile Menu Toggle */}
          <button
            type="button"
            onClick={() => setMobileMenuOpen((v) => !v)}
            aria-label="Toggle landing navigation menu"
            aria-expanded={mobileMenuOpen}
            className="inline-flex min-h-[40px] items-center justify-center rounded-lg border border-white/30 bg-[#0B2336]/50 px-3 py-1.5 text-xs font-medium text-white backdrop-blur-sm md:hidden"
          >
            {mobileMenuOpen ? "Close" : "Menu"}
          </button>
        </header>

        {/* Mobile Dropdown Navigation */}
        {mobileMenuOpen && (
          <nav
            aria-label="Mobile landing navigation"
            className="relative z-20 mx-5 rounded-xl border border-white/15 bg-[#0B2336]/90 p-4 backdrop-blur-md md:hidden"
          >
            <div className="flex flex-col gap-2">
              <button
                type="button"
                onClick={() => scrollToSection("home")}
                className="rounded-lg px-3 py-2 text-left text-sm font-medium text-[#2DE2D0] hover:bg-white/10"
              >
                Home
              </button>
              <button
                type="button"
                onClick={() => scrollToSection("features")}
                className="rounded-lg px-3 py-2 text-left text-sm font-medium text-[#DCE5EA] hover:bg-white/10"
              >
                Features
              </button>
              <button
                type="button"
                onClick={() => scrollToSection("about")}
                className="rounded-lg px-3 py-2 text-left text-sm font-medium text-[#DCE5EA] hover:bg-white/10"
              >
                About
              </button>
              <Link
                to={getStartedTarget}
                onClick={() => setMobileMenuOpen(false)}
                className="mt-1 inline-flex items-center justify-center rounded-full border border-white/75 px-4 py-2 text-sm font-medium text-white hover:bg-white/10"
              >
                {user ? "Dashboard" : "Get Started"}
              </Link>
            </div>
          </nav>
        )}

        {/* Center Hero Headline & Primary CTA */}
        <div className="relative z-10 mx-auto flex max-w-4xl flex-col items-center px-5 pt-4 pb-6 text-center sm:px-8">
          <div className="flex items-center gap-3 sm:gap-4">
            <span className="h-px w-6 bg-[#2DE2D0]/80 sm:w-10" aria-hidden="true" />
            <p className="text-[10px] font-medium uppercase tracking-[0.28em] text-[#DCE5EA] sm:text-xs">
              INTELLIGENT TRAVEL SAFETY
            </p>
            <span className="h-px w-6 bg-[#2DE2D0]/80 sm:w-10" aria-hidden="true" />
          </div>

          <h1 className="sts-landing-serif mt-5 text-4xl leading-[1.08] text-white sm:text-6xl lg:text-7xl">
            Explore freely.
            <br />
            Travel <span className="italic text-[#2DE2D0]">safely.</span>
          </h1>

          <div className="mt-7 sm:mt-8">
            <Link
              to={enterTarget}
              className="inline-flex min-h-[46px] items-center gap-2.5 rounded-full bg-white px-7 py-3 text-sm font-semibold text-[#102A3A] transition hover:bg-[#DCE5EA] focus:outline-none focus:ring-2 focus:ring-[#2DE2D0]"
            >
              <span>Enter Application</span>
              <span aria-hidden="true">&rarr;</span>
            </Link>
          </div>
        </div>

        {/* Bottom Feature Highlights + Scroll Indicator */}
        <div className="relative z-10 mx-auto w-full max-w-5xl px-5 pb-5 sm:px-8">
          <div className="grid grid-cols-1 gap-4 py-3 text-left sm:grid-cols-3 sm:gap-0 sm:py-4">
            {/* Feature 1: Real-Time Alerts */}
            <div className="flex items-center justify-center gap-3 sm:border-r sm:border-white/25 sm:px-6">
              <svg
                className="h-6 w-6 shrink-0 text-[#2DE2D0]"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.6"
                aria-hidden="true"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M12 3l7 3v5c0 4.5-3 8.4-7 9.9C8 19.4 5 15.5 5 11V6l7-3z"
                />
                <path strokeLinecap="round" strokeLinejoin="round" d="M9.5 12l1.7 1.7 3.3-3.4" />
              </svg>
              <div>
                <p className="text-sm font-semibold text-white">Real-Time Alerts</p>
                <p className="text-xs text-[#DCE5EA]">Stay informed instantly</p>
              </div>
            </div>

            {/* Feature 2: Location Awareness */}
            <div className="flex items-center justify-center gap-3 sm:border-r sm:border-white/25 sm:px-6">
              <svg
                className="h-6 w-6 shrink-0 text-[#2DE2D0]"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.6"
                aria-hidden="true"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M12 21s-6-5.2-6-10a6 6 0 1112 0c0 4.8-6 10-6 10z"
                />
                <circle cx="12" cy="11" r="2.2" />
              </svg>
              <div>
                <p className="text-sm font-semibold text-white">Location Awareness</p>
                <p className="text-xs text-[#DCE5EA]">Explore with confidence</p>
              </div>
            </div>

            {/* Feature 3: Emergency Support */}
            <div className="flex items-center justify-center gap-3 sm:px-6">
              <svg
                className="h-6 w-6 shrink-0 text-[#2DE2D0]"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.6"
                aria-hidden="true"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M13 2L4 14h7l-1 8 9-12h-7l1-8z"
                />
              </svg>
              <div>
                <p className="text-sm font-semibold text-white">Emergency Support</p>
                <p className="text-xs text-[#DCE5EA]">Report incidents quickly</p>
              </div>
            </div>
          </div>

          {/* Bottom Mouse Scroll Indicator */}
          <div className="mt-2 flex justify-center">
            <button
              type="button"
              onClick={() => scrollToSection("features")}
              aria-label="Scroll to platform capabilities"
              className="group flex flex-col items-center gap-1.5 text-white/85 transition hover:text-[#2DE2D0] focus:outline-none"
            >
              <span className="flex h-8 w-5 items-start justify-center rounded-full border border-white/70 p-1.5 group-hover:border-[#2DE2D0]">
                <span className="h-1.5 w-0.5 rounded-full bg-white group-hover:bg-[#2DE2D0]" />
              </span>
              <svg
                className="h-3.5 w-3.5"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                aria-hidden="true"
              >
                <path strokeLinecap="round" strokeLinejoin="round" d="M6 9l6 6 6-6" />
              </svg>
            </button>
          </div>
        </div>
      </section>

      {/* Below-the-Fold Platform Capabilities Section */}
      <section id="features" className="bg-slate-50 px-5 py-16 text-slate-900 sm:px-8 lg:px-12">
        <div className="mx-auto max-w-6xl">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.2em] text-teal-700">
                Platform Capabilities
              </p>
              <h2 className="mt-1.5 text-2xl font-bold text-[#0B2336] sm:text-3xl">
                Integrated Safety &amp; AI Architecture
              </h2>
            </div>
            <Link
              to="/system-status"
              className="text-sm font-semibold text-teal-700 hover:underline"
            >
              Check System Connectivity &rarr;
            </Link>
          </div>

          <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {PLATFORM_CAPABILITIES.map((item) => (
              <article
                key={item.title}
                className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
              >
                <span className="inline-flex rounded-full bg-teal-50 px-2.5 py-0.5 text-[11px] font-semibold text-teal-800">
                  {item.tag}
                </span>
                <h3 className="mt-3 text-base font-semibold text-[#0B2336]">{item.title}</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-slate-600">{item.description}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* About & Academic Safety Disclaimer Footer */}
      <footer id="about" className="border-t border-white/10 bg-[#0B2336] px-5 py-12 text-[#DCE5EA] sm:px-8 lg:px-12">
        <div className="mx-auto flex max-w-6xl flex-col gap-6 md:flex-row md:items-center md:justify-between">
          <div className="max-w-2xl">
            <h2 className="text-base font-semibold text-white">
              About Smart Tourist <span className="text-[#2DE2D0]">Safety</span>
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-[#DCE5EA]">
              A CSE473 academic proof-of-concept web platform combining FastAPI, PostgreSQL/PostGIS,
              Leaflet, OpenWeatherMap, Overpass API, FAISS RAG, LangGraph ReAct agents, and
              WebSocket notifications.
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <Link
              to={enterTarget}
              className="rounded-full bg-white px-5 py-2.5 text-xs font-semibold text-[#102A3A] transition hover:bg-[#DCE5EA]"
            >
              {user ? "Open Dashboard" : "Login"}
            </Link>
            {!user && (
              <Link
                to="/register"
                className="rounded-full border border-white/50 px-5 py-2.5 text-xs font-semibold text-white transition hover:bg-white/10"
              >
                Tourist Registration
              </Link>
            )}
          </div>
        </div>

        <div className="mx-auto mt-8 max-w-6xl border-t border-white/15 pt-5 text-xs text-slate-300">
          Academic prototype. Not a real emergency dispatch service. For emergencies in India, dial{" "}
          <strong className="text-white">112</strong>.
        </div>
      </footer>
    </div>
  );
}

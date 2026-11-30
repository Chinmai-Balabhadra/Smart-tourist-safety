import { useState } from "react";
import { Link, NavLink, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import NotificationBell from "./NotificationBell";

export default function Navbar() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);

  const handleLogout = async () => {
    await logout();
    setMenuOpen(false);
    navigate("/login", { replace: true });
  };

  const navLinkClass = ({ isActive }) =>
    `rounded-md px-3 py-2 text-sm font-medium transition ${
      isActive
        ? "bg-teal-700 text-white"
        : "text-slate-200 hover:bg-slate-800 hover:text-white"
    }`;

  const dashboardPath =
    user?.role === "admin" ? "/admin/dashboard" : "/tourist/dashboard";

  return (
    <nav className="border-b border-slate-800 bg-slate-900 text-white shadow-sm">
      <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3 sm:px-6 lg:px-8">
        <Link to="/" className="flex items-center gap-2.5">
          <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-teal-600 text-sm font-bold text-white">
            ST
          </span>
          <div>
            <p className="text-sm font-semibold leading-tight text-white">
              Smart Tourist Safety
            </p>
            <p className="text-[11px] text-teal-300">CSE473 Academic Prototype</p>
          </div>
        </Link>

        <div className="flex items-center gap-2 md:hidden">
          {user && <NotificationBell />}
          <button
            type="button"
            onClick={() => setMenuOpen((prev) => !prev)}
            aria-label="Toggle navigation menu"
            aria-expanded={menuOpen}
            className="inline-flex min-h-[40px] items-center rounded-md px-2.5 py-2 text-slate-300 hover:bg-slate-800 hover:text-white focus:outline-none focus:ring-2 focus:ring-teal-500"
          >
            <span className="text-sm font-medium">{menuOpen ? "Close" : "Menu"}</span>
          </button>
        </div>

        <div className="hidden items-center gap-2 md:flex">
          <NavLink to="/system-status" className={navLinkClass}>
            System Status
          </NavLink>
          {!user ? (
            <>
              <NavLink to="/" end className={navLinkClass}>
                Home
              </NavLink>
              <NavLink to="/login" className={navLinkClass}>
                Login
              </NavLink>
              <NavLink to="/register" className={navLinkClass}>
                Register
              </NavLink>
            </>
          ) : (
            <>
              <NavLink to={dashboardPath} className={navLinkClass}>
                {user.role === "admin" ? "Admin Dashboard" : "Tourist Dashboard"}
              </NavLink>
              <NavLink
                to={user.role === "admin" ? "/admin/geofences" : "/tourist/map"}
                className={navLinkClass}
              >
                {user.role === "admin" ? "Geofences" : "Location & Map"}
              </NavLink>
              <NavLink
                to={user.role === "admin" ? "/admin/incidents" : "/tourist/incidents"}
                className={navLinkClass}
              >
                {user.role === "admin" ? "Incidents" : "My Incidents"}
              </NavLink>
              {user.role !== "admin" && (
                <>
                  <NavLink to="/tourist/safety" className={navLinkClass}>
                    Safety &amp; Weather
                  </NavLink>
                  <NavLink to="/tourist/assistant" className={navLinkClass}>
                    AI Assistant
                  </NavLink>
                </>
              )}
              <NavLink to="/profile" className={navLinkClass}>
                Profile
              </NavLink>
              <NotificationBell />
              <button
                type="button"
                onClick={handleLogout}
                className="ml-2 rounded-md bg-rose-700 px-3 py-2 text-sm font-medium text-white transition hover:bg-rose-800 focus:outline-none focus:ring-2 focus:ring-rose-400"
              >
                Logout
              </button>
            </>
          )}
        </div>
      </div>

      {menuOpen && (
        <div className="space-y-1 border-t border-slate-800 px-4 py-3 md:hidden">
          <NavLink
            to="/system-status"
            onClick={() => setMenuOpen(false)}
            className={({ isActive }) =>
              `block rounded-md px-3 py-2 text-sm font-medium ${
                isActive ? "bg-teal-700 text-white" : "text-slate-200 hover:bg-slate-800"
              }`
            }
          >
            System Status
          </NavLink>
          {!user ? (
            <>
              <NavLink
                to="/"
                end
                onClick={() => setMenuOpen(false)}
                className="block rounded-md px-3 py-2 text-sm font-medium text-slate-200 hover:bg-slate-800"
              >
                Home
              </NavLink>
              <NavLink
                to="/login"
                onClick={() => setMenuOpen(false)}
                className="block rounded-md px-3 py-2 text-sm font-medium text-slate-200 hover:bg-slate-800"
              >
                Login
              </NavLink>
              <NavLink
                to="/register"
                onClick={() => setMenuOpen(false)}
                className="block rounded-md px-3 py-2 text-sm font-medium text-slate-200 hover:bg-slate-800"
              >
                Register
              </NavLink>
            </>
          ) : (
            <>
              <NavLink
                to={dashboardPath}
                onClick={() => setMenuOpen(false)}
                className="block rounded-md px-3 py-2 text-sm font-medium text-slate-200 hover:bg-slate-800"
              >
                {user.role === "admin" ? "Admin Dashboard" : "Tourist Dashboard"}
              </NavLink>
              <NavLink
                to={user.role === "admin" ? "/admin/geofences" : "/tourist/map"}
                onClick={() => setMenuOpen(false)}
                className="block rounded-md px-3 py-2 text-sm font-medium text-slate-200 hover:bg-slate-800"
              >
                {user.role === "admin" ? "Geofences" : "Location & Map"}
              </NavLink>
              <NavLink
                to={user.role === "admin" ? "/admin/incidents" : "/tourist/incidents"}
                onClick={() => setMenuOpen(false)}
                className="block rounded-md px-3 py-2 text-sm font-medium text-slate-200 hover:bg-slate-800"
              >
                {user.role === "admin" ? "Incidents" : "My Incidents"}
              </NavLink>
              {user.role !== "admin" && (
                <>
                  <NavLink
                    to="/tourist/safety"
                    onClick={() => setMenuOpen(false)}
                    className="block rounded-md px-3 py-2 text-sm font-medium text-slate-200 hover:bg-slate-800"
                  >
                    Safety &amp; Weather
                  </NavLink>
                  <NavLink
                    to="/tourist/assistant"
                    onClick={() => setMenuOpen(false)}
                    className="block rounded-md px-3 py-2 text-sm font-medium text-slate-200 hover:bg-slate-800"
                  >
                    AI Assistant
                  </NavLink>
                </>
              )}
              <NavLink
                to="/profile"
                onClick={() => setMenuOpen(false)}
                className="block rounded-md px-3 py-2 text-sm font-medium text-slate-200 hover:bg-slate-800"
              >
                Profile
              </NavLink>
              <button
                type="button"
                onClick={handleLogout}
                className="mt-2 w-full rounded-md bg-rose-700 px-3 py-2 text-left text-sm font-medium text-white hover:bg-rose-800"
              >
                Logout
              </button>
            </>
          )}
        </div>
      )}
    </nav>
  );
}

import { useEffect, useRef, useState } from "react";
import { Link, NavLink, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { useLocationContext } from "../context/LocationContext";
import { useNotifications } from "../context/NotificationContext";
import {
  ActivityIcon,
  AlertTriangleIcon,
  BellIcon,
  BookOpenIcon,
  ChevronDownIcon,
  CompassIcon,
  FileTextIcon,
  HeartPulseIcon,
  HomeIcon,
  LogOutIcon,
  MapIcon,
  MapPinIcon,
  MenuIcon,
  ServerIcon,
  ShieldCheckIcon,
  SparklesIcon,
  UserIcon,
  UsersIcon,
  XIcon,
} from "./Icons";
import NotificationBell from "./NotificationBell";
import SosModal from "./SosModal";

const TOURIST_NAV = [
  { to: "/tourist/dashboard", label: "Overview", icon: HomeIcon },
  { to: "/tourist/map", label: "Explore Map", icon: MapIcon },
  { to: "/tourist/safety", label: "Safety Centre", icon: ShieldCheckIcon },
  { to: "/tourist/nearby-help", label: "Nearby Help", icon: HeartPulseIcon },
  { to: "/tourist/assistant", label: "AI Assistant", icon: SparklesIcon },
  { to: "/tourist/incidents", label: "My Reports", icon: FileTextIcon },
  { to: "/tourist/notifications", label: "Notifications", icon: BellIcon, showBadge: true },
  { to: "/profile", label: "My Account", icon: UserIcon },
];

const ADMIN_NAV = [
  { to: "/admin/dashboard", label: "Overview", icon: HomeIcon },
  { to: "/admin/incidents", label: "Incident Management", icon: AlertTriangleIcon },
  { to: "/admin/geofences", label: "Safety Zones", icon: MapIcon },
  { to: "/admin/users", label: "Registered Users", icon: UsersIcon },
  { to: "/admin/ai", label: "AI & Knowledge Base", icon: BookOpenIcon },
  { to: "/admin/notifications", label: "Notifications", icon: BellIcon, showBadge: true },
  { to: "/system-status", label: "System Status", icon: ServerIcon },
  { to: "/profile", label: "Account", icon: UserIcon },
];

function getPageTitle(pathname, role) {
  if (pathname === "/tourist/dashboard") return "Overview";
  if (pathname === "/tourist/map") return "Explore Map";
  if (pathname === "/tourist/safety") return "Safety Centre";
  if (pathname === "/tourist/nearby-help") return "Nearby Help";
  if (pathname === "/tourist/assistant") return "AI Assistant";
  if (pathname === "/tourist/incidents") return "My Reports";
  if (pathname.startsWith("/tourist/incidents/")) return "Report Details";
  if (pathname === "/tourist/notifications") return "Notifications";
  if (pathname === "/admin/dashboard") return "Admin Overview";
  if (pathname === "/admin/incidents") return "Incident Management";
  if (pathname === "/admin/geofences") return "Safety Zones";
  if (pathname === "/admin/users") return "Registered Users";
  if (pathname === "/admin/ai") return "AI & Knowledge Base";
  if (pathname === "/admin/notifications") return "Notifications";
  if (pathname === "/profile") return role === "admin" ? "Account" : "My Account";
  if (pathname === "/system-status") return "System Status";
  return "Smart Tourist Safety";
}

export default function AppShellLayout({ children }) {
  const { user, logout } = useAuth();
  const { locationCtx, sessionInfo } = useLocationContext();
  const { unreadCount } = useNotifications();
  const location = useLocation();
  const navigate = useNavigate();

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const profileRef = useRef(null);

  useEffect(() => {
    setDrawerOpen(false);
    setProfileMenuOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === "Escape") {
        setDrawerOpen(false);
        setProfileMenuOpen(false);
      }
    };
    const onClickOutside = (e) => {
      if (profileRef.current && !profileRef.current.contains(e.target)) {
        setProfileMenuOpen(false);
      }
    };
    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("mousedown", onClickOutside);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("mousedown", onClickOutside);
    };
  }, []);

  const handleLogout = async () => {
    await logout();
    navigate("/login", { replace: true });
  };

  if (!user) {
    return (
      <div className="min-h-screen bg-[#F7F8F5] text-[#172B2A]">
        <header className="border-b border-[#E2E8E5] bg-white">
          <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3.5 sm:px-6">
            <Link to="/" className="flex items-center gap-2.5">
              <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-[#124C46] text-white">
                <CompassIcon className="h-5 w-5" />
              </span>
              <div>
                <p className="text-sm font-bold text-[#172B2A]">Smart Tourist Safety</p>
                <p className="text-[11px] text-[#64748B]">Academic Prototype</p>
              </div>
            </Link>
            <div className="flex items-center gap-2">
              <Link
                to="/login"
                className="rounded-xl px-3.5 py-2 text-sm font-semibold text-[#172B2A] hover:bg-[#E6EEE9]"
              >
                Sign In
              </Link>
              <Link
                to="/register"
                className="rounded-xl bg-[#124C46] px-4 py-2 text-sm font-semibold text-white hover:bg-[#0E3B36]"
              >
                Register
              </Link>
            </div>
          </div>
        </header>
        {children}
      </div>
    );
  }

  const isAdmin = user.role === "admin";
  const navItems = isAdmin ? ADMIN_NAV : TOURIST_NAV;
  const pageTitle = getPageTitle(location.pathname, user.role);

  // Never auto-attach a searched destination or map point as the user's actual emergency GPS location
  const sessionPos =
    locationCtx &&
    (locationCtx.selection_kind === "live_gps" || locationCtx.selection_kind === "simulation") &&
    typeof locationCtx.latitude === "number" &&
    typeof locationCtx.longitude === "number"
      ? {
          latitude: locationCtx.latitude,
          longitude: locationCtx.longitude,
          accuracy_m: locationCtx.accuracy_m ?? null,
        }
      : sessionInfo &&
          typeof sessionInfo.latest_latitude === "number" &&
          typeof sessionInfo.latest_longitude === "number"
        ? {
            latitude: sessionInfo.latest_latitude,
            longitude: sessionInfo.latest_longitude,
            accuracy_m: sessionInfo.latest_accuracy_m,
          }
        : null;

  const locationSummary = locationCtx?.destination_label
    ? locationCtx.destination_label
    : sessionInfo?.is_active && typeof sessionInfo.latest_latitude === "number"
      ? sessionInfo.mode === "simulation"
        ? "Simulated Location Active"
        : "Live GPS Active"
      : null;

  const renderSidebarContent = () => (
    <div className="flex h-full flex-col justify-between bg-white px-4 py-5">
      <div>
        <Link
          to={isAdmin ? "/admin/dashboard" : "/tourist/dashboard"}
          className="flex items-center gap-3 px-2 pb-5"
        >
          <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#124C46] text-white shadow-sm">
            <CompassIcon className="h-5 w-5" />
          </span>
          <div className="min-w-0">
            <p className="truncate text-sm font-bold text-[#172B2A]">Smart Tourist Safety</p>
            <p className="truncate text-[11px] font-medium text-[#64748B]">
              {isAdmin ? "Operations Console" : "Travel Safety Companion"}
            </p>
          </div>
        </Link>

        <nav aria-label={isAdmin ? "Admin navigation" : "Tourist navigation"} className="space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) =>
                  `flex items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition ${
                    isActive
                      ? "bg-[#E6EEE9] font-semibold text-[#124C46]"
                      : "text-[#64748B] hover:bg-[#F7F8F5] hover:text-[#172B2A]"
                  }`
                }
              >
                <span className="flex items-center gap-3 min-w-0">
                  <Icon className="h-[18px] w-[18px] shrink-0" />
                  <span className="truncate">{item.label}</span>
                </span>
                {item.showBadge && unreadCount > 0 && (
                  <span className="inline-flex min-w-[20px] items-center justify-center rounded-full bg-[#C62838] px-1.5 py-0.5 text-[11px] font-bold text-white">
                    {unreadCount > 99 ? "99+" : unreadCount}
                  </span>
                )}
              </NavLink>
            );
          })}
        </nav>
      </div>

      <div className="space-y-3 border-t border-[#E2E8E5] pt-4">
        {!isAdmin && (
          <div className="space-y-1.5">
            <SosModal
              sessionPosition={sessionPos}
              sessionMode={
                locationCtx?.location_source === "simulation" || sessionInfo?.mode === "simulation"
                  ? "simulation"
                  : "live"
              }
              positionTimestampIso={locationCtx?.updated_at || sessionInfo?.latest_position_at}
              locationLabelHint={locationCtx?.destination_label || ""}
              buttonClassName="flex w-full items-center justify-center gap-2 rounded-xl bg-[#C62838] px-4 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-[#A51E2C] focus:outline-none focus:ring-2 focus:ring-[#C62838] focus:ring-offset-2"
            />
            <p className="text-center text-[11px] text-[#64748B]">
              Academic demo only · Real emergencies: <strong className="text-[#172B2A]">112</strong>
            </p>
          </div>
        )}

        <div className="flex items-center justify-between rounded-xl bg-[#F7F8F5] px-3 py-2.5">
          <div className="min-w-0">
            <p className="truncate text-xs font-semibold text-[#172B2A]">
              {user.full_name || "User"}
            </p>
            <p className="truncate text-[11px] capitalize text-[#64748B]">{user.role}</p>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            aria-label="Sign out"
            title="Sign out"
            className="rounded-lg p-1.5 text-[#64748B] hover:bg-white hover:text-[#C62838] transition"
          >
            <LogOutIcon className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-[#F7F8F5] text-[#172B2A]">
      {/* Desktop Sidebar */}
      <aside className="hidden w-64 shrink-0 border-r border-[#E2E8E5] bg-white lg:block">
        <div className="sticky top-0 h-screen overflow-y-auto">{renderSidebarContent()}</div>
      </aside>

      {/* Mobile Drawer Overlay */}
      {drawerOpen && (
        <div className="fixed inset-0 z-[1100] flex lg:hidden" role="dialog" aria-modal="true" aria-label="Navigation menu">
          <div
            className="fixed inset-0 bg-[#172B2A]/40 backdrop-blur-[1px]"
            onClick={() => setDrawerOpen(false)}
          />
          <div className="relative z-10 flex w-72 max-w-[85vw] flex-col border-r border-[#E2E8E5] bg-white shadow-xl">
            <button
              type="button"
              onClick={() => setDrawerOpen(false)}
              aria-label="Close navigation menu"
              className="absolute right-3 top-4 rounded-lg p-2 text-[#64748B] hover:bg-[#F7F8F5]"
            >
              <XIcon className="h-5 w-5" />
            </button>
            {renderSidebarContent()}
          </div>
        </div>
      )}

      {/* Main Content Column */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Compact Top Header */}
        <header className="sticky top-0 z-[800] border-b border-[#E2E8E5] bg-white/95 backdrop-blur-sm">
          <div className="flex h-16 items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
            <div className="flex min-w-0 items-center gap-3">
              <button
                type="button"
                onClick={() => setDrawerOpen(true)}
                aria-label="Open navigation menu"
                className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-[#E2E8E5] bg-white text-[#172B2A] hover:bg-[#F7F8F5] lg:hidden"
              >
                <MenuIcon className="h-5 w-5" />
              </button>
              <div className="min-w-0">
                <h1 className="truncate text-base font-bold text-[#172B2A] sm:text-lg">
                  {pageTitle}
                </h1>
              </div>
            </div>

            <div className="flex items-center gap-2 sm:gap-3">
              {!isAdmin && locationSummary && (
                <Link
                  to="/tourist/map"
                  className="hidden max-w-[260px] items-center gap-1.5 rounded-full border border-[#E2E8E5] bg-[#F7F8F5] px-3 py-1.5 text-xs font-medium text-[#172B2A] hover:bg-[#E6EEE9] sm:inline-flex"
                  title={locationSummary}
                >
                  <MapPinIcon className="h-3.5 w-3.5 shrink-0 text-[#124C46]" />
                  <span className="truncate">{locationSummary}</span>
                  {locationCtx?.is_demo && (
                    <span className="shrink-0 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-[#D97706]">
                      Demo
                    </span>
                  )}
                </Link>
              )}

              <NotificationBell />

              {/* User Profile Menu */}
              <div ref={profileRef} className="relative">
                <button
                  type="button"
                  onClick={() => setProfileMenuOpen((v) => !v)}
                  aria-expanded={profileMenuOpen}
                  aria-haspopup="true"
                  className="inline-flex h-10 items-center gap-2 rounded-xl border border-[#E2E8E5] bg-white px-2.5 text-sm font-medium text-[#172B2A] hover:bg-[#F7F8F5] transition"
                >
                  <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-[#E6EEE9] text-xs font-bold text-[#124C46]">
                    {(user.full_name || user.email || "U").charAt(0).toUpperCase()}
                  </span>
                  <span className="hidden max-w-[120px] truncate text-xs font-semibold sm:inline">
                    {user.full_name || "Account"}
                  </span>
                  <ChevronDownIcon className="h-3.5 w-3.5 text-[#64748B]" />
                </button>

                {profileMenuOpen && (
                  <div
                    role="menu"
                    className="absolute right-0 top-12 z-[950] w-56 rounded-2xl border border-[#E2E8E5] bg-white p-1.5 shadow-lg"
                  >
                    <div className="border-b border-[#E2E8E5] px-3 py-2">
                      <p className="truncate text-xs font-bold text-[#172B2A]">{user.full_name}</p>
                      <p className="truncate text-[11px] text-[#64748B]">{user.email}</p>
                    </div>
                    <Link
                      to="/profile"
                      role="menuitem"
                      className="mt-1 flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium text-[#172B2A] hover:bg-[#F7F8F5]"
                    >
                      <UserIcon className="h-4 w-4 text-[#64748B]" />
                      {isAdmin ? "Account Settings" : "My Account"}
                    </Link>
                    <Link
                      to="/system-status"
                      role="menuitem"
                      className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium text-[#172B2A] hover:bg-[#F7F8F5]"
                    >
                      <ActivityIcon className="h-4 w-4 text-[#64748B]" />
                      System Status
                    </Link>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={handleLogout}
                      className="mt-1 flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-semibold text-[#C62838] hover:bg-rose-50"
                    >
                      <LogOutIcon className="h-4 w-4" />
                      Sign Out
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
        </header>

        {/* Page Content */}
        <main className="flex-1 px-4 py-6 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-6xl">{children}</div>
        </main>
      </div>
    </div>
  );
}

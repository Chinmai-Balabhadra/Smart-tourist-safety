import { Link } from "react-router-dom";

import { useAuth } from "../context/AuthContext";

export default function UnauthorizedPage() {
  const { user } = useAuth();

  const homeTarget =
    user?.role === "admin"
      ? "/admin/dashboard"
      : user?.role === "tourist"
        ? "/tourist/dashboard"
        : "/";

  return (
    <main className="mx-auto max-w-2xl px-4 py-16 sm:px-6">
      <section className="rounded-xl border border-amber-200 bg-white p-8 shadow-sm">
        <span className="inline-flex items-center rounded-full bg-amber-100 px-3 py-1 text-xs font-semibold text-amber-800">
          HTTP 403 &bull; Access Restricted
        </span>
        <h1 className="mt-4 text-2xl font-bold text-slate-900">
          You do not have permission to access this page
        </h1>
        <p className="mt-2 text-sm text-slate-600">
          Your current account role does not authorize access to the requested resource.
          {user ? (
            <>
              {" "}
              Signed in as <span className="font-medium text-slate-800">{user.email}</span>{" "}
              (<span className="capitalize">{user.role}</span>).
            </>
          ) : (
            " Please sign in with an authorized account."
          )}
        </p>

        <div className="mt-6 flex flex-wrap gap-3">
          <Link
            to={homeTarget}
            className="inline-flex items-center rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800"
          >
            Return to Dashboard
          </Link>
          <Link
            to="/profile"
            className="inline-flex items-center rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            View Profile
          </Link>
        </div>
      </section>
    </main>
  );
}

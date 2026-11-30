import { Link } from "react-router-dom";

export default function NotFoundPage() {
  return (
    <main className="mx-auto max-w-2xl px-4 py-16 sm:px-6">
      <section className="rounded-xl border border-slate-200 bg-white p-8 shadow-sm">
        <span className="inline-flex items-center rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-700">
          404 &bull; Page Not Found
        </span>
        <h1 className="mt-4 text-2xl font-bold text-slate-900">
          The page you are looking for does not exist
        </h1>
        <p className="mt-2 text-sm text-slate-600">
          Check the URL or return to the Smart Tourist Safety Monitoring Portal.
        </p>

        <div className="mt-6 flex flex-wrap gap-3">
          <Link
            to="/"
            className="inline-flex items-center rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800"
          >
            Go to Home
          </Link>
          <Link
            to="/system-status"
            className="inline-flex items-center rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            System Status
          </Link>
        </div>
      </section>
    </main>
  );
}

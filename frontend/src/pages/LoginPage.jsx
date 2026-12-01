import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import sunriseImg from "../assets/himalayan-sunrise.jpg";
import { SurfaceCard } from "../components/ui/Primitives";
import { useAuth } from "../context/AuthContext";
import { extractErrorMessage, loginUser } from "../services/api";

export default function LoginPage() {
  const { user, authLoading, refreshUser } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  const successMessage = location.state?.successMessage || "";

  useEffect(() => {
    if (!authLoading && user) {
      navigate(user.role === "admin" ? "/admin/dashboard" : "/tourist/dashboard", {
        replace: true,
      });
    }
  }, [authLoading, user, navigate]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");

    const trimmedEmail = email.trim().toLowerCase();
    if (!trimmedEmail || !password) {
      setError("Please enter both email and password.");
      return;
    }

    setSubmitting(true);
    const res = await loginUser({ email: trimmedEmail, password });
    if (res.ok && res.data?.id) {
      const sessionRes = await refreshUser({ silent: true });
      setSubmitting(false);

      if (sessionRes.ok && sessionRes.data?.id) {
        const target =
          sessionRes.data.role === "admin" ? "/admin/dashboard" : "/tourist/dashboard";
        navigate(target, { replace: true });
        return;
      }

      setError(
        "Sign-in succeeded, but your browser did not store or send the session cookie. " +
          "Ensure you access the portal at http://127.0.0.1:5173 with cookies enabled.",
      );
      return;
    }

    setSubmitting(false);
    setError(extractErrorMessage(res, "Invalid email or password."));
  };

  return (
    <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
      <div className="grid overflow-hidden rounded-3xl border border-[#E2E8E5] bg-white shadow-sm lg:grid-cols-12">
        <div className="relative hidden lg:col-span-5 lg:block">
          <img
            src={sunriseImg}
            alt="Himalayan sunrise mountain ridge"
            className="h-full w-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#124C46]/90 via-[#124C46]/35 to-transparent p-8 flex flex-col justify-end text-white">
            <p className="text-xs font-semibold uppercase tracking-widest text-white/80">
              Smart Tourist Safety
            </p>
            <h2 className="mt-2 text-2xl font-bold leading-snug">
              Travel with confidence and clear safety guidance.
            </h2>
            <p className="mt-2 text-xs leading-relaxed text-white/85">
              Academic prototype · Real emergencies in India: dial 112.
            </p>
          </div>
        </div>

        <div className="p-6 sm:p-10 lg:col-span-7">
          <SurfaceCard padding="p-0" className="border-0 shadow-none">
            <h1 className="text-2xl font-bold text-[#172B2A]">Sign In</h1>
            <p className="mt-1.5 text-sm text-[#64748B]">
              Use your tourist or administrator credentials to access your portal.
            </p>

            {successMessage && (
              <div
                className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-[#15803D]"
                role="status"
              >
                {successMessage}
              </div>
            )}

            {error && (
              <div
                className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-[#C62838]"
                role="alert"
              >
                {error}
              </div>
            )}

            <form onSubmit={handleSubmit} className="mt-6 space-y-4" noValidate>
              <div>
                <label htmlFor="login-email" className="block text-sm font-semibold text-[#172B2A]">
                  Email Address
                </label>
                <input
                  id="login-email"
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="user@example.com"
                  className="mt-1.5 block w-full rounded-xl border border-[#E2E8E5] bg-[#F7F8F5] px-3.5 py-2.5 text-sm text-[#172B2A] focus:border-[#124C46] focus:bg-white focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="login-password"
                  className="block text-sm font-semibold text-[#172B2A]"
                >
                  Password
                </label>
                <div className="relative mt-1.5">
                  <input
                    id="login-password"
                    type={showPassword ? "text" : "password"}
                    required
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="block w-full rounded-xl border border-[#E2E8E5] bg-[#F7F8F5] px-3.5 py-2.5 pr-16 text-sm text-[#172B2A] focus:border-[#124C46] focus:bg-white focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="absolute inset-y-0 right-0 px-3.5 text-xs font-semibold text-[#124C46] hover:underline"
                  >
                    {showPassword ? "Hide" : "Show"}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full rounded-xl bg-[#124C46] px-4 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-[#0E3B36] disabled:cursor-not-allowed disabled:opacity-60"
              >
                {submitting ? "Signing In..." : "Sign In"}
              </button>
            </form>

            <p className="mt-6 text-center text-sm text-[#64748B]">
              New tourist user?{" "}
              <Link to="/register" className="font-semibold text-[#124C46] hover:underline">
                Create a tourist account
              </Link>
            </p>
          </SurfaceCard>
        </div>
      </div>
    </div>
  );
}

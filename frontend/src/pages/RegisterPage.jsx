import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import sunriseImg from "../assets/himalayan-sunrise.jpg";
import { useAuth } from "../context/AuthContext";
import { extractErrorMessage, registerTourist } from "../services/api";

export default function RegisterPage() {
  const { user, authLoading } = useAuth();
  const navigate = useNavigate();

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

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

    const trimmedName = fullName.trim();
    if (trimmedName.length < 2 || trimmedName.length > 150) {
      setError("Full name must be between 2 and 150 characters.");
      return;
    }
    if (password.length < 12) {
      setError("Password must be at least 12 characters long.");
      return;
    }
    if (password.length > 128) {
      setError("Password must not exceed 128 characters.");
      return;
    }
    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    setSubmitting(true);
    const res = await registerTourist({
      full_name: trimmedName,
      email: email.trim().toLowerCase(),
      password,
    });
    setSubmitting(false);

    if (res.ok && res.status === 201) {
      navigate("/login", {
        replace: true,
        state: {
          successMessage:
            "Tourist registration successful. Please sign in with your new account.",
        },
      });
      return;
    }

    setError(extractErrorMessage(res, "Registration failed. Please check your inputs."));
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
              Tourist Safety Companion
            </p>
            <h2 className="mt-2 text-2xl font-bold leading-snug">
              Create your account for guided safety monitoring.
            </h2>
            <p className="mt-2 text-xs leading-relaxed text-white/85">
              Academic prototype · Real emergencies in India: dial 112.
            </p>
          </div>
        </div>

        <div className="p-6 sm:p-10 lg:col-span-7">
          <h1 className="text-2xl font-bold text-[#172B2A]">Create Tourist Account</h1>
          <p className="mt-1.5 text-sm text-[#64748B]">
            Register as a tourist to explore safety zones, local weather, nearby help, and the AI
            assistant.
          </p>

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
              <label
                htmlFor="register-full-name"
                className="block text-sm font-semibold text-[#172B2A]"
              >
                Full Name
              </label>
              <input
                id="register-full-name"
                type="text"
                required
                autoComplete="name"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Aarav Sharma"
                className="mt-1.5 block w-full rounded-xl border border-[#E2E8E5] bg-[#F7F8F5] px-3.5 py-2.5 text-sm text-[#172B2A] focus:border-[#124C46] focus:bg-white focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="register-email"
                className="block text-sm font-semibold text-[#172B2A]"
              >
                Email Address
              </label>
              <input
                id="register-email"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="tourist@example.com"
                className="mt-1.5 block w-full rounded-xl border border-[#E2E8E5] bg-[#F7F8F5] px-3.5 py-2.5 text-sm text-[#172B2A] focus:border-[#124C46] focus:bg-white focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="register-password"
                className="block text-sm font-semibold text-[#172B2A]"
              >
                Password (12–128 characters)
              </label>
              <div className="relative mt-1.5">
                <input
                  id="register-password"
                  type={showPassword ? "text" : "password"}
                  required
                  autoComplete="new-password"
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

            <div>
              <label
                htmlFor="register-confirm-password"
                className="block text-sm font-semibold text-[#172B2A]"
              >
                Confirm Password
              </label>
              <div className="relative mt-1.5">
                <input
                  id="register-confirm-password"
                  type={showConfirm ? "text" : "password"}
                  required
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="block w-full rounded-xl border border-[#E2E8E5] bg-[#F7F8F5] px-3.5 py-2.5 pr-16 text-sm text-[#172B2A] focus:border-[#124C46] focus:bg-white focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowConfirm((prev) => !prev)}
                  className="absolute inset-y-0 right-0 px-3.5 text-xs font-semibold text-[#124C46] hover:underline"
                >
                  {showConfirm ? "Hide" : "Show"}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full rounded-xl bg-[#124C46] px-4 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-[#0E3B36] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {submitting ? "Creating Account..." : "Create Account"}
            </button>
          </form>

          <p className="mt-6 text-center text-sm text-[#64748B]">
            Already have an account?{" "}
            <Link to="/login" className="font-semibold text-[#124C46] hover:underline">
              Sign in here
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}

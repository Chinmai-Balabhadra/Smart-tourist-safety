import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import ErrorState from "../components/ErrorState";
import LoadingState from "../components/LoadingState";
import { StatusPill, SurfaceCard } from "../components/ui/Primitives";
import { useAuth } from "../context/AuthContext";
import { extractErrorMessage, fetchOwnProfile, updateOwnProfile } from "../services/api";

export default function ProfilePage() {
  const { setUser } = useAuth();
  const [profile, setProfile] = useState(null);
  const [fullName, setFullName] = useState("");
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [saveSuccess, setSaveSuccess] = useState("");

  const loadProfile = useCallback(async () => {
    setLoading(true);
    setLoadError("");
    const res = await fetchOwnProfile();
    if (!res.ok) {
      if (res.status !== 401) {
        setLoadError(extractErrorMessage(res, "Unable to load account details."));
      }
      setLoading(false);
      return;
    }
    setProfile(res.data);
    setFullName(res.data.full_name || "");
    setUser(res.data);
    setLoading(false);
  }, [setUser]);

  useEffect(() => {
    loadProfile();
  }, [loadProfile]);

  async function handleSubmit(event) {
    event.preventDefault();
    setSaveError("");
    setSaveSuccess("");

    const trimmed = fullName.trim();
    if (trimmed.length < 2) {
      setSaveError("Full name must be at least 2 characters long.");
      return;
    }

    setSaving(true);
    const res = await updateOwnProfile({ full_name: trimmed });
    setSaving(false);

    if (!res.ok) {
      setSaveError(extractErrorMessage(res, "Unable to update account."));
      return;
    }

    setProfile(res.data);
    setFullName(res.data.full_name);
    setUser(res.data);
    setSaveSuccess("Account details updated successfully.");
  }

  if (loading) {
    return <LoadingState message="Loading account details..." />;
  }

  if (loadError) {
    return <ErrorState title="Could not load account" message={loadError} onRetry={loadProfile} />;
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <SurfaceCard>
        <div className="mb-6">
          <h2 className="text-lg font-bold text-[#172B2A]">Account Details</h2>
          <p className="mt-1 text-xs text-[#64748B]">
            Update your display name. Email and role are managed by the system.
          </p>
        </div>

        <dl className="grid gap-4 rounded-2xl bg-[#F7F8F5] p-4 sm:grid-cols-2">
          <div>
            <dt className="text-[11px] font-semibold uppercase tracking-wide text-[#64748B]">
              Email
            </dt>
            <dd className="mt-1 text-sm font-semibold text-[#172B2A]">{profile.email}</dd>
          </div>

          <div>
            <dt className="text-[11px] font-semibold uppercase tracking-wide text-[#64748B]">
              Role
            </dt>
            <dd className="mt-1">
              <StatusPill tone="primary" className="capitalize">
                {profile.role}
              </StatusPill>
            </dd>
          </div>

          <div>
            <dt className="text-[11px] font-semibold uppercase tracking-wide text-[#64748B]">
              Account Status
            </dt>
            <dd className="mt-1 text-sm text-[#172B2A]">
              {profile.is_active ? "Active" : "Disabled"}
            </dd>
          </div>

          <div>
            <dt className="text-[11px] font-semibold uppercase tracking-wide text-[#64748B]">
              Last Updated
            </dt>
            <dd className="mt-1 text-sm text-[#172B2A]">
              {new Date(profile.updated_at).toLocaleString()}
            </dd>
          </div>
        </dl>

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <div>
            <label htmlFor="profile-full-name" className="block text-sm font-semibold text-[#172B2A]">
              Full Name
            </label>
            <input
              id="profile-full-name"
              name="full_name"
              type="text"
              required
              minLength={2}
              maxLength={150}
              value={fullName}
              onChange={(event) => setFullName(event.target.value)}
              className="mt-1.5 block w-full rounded-xl border border-[#E2E8E5] bg-[#F7F8F5] px-3.5 py-2.5 text-sm text-[#172B2A] focus:border-[#124C46] focus:bg-white focus:outline-none"
            />
          </div>

          {saveError && (
            <div
              role="alert"
              className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-[#C62838]"
            >
              {saveError}
            </div>
          )}

          {saveSuccess && (
            <div
              role="status"
              className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-[#15803D]"
            >
              {saveSuccess}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
            <Link
              to="/system-status"
              className="text-xs font-semibold text-[#124C46] hover:underline"
            >
              View System Status &rarr;
            </Link>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center rounded-xl bg-[#124C46] px-5 py-2.5 text-xs font-semibold text-white transition hover:bg-[#0E3B36] disabled:opacity-60"
            >
              {saving ? "Saving..." : "Save Changes"}
            </button>
          </div>
        </form>
      </SurfaceCard>
    </div>
  );
}

import { useCallback, useEffect, useState } from "react";

import ErrorState from "../components/ErrorState";
import LoadingState from "../components/LoadingState";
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
        setLoadError(extractErrorMessage(res, "Unable to load profile details."));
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
      setSaveError(extractErrorMessage(res, "Unable to update profile."));
      return;
    }

    setProfile(res.data);
    setFullName(res.data.full_name);
    setUser(res.data);
    setSaveSuccess("Profile updated successfully.");
  }

  if (loading) {
    return (
      <main className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
        <LoadingState message="Loading account profile..." />
      </main>
    );
  }

  if (loadError) {
    return (
      <main className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
        <ErrorState
          title="Could not load profile"
          message={loadError}
          onRetry={loadProfile}
        />
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
      <div className="mb-6">
        <p className="text-xs font-semibold uppercase tracking-wider text-teal-700">
          Account Management
        </p>
        <h1 className="mt-1 text-2xl font-bold text-slate-900">My Profile</h1>
        <p className="mt-1 text-sm text-slate-600">
          View your account metadata and update your permitted profile details. Role and email
          remain system-managed.
        </p>
      </div>

      <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        <dl className="grid gap-4 border-b border-slate-200 pb-6 sm:grid-cols-2">
          <div>
            <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">Email</dt>
            <dd className="mt-1 text-sm font-medium text-slate-900">{profile.email}</dd>
          </div>

          <div>
            <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">Role</dt>
            <dd className="mt-1">
              <span className="inline-flex items-center rounded-full bg-teal-50 px-2.5 py-0.5 text-xs font-semibold capitalize text-teal-800 border border-teal-200">
                {profile.role}
              </span>
            </dd>
          </div>

          <div>
            <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
              Account Status
            </dt>
            <dd className="mt-1 text-sm text-slate-700">
              {profile.is_active ? "Active" : "Disabled"}
            </dd>
          </div>

          <div>
            <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
              Last Updated
            </dt>
            <dd className="mt-1 text-sm text-slate-700">
              {new Date(profile.updated_at).toLocaleString()}
            </dd>
          </div>
        </dl>

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <div>
            <label htmlFor="profile-full-name" className="block text-sm font-medium text-slate-700">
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
              className="mt-1.5 block w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm text-slate-900 shadow-sm focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-500/20"
            />
          </div>

          {saveError && (
            <div
              role="alert"
              className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
            >
              {saveError}
            </div>
          )}

          {saveSuccess && (
            <div
              role="status"
              className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800"
            >
              {saveSuccess}
            </div>
          )}

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center rounded-lg bg-teal-700 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-teal-800 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {saving ? "Saving Changes..." : "Save Changes"}
            </button>
          </div>
        </form>
      </section>
    </main>
  );
}

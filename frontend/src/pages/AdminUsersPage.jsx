import { useCallback, useEffect, useState } from "react";
import ErrorState from "../components/ErrorState";
import { RefreshIcon } from "../components/Icons";
import LoadingState from "../components/LoadingState";
import { StatusPill, SurfaceCard } from "../components/ui/Primitives";
import { extractErrorMessage, fetchAdminUsers } from "../services/api";

export default function AdminUsersPage() {
  const [usersData, setUsersData] = useState({ items: [], total: 0, page: 1, page_size: 10 });
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const loadUsers = useCallback(async (targetPage) => {
    setLoading(true);
    setError("");
    const res = await fetchAdminUsers(targetPage, 10);
    if (res.ok && res.data) {
      setUsersData(res.data);
    } else {
      setError(extractErrorMessage(res, "Failed to load registered users."));
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    loadUsers(page);
  }, [page, loadUsers]);

  const totalPages = Math.max(1, Math.ceil((usersData.total || 0) / (usersData.page_size || 10)));

  return (
    <div className="space-y-6">
      <SurfaceCard>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-[#172B2A]">Registered Users</h2>
            <p className="text-xs text-[#64748B]">
              Database-backed user accounts ({usersData.total || 0} total)
            </p>
          </div>
          <button
            type="button"
            onClick={() => loadUsers(page)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#E2E8E5] bg-white px-3.5 py-2 text-xs font-semibold text-[#172B2A] hover:bg-[#F7F8F5]"
          >
            <RefreshIcon className="h-3.5 w-3.5 text-[#64748B]" />
            Refresh
          </button>
        </div>

        {error && <div className="mt-4"><ErrorState message={error} onRetry={() => loadUsers(page)} /></div>}
        {loading && <div className="mt-4"><LoadingState message="Loading registered users..." /></div>}

        {!loading && !error && (
          <>
            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[#E2E8E5] text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
                    <th className="py-2.5 pr-4">Name</th>
                    <th className="py-2.5 pr-4">Email</th>
                    <th className="py-2.5 pr-4">Role</th>
                    <th className="py-2.5 pr-4">Status</th>
                    <th className="py-2.5">Registered</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8E5]">
                  {usersData.items.map((u) => (
                    <tr key={u.id} className="hover:bg-[#F7F8F5]/60">
                      <td className="py-3 pr-4 font-semibold text-[#172B2A]">{u.full_name}</td>
                      <td className="py-3 pr-4 text-[#64748B]">{u.email}</td>
                      <td className="py-3 pr-4">
                        <StatusPill tone={u.role === "admin" ? "primary" : "neutral"}>
                          {u.role}
                        </StatusPill>
                      </td>
                      <td className="py-3 pr-4">
                        <StatusPill tone={u.is_active ? "success" : "emergency"}>
                          {u.is_active ? "Active" : "Disabled"}
                        </StatusPill>
                      </td>
                      <td className="py-3 text-[#64748B]">
                        {u.created_at ? new Date(u.created_at).toLocaleDateString() : "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {totalPages > 1 && (
              <div className="mt-4 flex items-center justify-end gap-2">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => p - 1)}
                  className="rounded-xl border border-[#E2E8E5] bg-white px-3.5 py-1.5 text-xs font-semibold text-[#172B2A] disabled:opacity-50"
                >
                  Previous
                </button>
                <span className="text-xs text-[#64748B]">
                  Page {page} of {totalPages}
                </span>
                <button
                  type="button"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => p + 1)}
                  className="rounded-xl border border-[#E2E8E5] bg-white px-3.5 py-1.5 text-xs font-semibold text-[#172B2A] disabled:opacity-50"
                >
                  Next
                </button>
              </div>
            )}
          </>
        )}
      </SurfaceCard>
    </div>
  );
}

import { useCallback, useEffect, useState } from "react";
import { RefreshIcon } from "../components/Icons";
import LoadingState from "../components/LoadingState";
import { Disclosure, StatusPill, SurfaceCard } from "../components/ui/Primitives";
import {
  fetchAdminAgentLogs,
  fetchAdminAgentSummary,
  fetchAdminKnowledgeSummary,
} from "../services/api";
import { formatTimestampReadable } from "../utils/safety";

export default function AdminAiKnowledgePage() {
  const [kbSummary, setKbSummary] = useState(null);
  const [agentSummary, setAgentSummary] = useState(null);
  const [agentLogs, setAgentLogs] = useState({ items: [], total: 0, page: 1, page_size: 5 });
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);

  const loadData = useCallback(async (targetPage) => {
    setLoading(true);
    const [kbRes, agSumRes, agLogsRes] = await Promise.all([
      fetchAdminKnowledgeSummary(),
      fetchAdminAgentSummary(),
      fetchAdminAgentLogs({ page: targetPage, pageSize: 5 }),
    ]);
    if (kbRes.ok && kbRes.data) setKbSummary(kbRes.data);
    if (agSumRes.ok && agSumRes.data) setAgentSummary(agSumRes.data);
    if (agLogsRes.ok && agLogsRes.data) setAgentLogs(agLogsRes.data);
    setLoading(false);
  }, []);

  useEffect(() => {
    loadData(page);
  }, [page, loadData]);

  if (loading && !kbSummary && !agentSummary) {
    return <LoadingState message="Loading AI & knowledge base metrics..." />;
  }

  const totalPages = Math.max(1, Math.ceil((agentLogs.total || 0) / (agentLogs.page_size || 5)));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-[#172B2A]">AI &amp; Knowledge Base</h2>
          <p className="text-xs text-[#64748B]">
            Document-grounded safety knowledge status and assistant usage summary
          </p>
        </div>
        <button
          type="button"
          onClick={() => loadData(page)}
          className="inline-flex items-center gap-1.5 rounded-xl border border-[#E2E8E5] bg-white px-3.5 py-2 text-xs font-semibold text-[#172B2A] hover:bg-[#F7F8F5]"
        >
          <RefreshIcon className="h-3.5 w-3.5 text-[#64748B]" />
          Refresh
        </button>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <SurfaceCard padding="p-5">
          <p className="text-xs font-semibold uppercase tracking-wide text-[#64748B]">
            Indexed Documents
          </p>
          <p className="mt-2 text-2xl font-bold text-[#172B2A]">
            {kbSummary?.document_count ?? "—"}
          </p>
          <p className="mt-1 text-xs text-[#64748B]">Official disaster &amp; first-aid manuals</p>
        </SurfaceCard>

        <SurfaceCard padding="p-5">
          <p className="text-xs font-semibold uppercase tracking-wide text-[#64748B]">
            Knowledge Chunks
          </p>
          <p className="mt-2 text-2xl font-bold text-[#172B2A]">
            {kbSummary?.chunk_count ?? "—"}
          </p>
          <p className="mt-1 text-xs text-[#64748B]">
            Index status: {kbSummary?.index_available ? "Ready" : "Unavailable"}
          </p>
        </SurfaceCard>

        <SurfaceCard padding="p-5">
          <p className="text-xs font-semibold uppercase tracking-wide text-[#64748B]">
            Assistant Runs
          </p>
          <p className="mt-2 text-2xl font-bold text-[#172B2A]">
            {agentSummary?.total_executions ?? "—"}
          </p>
          <p className="mt-1 text-xs text-[#64748B]">Multi-agent &amp; RAG queries logged</p>
        </SurfaceCard>

        <SurfaceCard padding="p-5">
          <p className="text-xs font-semibold uppercase tracking-wide text-[#64748B]">
            Service Status
          </p>
          <div className="mt-2">
            <StatusPill tone={agentSummary?.available ? "success" : "warning"}>
              {agentSummary?.available ? "Operational" : "Degraded / Unavailable"}
            </StatusPill>
          </div>
          <p className="mt-2 text-xs text-[#64748B]">
            Model: {agentSummary?.model_id || "Configured Gemini model"}
          </p>
        </SurfaceCard>
      </div>

      {/* Expandable Technical Execution Logs for Academic Demonstration */}
      <Disclosure
        title="Technical Execution Logs"
        subtitle={`${agentLogs.total || 0} recorded executions`}
        defaultOpen
      >
        {agentLogs.items.length === 0 ? (
          <p className="text-xs text-[#64748B]">No assistant execution logs recorded yet.</p>
        ) : (
          <div className="space-y-2.5">
            {agentLogs.items.map((log) => (
              <div
                key={log.id || log.execution_id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E2E8E5] bg-white px-4 py-3 text-xs"
              >
                <div className="min-w-0 space-y-0.5">
                  <p className="truncate font-semibold text-[#172B2A]">
                    {log.question_preview || log.execution_id}
                  </p>
                  <p className="text-[#64748B]">
                    Agents: {(log.selected_agents || []).join(", ") || "—"} ·{" "}
                    {typeof log.duration_ms === "number" ? `${(log.duration_ms / 1000).toFixed(2)}s` : ""}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <StatusPill tone={log.status === "ok" ? "success" : "warning"}>
                    {log.status}
                  </StatusPill>
                  <span className="text-[#64748B]">
                    {formatTimestampReadable(log.created_at)}
                  </span>
                </div>
              </div>
            ))}

            {totalPages > 1 && (
              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => p - 1)}
                  className="rounded-xl border border-[#E2E8E5] bg-white px-3 py-1 text-xs font-semibold text-[#172B2A] disabled:opacity-50"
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
                  className="rounded-xl border border-[#E2E8E5] bg-white px-3 py-1 text-xs font-semibold text-[#172B2A] disabled:opacity-50"
                >
                  Next
                </button>
              </div>
            )}
          </div>
        )}
      </Disclosure>
    </div>
  );
}

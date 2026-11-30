import { getAssistantStatusMeta } from "../utils/assistant";

export default function AssistantStatus({ statusData, loading }) {
  const meta = getAssistantStatusMeta(loading ? null : statusData);

  return (
    <section
      aria-label="AI Assistant Status"
      className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <span
            className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${meta.badgeClass}`}
          >
            {meta.label}
          </span>
          {statusData && (
            <span className="text-xs text-slate-600">
              Model: <span className="font-mono font-medium">{statusData.gemini_model}</span> &bull;{" "}
              {statusData.indexed_documents} documents ({statusData.total_chunks} chunks)
            </span>
          )}
        </div>

        {statusData?.embedding_model && (
          <span className="text-[11px] text-slate-500">
            Embeddings: <span className="font-mono">{statusData.embedding_model}</span>
          </span>
        )}
      </div>

      {statusData?.detail && !statusData.faiss_ready && (
        <p className="mt-2 text-xs text-rose-700">{statusData.detail}</p>
      )}
    </section>
  );
}

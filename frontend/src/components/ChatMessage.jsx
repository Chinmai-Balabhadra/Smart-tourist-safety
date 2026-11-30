import SourceCitationCard from "./SourceCitationCard";

export default function ChatMessage({ message, onRetry }) {
  const isUser = message.role === "user";

  return (
    <div className={`flex ${isUser ? "justify-end" : "justify-start"}`}>
      <div
        className={`max-w-3xl rounded-2xl px-4 py-3 text-sm shadow-sm ${
          isUser
            ? "bg-teal-700 text-white"
            : message.status === "service_unavailable" || message.status === "rate_limited"
              ? "border border-amber-300 bg-amber-50 text-slate-900"
              : "border border-slate-200 bg-white text-slate-900"
        }`}
      >
        <div className="mb-1 flex flex-wrap items-center justify-between gap-2 text-[11px] opacity-80">
          <span className="font-semibold">
            {isUser ? "You" : "Tourist Safety AI Assistant"}
          </span>
          {!isUser && message.modelId && (
            <span className="font-mono text-[10px]">{message.modelId}</span>
          )}
        </div>

        {!isUser && message.isEmergency && (
          <div className="mb-2 rounded-lg border border-rose-300 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-900">
            Immediate Emergency: Dial 112 in India or use the independent SOS Alert button.
          </div>
        )}

        {!isUser && message.insufficientContext && (
          <div className="mb-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-medium text-amber-900">
            Insufficient Knowledge Base Context — No unsupported claims generated.
          </div>
        )}

        {/* Safe plain-text rendering without dangerouslySetInnerHTML */}
        <p className="whitespace-pre-wrap leading-relaxed">{message.content}</p>

        {!isUser && message.detail && message.status !== "ok" && (
          <p className="mt-2 text-xs text-amber-900">Status detail: {message.detail}</p>
        )}

        {!isUser && Array.isArray(message.citations) && message.citations.length > 0 && (
          <div className="mt-3 space-y-2 border-t border-slate-200 pt-2.5">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              Authoritative Sources ({message.citations.length})
            </p>
            {message.citations.map((cit) => (
              <SourceCitationCard key={`${cit.source_id}-${cit.chunk_id}`} citation={cit} />
            ))}
          </div>
        )}

        {!isUser && message.canRetry && onRetry && (
          <button
            type="button"
            onClick={() => onRetry(message.retryQuestion)}
            className="mt-2.5 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-800 hover:bg-slate-50"
          >
            Retry Question
          </button>
        )}

        {!isUser && message.disclaimer && (
          <p className="mt-2.5 border-t border-slate-100 pt-2 text-[11px] text-slate-500">
            {message.disclaimer}
          </p>
        )}
      </div>
    </div>
  );
}

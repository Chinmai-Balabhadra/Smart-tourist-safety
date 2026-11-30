import { useState } from "react";
import ReactMarkdown from "react-markdown";
import { formatAgentLabel } from "../utils/assistant";
import SourceCitationCard from "./SourceCitationCard";

export function sanitizeMarkdownUrl(url) {
  const raw = String(url || "").trim();
  if (!raw) return "";
  try {
    const parsed = new URL(raw);
    if (parsed.protocol === "http:" || parsed.protocol === "https:") {
      return parsed.href;
    }
    return "";
  } catch {
    return "";
  }
}

const MARKDOWN_COMPONENTS = {
  h1: ({ children }) => <h3 className="mt-2 mb-1 text-sm font-bold">{children}</h3>,
  h2: ({ children }) => <h3 className="mt-2 mb-1 text-sm font-bold">{children}</h3>,
  h3: ({ children }) => <h4 className="mt-2 mb-1 text-sm font-semibold">{children}</h4>,
  p: ({ children }) => <p className="mb-2 last:mb-0 leading-relaxed">{children}</p>,
  ul: ({ children }) => <ul className="mb-2 list-disc space-y-1 pl-5">{children}</ul>,
  ol: ({ children }) => <ol className="mb-2 list-decimal space-y-1 pl-5">{children}</ol>,
  li: ({ children }) => <li className="leading-relaxed">{children}</li>,
  strong: ({ children }) => <strong className="font-semibold">{children}</strong>,
  em: ({ children }) => <em className="italic">{children}</em>,
  a: ({ href, children }) => {
    const safeHref = sanitizeMarkdownUrl(href);
    if (!safeHref) {
      return <span className="underline decoration-dotted">{children}</span>;
    }
    return (
      <a
        href={safeHref}
        target="_blank"
        rel="noopener noreferrer"
        className="font-medium text-teal-700 underline hover:text-teal-900"
      >
        {children}
      </a>
    );
  },
};

export default function ChatMessage({ message, onRetry }) {
  const isUser = message.role === "user";
  const [toolsOpen, setToolsOpen] = useState(false);

  const selectedAgents = Array.isArray(message.selectedAgents) ? message.selectedAgents : [];
  const toolSummaries = Array.isArray(message.toolSummaries) ? message.toolSummaries : [];
  const executedToolCount = toolSummaries.filter((t) => t.status !== "skipped").length;
  const skippedToolCount = toolSummaries.filter((t) => t.status === "skipped").length;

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
            {isUser
              ? "You"
              : message.isAgentResponse
                ? "Multi-Agent Safety Assistant"
                : "Tourist Safety AI Assistant"}
          </span>
          {!isUser && message.modelId && (
            <span className="font-mono text-[10px]">
              {message.modelId}
              {typeof message.durationMs === "number" && message.durationMs > 0
                ? ` • ${(message.durationMs / 1000).toFixed(2)}s`
                : ""}
            </span>
          )}
        </div>

        {!isUser && selectedAgents.length > 0 && (
          <div className="mb-2 flex flex-wrap items-center gap-1.5">
            {selectedAgents.map((ag) => (
              <span
                key={ag}
                className="rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] font-semibold text-indigo-800 ring-1 ring-inset ring-indigo-600/20"
              >
                {formatAgentLabel(ag)}
              </span>
            ))}
            {message.executionId && (
              <span className="font-mono text-[10px] text-slate-400">{message.executionId}</span>
            )}
          </div>
        )}

        {!isUser && message.isEmergency && (
          <div className="mb-2 rounded-lg border border-rose-300 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-900">
            For real emergencies in India, dial 112 immediately. Do not delay contacting emergency
            services to submit a report here &mdash; this application&apos;s SOS feature only
            records an incident within the academic prototype and does not contact police,
            ambulances, fire services, or government responders.
          </div>
        )}

        {!isUser && message.partialResult && (
          <div className="mb-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-medium text-amber-900">
            Partial Result &mdash; Some external providers or tools were unavailable; missing data is not treated as safe.
          </div>
        )}

        {!isUser && message.insufficientContext && (
          <div className="mb-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-medium text-amber-900">
            Insufficient Knowledge Base Context &mdash; No unsupported claims generated.
          </div>
        )}

        {isUser ? (
          <p className="whitespace-pre-wrap leading-relaxed">{message.content}</p>
        ) : (
          <div className="prose-sm max-w-none">
            <ReactMarkdown
              urlTransform={sanitizeMarkdownUrl}
              components={MARKDOWN_COMPONENTS}
            >
              {String(message.content || "")}
            </ReactMarkdown>
          </div>
        )}

        {!isUser && message.detail && message.status !== "ok" && message.status !== "deterministic_112" && (
          <p className="mt-2 text-xs text-amber-900">Status detail: {message.detail}</p>
        )}

        {!isUser && toolSummaries.length > 0 && (
          <div className="mt-3 border-t border-slate-200 pt-2">
            <button
              type="button"
              onClick={() => setToolsOpen((v) => !v)}
              className="text-xs font-semibold text-indigo-700 hover:underline"
            >
              {toolsOpen ? "Hide" : "Show"} Tool Execution Summaries ({executedToolCount} executed
              {skippedToolCount > 0 ? `, ${skippedToolCount} skipped` : ""})
            </button>
            {toolsOpen && (
              <ul className="mt-2 space-y-1.5">
                {toolSummaries.map((t, idx) => (
                  <li
                    key={`${t.tool_name}-${idx}`}
                    className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-700"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono font-semibold text-slate-900">
                        {t.tool_name}{" "}
                        <span className="font-sans font-normal text-slate-500">
                          ({formatAgentLabel(t.agent_name)})
                        </span>
                      </span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                          t.status === "ok"
                            ? "bg-emerald-100 text-emerald-800"
                            : t.status === "unavailable"
                              ? "bg-amber-100 text-amber-800"
                              : t.status === "skipped"
                                ? "bg-slate-200 text-slate-700"
                                : "bg-rose-100 text-rose-800"
                        }`}
                      >
                        {t.status}
                        {t.cached ? " • cached" : ""}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[11px] text-slate-600">{t.summary}</p>
                  </li>
                ))}
              </ul>
            )}
          </div>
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

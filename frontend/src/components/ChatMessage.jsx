import { useState } from "react";
import ReactMarkdown from "react-markdown";
import { formatAgentLabel } from "../utils/assistant";
import { ChevronDownIcon, SparklesIcon } from "./Icons";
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
        className="font-medium text-[#124C46] underline hover:text-[#0E3B36]"
      >
        {children}
      </a>
    );
  },
};

export default function ChatMessage({ message, onRetry }) {
  const isUser = message.role === "user";
  const [sourcesOpen, setSourcesOpen] = useState(false);
  const [howOpen, setHowOpen] = useState(false);

  const selectedAgents = Array.isArray(message.selectedAgents) ? message.selectedAgents : [];
  const toolSummaries = Array.isArray(message.toolSummaries) ? message.toolSummaries : [];
  const citations = Array.isArray(message.citations) ? message.citations : [];
  const hasGenerationDetails =
    !isUser &&
    !message.isWelcome &&
    (selectedAgents.length > 0 ||
      toolSummaries.length > 0 ||
      citations.length > 0 ||
      message.partialResult ||
      message.insufficientContext ||
      message.disclaimer);

  return (
    <div className={`flex ${isUser ? "justify-end" : "justify-start"}`}>
      <div
        className={`max-w-3xl rounded-2xl px-4 py-3.5 text-sm ${
          isUser
            ? "bg-[#124C46] text-white shadow-sm"
            : message.status === "service_unavailable" || message.status === "rate_limited"
              ? "border border-amber-200 bg-amber-50 text-[#172B2A]"
              : "border border-[#E2E8E5] bg-white text-[#172B2A] shadow-[0_1px_2px_rgba(23,43,42,0.03)]"
        }`}
      >
        <div className="mb-1.5 flex items-center gap-2 text-xs">
          {!isUser && <SparklesIcon className="h-3.5 w-3.5 text-[#124C46]" />}
          <span className={`font-semibold ${isUser ? "text-white/90" : "text-[#64748B]"}`}>
            {isUser ? "You" : "Safety Assistant"}
          </span>
        </div>

        {!isUser && message.isEmergency && (
          <div className="mb-3 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-[#C62838]">
            For real emergencies in India, dial <strong>112</strong> immediately. This academic
            prototype does not contact police, ambulance, or emergency services.
          </div>
        )}

        {!isUser && message.partialResult && (
          <div className="mb-3 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2 text-xs font-medium text-[#D97706]">
            Some live data sources were unavailable. Missing information is not treated as safe.
          </div>
        )}

        {!isUser && message.insufficientContext && (
          <div className="mb-3 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2 text-xs font-medium text-[#D97706]">
            Limited safety guide coverage for this question — showing only verified information.
          </div>
        )}

        {isUser ? (
          <p className="whitespace-pre-wrap leading-relaxed">{message.content}</p>
        ) : (
          <div className="prose-sm max-w-none leading-relaxed">
            <ReactMarkdown
              urlTransform={sanitizeMarkdownUrl}
              components={MARKDOWN_COMPONENTS}
            >
              {String(message.content || "")}
            </ReactMarkdown>
          </div>
        )}

        {!isUser && message.detail && message.status !== "ok" && message.status !== "deterministic_112" && (
          <p className="mt-2 text-xs text-[#D97706]">{message.detail}</p>
        )}

        {!isUser && message.canRetry && onRetry && (
          <button
            type="button"
            onClick={() => onRetry(message.retryQuestion)}
            className="mt-3 rounded-xl border border-[#E2E8E5] bg-white px-3 py-1.5 text-xs font-semibold text-[#172B2A] hover:bg-[#F7F8F5]"
          >
            Try Again
          </button>
        )}

        {/* Expandable Source References */}
        {!isUser && citations.length > 0 && (
          <div className="mt-3 border-t border-[#E2E8E5] pt-2.5">
            <button
              type="button"
              onClick={() => setSourcesOpen((v) => !v)}
              aria-expanded={sourcesOpen}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#124C46] hover:underline"
            >
              <span>
                {sourcesOpen ? "Hide" : "View"} source references ({citations.length})
              </span>
              <ChevronDownIcon
                className={`h-3.5 w-3.5 transition-transform ${sourcesOpen ? "rotate-180" : ""}`}
              />
            </button>
            {sourcesOpen && (
              <div className="mt-2.5 space-y-2">
                {citations.map((cit) => (
                  <SourceCitationCard key={`${cit.source_id}-${cit.chunk_id}`} citation={cit} />
                ))}
              </div>
            )}
          </div>
        )}

        {/* Expandable "How this answer was generated" */}
        {hasGenerationDetails && (
          <div className="mt-2.5 border-t border-[#E2E8E5] pt-2">
            <button
              type="button"
              onClick={() => setHowOpen((v) => !v)}
              aria-expanded={howOpen}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[#64748B] hover:text-[#172B2A]"
            >
              <span>How this answer was generated</span>
              <ChevronDownIcon
                className={`h-3.5 w-3.5 transition-transform ${howOpen ? "rotate-180" : ""}`}
              />
            </button>

            {howOpen && (
              <div className="mt-2.5 space-y-2.5 rounded-xl bg-[#F7F8F5] p-3 text-xs text-[#64748B]">
                <div>
                  <span className="font-semibold text-[#172B2A]">Knowledge sources retrieved: </span>
                  {citations.length > 0
                    ? `${citations.length} official safety document excerpt(s)`
                    : "None"}
                </div>

                {selectedAgents.length > 0 && (
                  <div>
                    <span className="font-semibold text-[#172B2A]">Assistants involved: </span>
                    {selectedAgents.map(formatAgentLabel).join(", ")}
                  </div>
                )}

                {toolSummaries.length > 0 && (
                  <div>
                    <p className="font-semibold text-[#172B2A]">Live checks &amp; tools used:</p>
                    <ul className="mt-1 space-y-1">
                      {toolSummaries.map((t, idx) => (
                        <li key={`${t.tool_name}-${idx}`} className="flex items-start justify-between gap-2">
                          <span>
                            {t.tool_name.replace(/_/g, " ")} — {t.summary}
                          </span>
                          <span className="shrink-0 font-semibold capitalize text-[#124C46]">
                            {t.status}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                <div>
                  <span className="font-semibold text-[#172B2A]">Data availability: </span>
                  {message.partialResult
                    ? "Partial — some live tools were unavailable."
                    : message.insufficientContext
                      ? "Limited matching guidance in safety documents."
                      : "All requested sources responded normally."}
                </div>

                {message.disclaimer && (
                  <p className="border-t border-[#E2E8E5] pt-2 text-[11px] text-[#64748B]">
                    {message.disclaimer}
                  </p>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

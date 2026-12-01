import { useEffect, useRef, useState } from "react";
import ChatInput from "../components/ChatInput";
import ChatMessage from "../components/ChatMessage";
import { ChevronDownIcon, MapPinIcon, RefreshIcon, SparklesIcon } from "../components/Icons";
import { StatusPill, SurfaceCard } from "../components/ui/Primitives";
import { useLocationContext } from "../context/LocationContext";
import {
  extractErrorMessage,
  fetchAgentsStatus,
  fetchAssistantStatus,
  sendAgentChat,
  sendAssistantChat,
} from "../services/api";
import { buildBoundedHistory, validateChatQuestion } from "../utils/assistant";
import { DEMO_DESTINATIONS } from "../utils/geolocation";

const SUGGESTED_QUESTIONS = [
  "What safety precautions should I take here?",
  "Find hospitals near my location.",
  "What should I do during a landslide?",
  "Check the weather and safety conditions.",
  "What should I do during an emergency?",
  "What is the status of my incident report?",
];

const WELCOME_MESSAGE = {
  id: "welcome",
  role: "assistant",
  isWelcome: true,
  status: "ok",
  content:
    "Hello! I am your **Smart Tourist Safety Assistant**. Ask me about local weather and safety conditions, nearby hospitals or police stations, disaster preparedness, or your submitted reports.",
  disclaimer:
    "Academic Prototype: Informational guidance only. For real emergencies in India, dial 112.",
};

export default function TouristAssistantPage() {
  const [mode, setMode] = useState("agent");
  const [statusData, setStatusData] = useState(null);
  const [agentStatusData, setAgentStatusData] = useState(null);
  const [demoPickerOpen, setDemoPickerOpen] = useState(false);

  const {
    locationCtx,
    gpsLoading,
    gpsError,
    selectSimulationPreset,
    requestConsentedGps,
    clearLocation,
  } = useLocationContext();

  const [messages, setMessages] = useState([WELCOME_MESSAGE]);
  const [inputValue, setInputValue] = useState("");
  const [validationError, setValidationError] = useState("");
  const [sending, setSending] = useState(false);
  const inFlightRef = useRef(false);
  const messagesEndRef = useRef(null);

  useEffect(() => {
    let active = true;
    Promise.all([fetchAssistantStatus(), fetchAgentsStatus()]).then(([ragRes, agRes]) => {
      if (!active) return;
      if (ragRes.ok && ragRes.data) setStatusData(ragRes.data);
      if (agRes.ok && agRes.data) setAgentStatusData(agRes.data);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, sending]);

  const handleSubmitQuestion = async (overrideQuestion) => {
    if (inFlightRef.current) return;

    const raw = typeof overrideQuestion === "string" ? overrideQuestion : inputValue;
    const check = validateChatQuestion(raw);
    if (!check.valid) {
      setValidationError(check.error);
      return;
    }

    setValidationError("");
    inFlightRef.current = true;
    setSending(true);
    if (typeof overrideQuestion !== "string") {
      setInputValue("");
    }

    const userMsg = {
      id: `user-${Date.now()}`,
      role: "user",
      content: check.cleaned,
    };
    const historyPayload = buildBoundedHistory(messages, 4);
    setMessages((prev) => [...prev, userMsg]);

    if (mode === "agent") {
      const res = await sendAgentChat({
        question: check.cleaned,
        history: historyPayload,
        location_context: locationCtx,
      });
      if (res.ok && res.data) {
        const d = res.data;
        setMessages((prev) => [
          ...prev,
          {
            id: `agent-${Date.now()}`,
            role: "assistant",
            isAgentResponse: true,
            executionId: d.execution_id,
            content: d.answer,
            status: d.status,
            selectedAgents: d.selected_agents || [],
            toolSummaries: d.tool_summaries || [],
            partialResult: Boolean(d.partial_result),
            isEmergency: Boolean(d.is_emergency),
            citations: d.citations || [],
            modelId: d.model_id,
            durationMs: d.duration_ms,
            disclaimer: d.academic_disclaimer,
            detail: d.detail,
            canRetry: d.status === "service_unavailable" || d.status === "rate_limited",
            retryQuestion: check.cleaned,
          },
        ]);
      } else {
        const errMsg = extractErrorMessage(
          res,
          "Could not reach the Safety Assistant. Please try again.",
        );
        setMessages((prev) => [
          ...prev,
          {
            id: `agent-err-${Date.now()}`,
            role: "assistant",
            isAgentResponse: true,
            content: errMsg,
            status: "service_unavailable",
            canRetry: true,
            retryQuestion: check.cleaned,
            disclaimer: WELCOME_MESSAGE.disclaimer,
          },
        ]);
      }
    } else {
      const res = await sendAssistantChat({
        question: check.cleaned,
        history: historyPayload,
      });

      if (res.ok && res.data) {
        const d = res.data;
        setMessages((prev) => [
          ...prev,
          {
            id: `assistant-${Date.now()}`,
            role: "assistant",
            content: d.answer,
            status: d.status,
            insufficientContext: Boolean(d.insufficient_context),
            isEmergency: Boolean(d.is_emergency),
            citations: d.citations || [],
            modelId: d.model_id,
            disclaimer: d.academic_disclaimer,
            detail: d.detail,
            canRetry: d.status === "service_unavailable" || d.status === "rate_limited",
            retryQuestion: check.cleaned,
          },
        ]);
      } else {
        const errMsg = extractErrorMessage(
          res,
          "Could not reach the Safety Assistant. Please try again.",
        );
        setMessages((prev) => [
          ...prev,
          {
            id: `assistant-err-${Date.now()}`,
            role: "assistant",
            content: errMsg,
            status: "service_unavailable",
            canRetry: true,
            retryQuestion: check.cleaned,
            disclaimer: WELCOME_MESSAGE.disclaimer,
          },
        ]);
      }
    }

    inFlightRef.current = false;
    setSending(false);
  };

  const handleClearConversation = () => {
    if (sending) return;
    setMessages([WELCOME_MESSAGE]);
    setValidationError("");
  };

  const isServiceReady =
    mode === "agent"
      ? agentStatusData?.available !== false
      : statusData?.available !== false;

  return (
    <div className="space-y-4">
      {/* Compact Context & Mode Bar */}
      <SurfaceCard padding="p-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-2">
            <MapPinIcon className="h-4 w-4 text-[#124C46]" />
            {locationCtx ? (
              <>
                <span className="text-xs font-semibold text-[#172B2A]">
                  {locationCtx.destination_label}
                </span>
                <StatusPill tone={locationCtx.is_demo ? "warning" : "success"}>
                  {locationCtx.is_demo ? "Simulated" : "Live GPS"}
                </StatusPill>
                <button
                  type="button"
                  onClick={clearLocation}
                  className="text-xs font-medium text-[#64748B] hover:text-[#172B2A]"
                >
                  Clear
                </button>
              </>
            ) : (
              <span className="text-xs text-[#64748B]">
                No location attached — share location for local weather &amp; nearby help answers
              </span>
            )}
            {gpsError && <span className="text-xs text-[#C62838]">{gpsError}</span>}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={requestConsentedGps}
              disabled={gpsLoading}
              className="rounded-xl bg-[#E6EEE9] px-3 py-1.5 text-xs font-semibold text-[#124C46] hover:bg-[#d5e5dc] disabled:opacity-60"
            >
              {gpsLoading ? "Locating..." : "Use Current Location"}
            </button>

            <button
              type="button"
              onClick={() => setDemoPickerOpen((v) => !v)}
              className="inline-flex items-center gap-1 rounded-xl border border-[#E2E8E5] bg-white px-3 py-1.5 text-xs font-semibold text-[#172B2A] hover:bg-[#F7F8F5]"
            >
              Demo Location
              <ChevronDownIcon
                className={`h-3.5 w-3.5 text-[#64748B] transition-transform ${
                  demoPickerOpen ? "rotate-180" : ""
                }`}
              />
            </button>

            <div className="inline-flex rounded-xl bg-[#F7F8F5] p-0.5 border border-[#E2E8E5]">
              <button
                type="button"
                onClick={() => setMode("agent")}
                className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                  mode === "agent"
                    ? "bg-white text-[#124C46] shadow-sm"
                    : "text-[#64748B] hover:text-[#172B2A]"
                }`}
              >
                Smart Assistant
              </button>
              <button
                type="button"
                onClick={() => setMode("rag")}
                className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                  mode === "rag"
                    ? "bg-white text-[#124C46] shadow-sm"
                    : "text-[#64748B] hover:text-[#172B2A]"
                }`}
              >
                Safety Guides Only
              </button>
            </div>

            <button
              type="button"
              onClick={handleClearConversation}
              disabled={sending || messages.length <= 1}
              aria-label="Reset conversation"
              className="inline-flex items-center gap-1 rounded-xl border border-[#E2E8E5] bg-white px-3 py-1.5 text-xs font-semibold text-[#64748B] hover:text-[#172B2A] disabled:opacity-40"
            >
              <RefreshIcon className="h-3.5 w-3.5" />
              New Chat
            </button>
          </div>
        </div>

        {demoPickerOpen && (
          <div className="mt-3 flex flex-wrap gap-2 border-t border-[#E2E8E5] pt-3">
            {DEMO_DESTINATIONS.map((dest) => (
              <button
                key={dest.id}
                type="button"
                onClick={() => {
                  selectSimulationPreset(dest, "insideCircle");
                  setDemoPickerOpen(false);
                }}
                className="rounded-xl border border-[#E2E8E5] bg-[#F7F8F5] px-3 py-1.5 text-xs font-semibold text-[#172B2A] hover:bg-[#E6EEE9]"
              >
                {dest.label.replace(" (Demo)", "")}
              </button>
            ))}
          </div>
        )}
      </SurfaceCard>

      {!isServiceReady && (
        <div
          role="status"
          className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-[#D97706]"
        >
          The AI assistant service is currently unavailable. For real emergencies in India, dial{" "}
          <strong>112</strong>.
        </div>
      )}

      {/* Conversational Chat Area */}
      <SurfaceCard padding="p-0 overflow-hidden">
        <div className="flex h-[460px] flex-col justify-between sm:h-[540px]">
          <div className="flex-1 space-y-4 overflow-y-auto bg-[#F7F8F5]/50 p-4 sm:p-6">
            {messages.map((msg) => (
              <ChatMessage
                key={msg.id}
                message={msg}
                onRetry={(q) => handleSubmitQuestion(q)}
              />
            ))}

            {sending && (
              <div className="flex justify-start">
                <div className="inline-flex items-center gap-2 rounded-2xl border border-[#E2E8E5] bg-white px-4 py-3 text-xs font-medium text-[#64748B]">
                  <SparklesIcon className="h-4 w-4 animate-pulse text-[#124C46]" />
                  Checking safety information...
                </div>
              </div>
            )}
            <div ref={messagesEndRef} />
          </div>

          {/* Suggested Questions & Input */}
          <div className="border-t border-[#E2E8E5] bg-white p-4">
            <div className="mb-3 flex flex-wrap gap-1.5">
              {SUGGESTED_QUESTIONS.map((q) => (
                <button
                  key={q}
                  type="button"
                  disabled={sending}
                  onClick={() => handleSubmitQuestion(q)}
                  className="rounded-full border border-[#E2E8E5] bg-[#F7F8F5] px-3 py-1 text-xs font-medium text-[#172B2A] transition hover:border-[#124C46] hover:bg-[#E6EEE9] disabled:opacity-50"
                >
                  {q}
                </button>
              ))}
            </div>

            <ChatInput
              value={inputValue}
              onChange={setInputValue}
              onSubmit={() => handleSubmitQuestion()}
              loading={sending}
              validationError={validationError}
            />
          </div>
        </div>
      </SurfaceCard>
    </div>
  );
}

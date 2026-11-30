import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import AssistantStatus from "../components/AssistantStatus";
import ChatInput from "../components/ChatInput";
import ChatMessage from "../components/ChatMessage";
import {
  extractErrorMessage,
  fetchAgentsStatus,
  fetchAssistantStatus,
  fetchCurrentLocationSession,
  sendAgentChat,
  sendAssistantChat,
} from "../services/api";
import {
  AGENT_STARTER_QUESTIONS,
  ASSISTANT_MODES,
  buildBoundedHistory,
  STARTER_SAFETY_QUESTIONS,
  validateChatQuestion,
} from "../utils/assistant";
import { DEMO_DESTINATIONS } from "../utils/geolocation";

const WELCOME_MESSAGE = {
  id: "welcome",
  role: "assistant",
  isWelcome: true,
  status: "ok",
  content:
    "Hello! Choose **Knowledge Assistant (Module 7 RAG)** for document-grounded disaster & first-aid Q&A, or **Agentic Assistant (Module 8 Multi-Agent)** to coordinate Safety, Knowledge, and Incident Support agents using read-only weather, geofence, risk, facility, and incident tools.",
  disclaimer:
    "Academic Prototype Notice: Informational guidance only — not a substitute for professional medical advice or official emergency responders. For real emergencies in India, dial 112.",
};

const ASSISTANT_LOCATION_STORAGE_KEY = "sts_assistant_location_ctx";

function readStoredLocationCtx() {
  try {
    const raw = sessionStorage.getItem(ASSISTANT_LOCATION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (
      parsed &&
      typeof parsed.latitude === "number" &&
      typeof parsed.longitude === "number" &&
      (parsed.location_source === "simulation" ||
        (parsed.location_source === "live_gps" && parsed.location_consent_given === true))
    ) {
      return parsed;
    }
  } catch {
    // ignore invalid stored state
  }
  return null;
}

function writeStoredLocationCtx(ctx) {
  try {
    if (ctx) {
      sessionStorage.setItem(ASSISTANT_LOCATION_STORAGE_KEY, JSON.stringify(ctx));
    } else {
      sessionStorage.removeItem(ASSISTANT_LOCATION_STORAGE_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

export default function TouristAssistantPage() {
  const [mode, setMode] = useState("rag");
  const [statusData, setStatusData] = useState(null);
  const [agentStatusData, setAgentStatusData] = useState(null);
  const [statusLoading, setStatusLoading] = useState(true);
  const [locationCtx, setLocationCtx] = useState(() => readStoredLocationCtx());
  const [gpsLoading, setGpsLoading] = useState(false);
  const [gpsError, setGpsError] = useState("");
  const [messages, setMessages] = useState([WELCOME_MESSAGE]);
  const [inputValue, setInputValue] = useState("");
  const [validationError, setValidationError] = useState("");
  const [sending, setSending] = useState(false);
  const inFlightRef = useRef(false);
  const messagesEndRef = useRef(null);

  useEffect(() => {
    let active = true;
    Promise.all([
      fetchAssistantStatus(),
      fetchAgentsStatus(),
      fetchCurrentLocationSession(),
    ]).then(([ragRes, agRes, sessRes]) => {
      if (!active) return;
      if (ragRes.ok && ragRes.data) setStatusData(ragRes.data);
      if (agRes.ok && agRes.data) setAgentStatusData(agRes.data);
      if (sessRes.ok && sessRes.data?.session) {
        const s = sessRes.data.session;
        if (typeof s.latest_latitude === "number" && typeof s.latest_longitude === "number") {
          const nextCtx = {
            latitude: s.latest_latitude,
            longitude: s.latest_longitude,
            location_source: s.mode === "simulation" ? "simulation" : "live_gps",
            location_consent_given: Boolean(s.consent_given || s.mode === "simulation"),
            destination_label:
              s.mode === "simulation" ? "Active Simulation Session" : "Consented Active GPS Session",
            is_demo: s.mode === "simulation",
          };
          setLocationCtx((prev) => prev || nextCtx);
        }
      }
      setStatusLoading(false);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, sending]);

  const handleSelectSimulation = (dest) => {
    setGpsError("");
    const preset = dest.presets?.insideCircle || {
      latitude: dest.center[0],
      longitude: dest.center[1],
      label: dest.label,
    };
    const nextCtx = {
      latitude: preset.latitude,
      longitude: preset.longitude,
      location_source: "simulation",
      location_consent_given: true,
      destination_label: `${dest.label} — ${preset.label}`,
      is_demo: true,
    };
    setLocationCtx(nextCtx);
    writeStoredLocationCtx(nextCtx);
  };

  const handleCaptureBrowserGps = () => {
    setGpsError("");
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setGpsError("Browser geolocation unavailable. Select a simulation preset instead.");
      return;
    }
    setGpsLoading(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGpsLoading(false);
        const nextCtx = {
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
          location_source: "live_gps",
          location_consent_given: true,
          destination_label: "Consented Browser GPS",
          is_demo: false,
        };
        setLocationCtx(nextCtx);
        writeStoredLocationCtx(nextCtx);
      },
      (err) => {
        setGpsLoading(false);
        setGpsError(err?.message || "GPS permission denied or unavailable.");
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 10000 },
    );
  };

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
          "Could not reach the Multi-Agent Safety Assistant. Please try again.",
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
          "Could not reach the AI Safety Assistant. Please try again.",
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

  const starterList = mode === "agent" ? AGENT_STARTER_QUESTIONS : STARTER_SAFETY_QUESTIONS;

  return (
    <main className="mx-auto max-w-5xl space-y-5 px-4 py-8 sm:px-6 lg:px-8">
      <header className="flex flex-wrap items-start justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div>
          <span className="inline-flex rounded-full bg-teal-50 px-3 py-1 text-xs font-semibold text-teal-800 ring-1 ring-inset ring-teal-600/20">
            {mode === "agent"
              ? "Module 8 — LangGraph ReAct Multi-Agent System"
              : "Module 7 — Gemini AI + FAISS RAG Assistant"}
          </span>
          <h1 className="mt-2 text-2xl font-bold text-slate-900">
            Tourist Safety AI Assistant
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            {mode === "agent"
              ? "Supervisor coordinates Safety, Knowledge, and Incident Support agents with read-only tools. Independent of SOS emergency reporting."
              : "Grounded answers with source citations from verified Indian disaster preparedness, weather advisory, and first-aid documents."}
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Link
            to="/tourist/safety"
            className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            Safety &amp; Weather
          </Link>
          <button
            type="button"
            onClick={handleClearConversation}
            disabled={sending || messages.length <= 1}
            className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Clear Conversation
          </button>
        </div>
      </header>

      <section
        aria-label="Assistant Mode Selector"
        className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm"
      >
        <div className="flex flex-wrap gap-2">
          {ASSISTANT_MODES.map((m) => (
            <button
              key={m.value}
              type="button"
              disabled={sending}
              onClick={() => setMode(m.value)}
              className={`rounded-lg px-3.5 py-2 text-xs font-semibold transition ${
                mode === m.value
                  ? "bg-slate-900 text-white"
                  : "border border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>

        {mode === "agent" && agentStatusData && (
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span
              className={`rounded-full px-2.5 py-0.5 font-semibold ${
                agentStatusData.langgraph_ready && agentStatusData.gemini_configured
                  ? "bg-emerald-50 text-emerald-800"
                  : "bg-amber-50 text-amber-800"
              }`}
            >
              Agents: {agentStatusData.langgraph_ready ? "LangGraph Ready" : "Unavailable"}
            </span>
            <span className="text-slate-500">
              Max {agentStatusData.limits?.max_tool_calls ?? 6} tools/req
            </span>
          </div>
        )}
      </section>

      <AssistantStatus statusData={statusData} loading={statusLoading} />

      {mode === "agent" && (
        <section
          aria-label="Authorized Location Context"
          className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Authorized Location Context (For Weather, Geofence, Risk &amp; Facilities Tools)
              </p>
              <p className="mt-1 text-xs text-slate-700">
                {locationCtx ? (
                  <>
                    <span className="font-semibold">{locationCtx.destination_label}</span>{" "}
                    <span
                      className={`ml-1 rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${
                        locationCtx.is_demo
                          ? "bg-amber-100 text-amber-900"
                          : "bg-emerald-100 text-emerald-900"
                      }`}
                    >
                      {locationCtx.is_demo ? "SIMULATION" : "CONSENTED LIVE GPS"}
                    </span>
                  </>
                ) : (
                  "No location selected (tools will ask for a simulation preset or consented GPS when needed)."
                )}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {DEMO_DESTINATIONS.slice(0, 3).map((d) => (
                <button
                  key={d.id}
                  type="button"
                  onClick={() => handleSelectSimulation(d)}
                  className="rounded-md border border-slate-300 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
                >
                  Sim: {d.label.split(",")[0]}
                </button>
              ))}
              <button
                type="button"
                disabled={gpsLoading}
                onClick={handleCaptureBrowserGps}
                className="rounded-md bg-teal-700 px-2.5 py-1 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-60"
              >
                {gpsLoading ? "Locating..." : "Use Live GPS"}
              </button>
              {locationCtx && (
                <button
                  type="button"
                  onClick={() => {
                    setLocationCtx(null);
                    writeStoredLocationCtx(null);
                  }}
                  className="rounded-md border border-slate-300 px-2.5 py-1 text-xs text-slate-600 hover:bg-slate-50"
                >
                  Clear Location
                </button>
              )}
            </div>
          </div>
          {gpsError && <p className="mt-2 text-xs text-rose-700">{gpsError}</p>}
        </section>
      )}

      <section
        aria-label="Starter safety questions"
        className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm"
      >
        <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
          {mode === "agent" ? "Multi-Agent Demonstration Prompts" : "Starter Safety Questions"}
        </p>
        <div className="mt-2.5 flex flex-wrap gap-2">
          {starterList.map((q) => (
            <button
              key={q}
              type="button"
              disabled={sending}
              onClick={() => handleSubmitQuestion(q)}
              className="rounded-full border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:border-teal-600 hover:bg-teal-50 hover:text-teal-900 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {q}
            </button>
          ))}
        </div>
      </section>

      <section
        aria-label="Conversation"
        className="flex flex-col rounded-2xl border border-slate-200 bg-slate-50 shadow-sm"
      >
        <div className="max-h-[34rem] space-y-4 overflow-y-auto p-4 sm:p-6">
          {messages.map((msg) => (
            <ChatMessage
              key={msg.id}
              message={msg}
              onRetry={(q) => handleSubmitQuestion(q)}
            />
          ))}

          {sending && (
            <div className="flex justify-start">
              <div className="rounded-2xl border border-slate-200 bg-white px-4 py-3 text-xs font-medium text-slate-600 shadow-sm">
                {mode === "agent"
                  ? "Coordinating Supervisor & specialized agents..."
                  : "Retrieving authoritative safety excerpts and generating grounded response..."}
              </div>
            </div>
          )}
          <div ref={messagesEndRef} />
        </div>

        <div className="rounded-b-2xl border-t border-slate-200 bg-white p-4 sm:p-5">
          <ChatInput
            value={inputValue}
            onChange={setInputValue}
            onSubmit={() => handleSubmitQuestion()}
            loading={sending}
            validationError={validationError}
          />
        </div>
      </section>
    </main>
  );
}

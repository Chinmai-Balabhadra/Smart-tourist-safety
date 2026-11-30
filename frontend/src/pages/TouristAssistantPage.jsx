import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import AssistantStatus from "../components/AssistantStatus";
import ChatInput from "../components/ChatInput";
import ChatMessage from "../components/ChatMessage";
import {
  extractErrorMessage,
  fetchAssistantStatus,
  sendAssistantChat,
} from "../services/api";
import {
  buildBoundedHistory,
  STARTER_SAFETY_QUESTIONS,
  validateChatQuestion,
} from "../utils/assistant";

const WELCOME_MESSAGE = {
  id: "welcome",
  role: "assistant",
  isWelcome: true,
  status: "ok",
  content:
    "Hello! I am the Smart Tourist Safety AI Assistant powered by Gemini and a local FAISS knowledge base of verified Indian disaster management (NDMA), weather (IMD), and first-aid (Indian Red Cross Society) documents.\n\nAsk a general tourist safety, disaster preparedness, or first-aid question below, or pick a starter prompt.",
  disclaimer:
    "Academic Prototype Notice: Informational guidance only — not a substitute for professional medical advice or official emergency responders. For real emergencies in India, dial 112.",
};

export default function TouristAssistantPage() {
  const [statusData, setStatusData] = useState(null);
  const [statusLoading, setStatusLoading] = useState(true);
  const [messages, setMessages] = useState([WELCOME_MESSAGE]);
  const [inputValue, setInputValue] = useState("");
  const [validationError, setValidationError] = useState("");
  const [sending, setSending] = useState(false);
  const inFlightRef = useRef(false);
  const messagesEndRef = useRef(null);

  useEffect(() => {
    let active = true;
    fetchAssistantStatus().then((res) => {
      if (!active) return;
      if (res.ok && res.data) {
        setStatusData(res.data);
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

    inFlightRef.current = false;
    setSending(false);
  };

  const handleClearConversation = () => {
    if (sending) return;
    setMessages([WELCOME_MESSAGE]);
    setValidationError("");
  };

  return (
    <main className="mx-auto max-w-5xl space-y-5 px-4 py-8 sm:px-6 lg:px-8">
      <header className="flex flex-wrap items-start justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div>
          <span className="inline-flex rounded-full bg-teal-50 px-3 py-1 text-xs font-semibold text-teal-800 ring-1 ring-inset ring-teal-600/20">
            Module 7 &mdash; Gemini AI + FAISS RAG Assistant
          </span>
          <h1 className="mt-2 text-2xl font-bold text-slate-900">
            Tourist Safety AI Assistant
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Grounded answers with source citations from verified Indian disaster preparedness,
            weather advisory, and first-aid documents. Independent of SOS emergency reporting.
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

      <AssistantStatus statusData={statusData} loading={statusLoading} />

      <section
        aria-label="Starter safety questions"
        className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm"
      >
        <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
          Starter Safety Questions
        </p>
        <div className="mt-2.5 flex flex-wrap gap-2">
          {STARTER_SAFETY_QUESTIONS.map((q) => (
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
                Retrieving authoritative safety excerpts and generating grounded response...
              </div>
            </div>
          )}
          <div ref={messagesEndRef} />
        </div>

        <div className="border-t border-slate-200 bg-white p-4 sm:p-5 rounded-b-2xl">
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

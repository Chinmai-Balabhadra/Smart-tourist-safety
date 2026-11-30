import { MAX_CHAT_QUESTION_CHARS } from "../utils/assistant";

export default function ChatInput({
  value,
  onChange,
  onSubmit,
  loading,
  validationError,
}) {
  const handleKeyDown = (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      if (!loading) {
        onSubmit();
      }
    }
  };

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (!loading) onSubmit();
      }}
      className="space-y-2"
    >
      <label htmlFor="assistant-question-input" className="sr-only">
        Ask a tourist safety question
      </label>
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
        <textarea
          id="assistant-question-input"
          rows={2}
          maxLength={MAX_CHAT_QUESTION_CHARS}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={handleKeyDown}
          disabled={loading}
          placeholder="Ask about landslides, floods, earthquakes, cold waves, first aid, or India 112 helpline..."
          className="w-full resize-y rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-500/20 disabled:bg-slate-50"
        />
        <button
          type="submit"
          disabled={loading || !value.trim()}
          className="shrink-0 rounded-xl bg-teal-700 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-teal-800 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {loading ? "Thinking..." : "Send"}
        </button>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="text-rose-700">{validationError || ""}</span>
        <span className="text-slate-400">
          {value.length}/{MAX_CHAT_QUESTION_CHARS} &bull; Press Enter to send, Shift+Enter for new line
        </span>
      </div>
    </form>
  );
}

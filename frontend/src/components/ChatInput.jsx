import { MAX_CHAT_QUESTION_CHARS } from "../utils/assistant";
import { SendIcon } from "./Icons";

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
      <div className="flex items-end gap-2.5">
        <textarea
          id="assistant-question-input"
          rows={2}
          maxLength={MAX_CHAT_QUESTION_CHARS}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={handleKeyDown}
          disabled={loading}
          placeholder="Ask about local safety, weather, nearby hospitals, or emergency guidance..."
          className="w-full resize-none rounded-2xl border border-[#E2E8E5] bg-[#F7F8F5] px-4 py-3 text-sm text-[#172B2A] placeholder:text-[#64748B] focus:border-[#124C46] focus:bg-white focus:outline-none disabled:opacity-60"
        />
        <button
          type="submit"
          disabled={loading || !value.trim()}
          aria-label={loading ? "Sending question" : "Send question"}
          className="inline-flex h-[46px] shrink-0 items-center gap-2 rounded-2xl bg-[#124C46] px-5 text-sm font-semibold text-white transition hover:bg-[#0E3B36] disabled:cursor-not-allowed disabled:opacity-50"
        >
          <SendIcon className="h-4 w-4" />
          <span className="hidden sm:inline">{loading ? "Thinking..." : "Send"}</span>
        </button>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-xs">
        <span className="text-[#C62838]">{validationError || ""}</span>
        <span className="text-[#64748B]">
          {value.length}/{MAX_CHAT_QUESTION_CHARS} · Enter to send
        </span>
      </div>
    </form>
  );
}

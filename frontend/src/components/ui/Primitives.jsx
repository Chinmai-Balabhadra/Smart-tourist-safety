import { useState } from "react";
import { ChevronDownIcon } from "../Icons";

export function SurfaceCard({ children, className = "", padding = "p-5 sm:p-6" }) {
  return (
    <section
      className={`rounded-2xl border border-[#E2E8E5] bg-white shadow-[0_1px_3px_rgba(23,43,42,0.04)] ${padding} ${className}`}
    >
      {children}
    </section>
  );
}

const TONE_CLASSES = {
  neutral: "bg-[#F7F8F5] text-[#172B2A] border-[#E2E8E5]",
  primary: "bg-[#E6EEE9] text-[#124C46] border-[#C5DAD0]",
  success: "bg-emerald-50 text-[#15803D] border-emerald-200",
  warning: "bg-amber-50 text-[#B45309] border-amber-200",
  emergency: "bg-rose-50 text-[#C62838] border-rose-200",
};

export function StatusPill({ children, tone = "neutral", className = "" }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
        TONE_CLASSES[tone] || TONE_CLASSES.neutral
      } ${className}`}
    >
      {children}
    </span>
  );
}

export function Disclosure({
  title,
  subtitle = "",
  defaultOpen = false,
  children,
  className = "",
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className={`rounded-xl border border-[#E2E8E5] bg-[#F7F8F5]/70 ${className}`}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left text-sm font-semibold text-[#172B2A] hover:bg-[#E6EEE9]/50 rounded-xl transition"
      >
        <div>
          <span>{title}</span>
          {subtitle && <span className="ml-2 text-xs font-normal text-[#64748B]">{subtitle}</span>}
        </div>
        <ChevronDownIcon
          className={`h-4 w-4 shrink-0 text-[#64748B] transition-transform ${
            open ? "rotate-180" : ""
          }`}
        />
      </button>
      {open && <div className="border-t border-[#E2E8E5] px-4 py-3.5 text-sm">{children}</div>}
    </div>
  );
}

export function EmptyState({ icon: Icon, title, description, action = null }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-[#E2E8E5] bg-white px-6 py-10 text-center">
      {Icon && (
        <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-full bg-[#E6EEE9] text-[#124C46]">
          <Icon className="h-5 w-5" />
        </div>
      )}
      <h3 className="text-sm font-semibold text-[#172B2A]">{title}</h3>
      {description && <p className="mt-1 max-w-md text-xs text-[#64748B]">{description}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

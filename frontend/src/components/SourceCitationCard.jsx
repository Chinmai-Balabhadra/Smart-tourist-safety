export default function SourceCitationCard({ citation }) {
  if (!citation) return null;

  return (
    <div className="rounded-xl border border-[#E2E8E5] bg-[#F7F8F5] p-3 text-xs text-[#172B2A]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="rounded-md bg-[#124C46] px-1.5 py-0.5 font-mono text-[11px] font-bold text-white">
            [{citation.source_id}]
          </span>
          <span className="font-semibold text-[#172B2A]">{citation.title}</span>
          {citation.page_number !== null && citation.page_number !== undefined && (
            <span className="rounded bg-white px-1.5 py-0.5 text-[11px] text-[#64748B] border border-[#E2E8E5]">
              {citation.page_end > citation.page_number ? "Pages" : "Page"} {citation.page_number}
              {citation.page_end > citation.page_number && `-${citation.page_end}`}
            </span>
          )}
        </div>
        {citation.source_url && (
          <a
            href={citation.source_url}
            target="_blank"
            rel="noopener noreferrer"
            className="font-semibold text-[#124C46] hover:underline"
          >
            Official Source &rarr;
          </a>
        )}
      </div>

      <p className="mt-1 text-[11px] text-[#64748B]">Publisher: {citation.publisher}</p>
      {citation.section_title && (
        <p className="mt-1 text-[11px] text-[#64748B]">Section: {citation.section_title}</p>
      )}

      {citation.excerpt && (
        <p className="mt-1.5 line-clamp-3 border-l-2 border-[#C5DAD0] pl-2.5 text-[11px] text-[#64748B]">
          {citation.excerpt}
        </p>
      )}
    </div>
  );
}

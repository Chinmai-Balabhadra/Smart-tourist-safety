export default function SourceCitationCard({ citation }) {
  if (!citation) return null;

  return (
    <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="rounded bg-teal-700 px-1.5 py-0.5 font-mono text-[11px] font-bold text-white">
            [{citation.source_id}]
          </span>
          <span className="font-semibold text-slate-900">{citation.title}</span>
          {citation.page_number !== null && citation.page_number !== undefined && (
            <span className="rounded bg-slate-200 px-1.5 py-0.5 text-[11px] text-slate-700">
              Page {citation.page_number}
            </span>
          )}
        </div>
        {citation.source_url && (
          <a
            href={citation.source_url}
            target="_blank"
            rel="noopener noreferrer"
            className="font-semibold text-teal-700 hover:underline"
          >
            Official Source &rarr;
          </a>
        )}
      </div>

      <p className="mt-1 text-[11px] text-slate-500">Publisher: {citation.publisher}</p>

      {citation.excerpt && (
        <p className="mt-1.5 line-clamp-3 border-l-2 border-slate-300 pl-2 text-[11px] text-slate-600">
          {citation.excerpt}
        </p>
      )}
    </div>
  );
}

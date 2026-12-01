import { useRef, useState } from "react";
import { extractErrorMessage, searchDestinations } from "../services/api";
import { MapPinIcon, XIcon } from "./Icons";

const QUERY_CACHE = new Map();

export default function DestinationSearchBox({
  onSelectDestination,
  placeholder = "Search any city, town, landmark, or district in India (e.g., Shimla, Goa, Kochi)...",
  compact = false,
}) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState([]);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState("");
  const [hasSearched, setHasSearched] = useState(false);
  const [attribution, setAttribution] = useState("");
  const lastSearchMsRef = useRef(0);

  const handleSubmit = async (e) => {
    e.preventDefault();
    const cleaned = query.trim();
    if (cleaned.length < 2) {
      setError("Enter at least 2 characters to search.");
      return;
    }

    const cacheKey = cleaned.toLowerCase();
    if (QUERY_CACHE.has(cacheKey)) {
      const cached = QUERY_CACHE.get(cacheKey);
      setResults(cached.results || []);
      setAttribution(cached.attribution || "");
      setError("");
      setHasSearched(true);
      return;
    }

    const now = Date.now();
    if (now - lastSearchMsRef.current < 1100) {
      setError("Please wait a second before searching again.");
      return;
    }
    lastSearchMsRef.current = now;

    setSearching(true);
    setError("");
    const res = await searchDestinations(cleaned, 6);
    setSearching(false);
    setHasSearched(true);

    if (!res.ok) {
      setError(extractErrorMessage(res, "Destination search failed. Please try again."));
      setResults([]);
      return;
    }

    const data = res.data;
    if (!data?.available) {
      setError(data?.detail || "Destination search is temporarily unavailable.");
      setResults([]);
      return;
    }

    setResults(data.results || []);
    setAttribution(data.attribution || "");
    QUERY_CACHE.set(cacheKey, data);
  };

  const handlePick = (item) => {
    setResults([]);
    setHasSearched(false);
    setError("");
    if (onSelectDestination) {
      onSelectDestination(item);
    }
  };

  const handleClear = () => {
    setQuery("");
    setResults([]);
    setHasSearched(false);
    setError("");
  };

  return (
    <div className="space-y-2">
      <form onSubmit={handleSubmit} className="flex items-center gap-2">
        <div className="relative flex-1">
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={placeholder}
            aria-label="Search destination across India"
            className={`w-full rounded-xl border border-[#E2E8E5] bg-[#F7F8F5] pl-3.5 pr-8 text-[#172B2A] placeholder:text-[#64748B] focus:border-[#124C46] focus:bg-white focus:outline-none ${
              compact ? "py-2 text-xs" : "py-2.5 text-sm"
            }`}
          />
          {query && (
            <button
              type="button"
              onClick={handleClear}
              aria-label="Clear search"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-[#64748B] hover:text-[#172B2A]"
            >
              <XIcon className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
        <button
          type="submit"
          disabled={searching}
          className={`shrink-0 rounded-xl bg-[#124C46] font-semibold text-white transition hover:bg-[#0E3B36] disabled:opacity-60 ${
            compact ? "px-3.5 py-2 text-xs" : "px-4 py-2.5 text-sm"
          }`}
        >
          {searching ? "Searching..." : "Search"}
        </button>
      </form>

      {error && (
        <p role="alert" className="text-xs font-medium text-[#C62838]">
          {error}
        </p>
      )}

      {hasSearched && !searching && !error && results.length === 0 && (
        <p className="rounded-xl bg-[#F7F8F5] px-3 py-2.5 text-xs text-[#64748B]">
          No matching destinations found in India for &ldquo;{query.trim()}&rdquo;. Try a city,
          district, or landmark name.
        </p>
      )}

      {results.length > 0 && (
        <div className="overflow-hidden rounded-xl border border-[#E2E8E5] bg-white shadow-sm">
          <ul className="divide-y divide-[#E2E8E5]" role="listbox" aria-label="Search results">
            {results.map((item, idx) => (
              <li key={`${item.osm_id || item.latitude}-${idx}`}>
                <button
                  type="button"
                  onClick={() => handlePick(item)}
                  className="flex w-full items-start gap-2.5 px-3.5 py-2.5 text-left transition hover:bg-[#E6EEE9]/50"
                >
                  <MapPinIcon className="mt-0.5 h-4 w-4 shrink-0 text-[#124C46]" />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-bold text-[#172B2A]">{item.short_name}</span>
                      {item.place_type && (
                        <span className="rounded bg-[#F7F8F5] px-1.5 py-0.5 text-[10px] font-medium capitalize text-[#64748B]">
                          {String(item.place_type).replace(/_/g, " ")}
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 truncate text-[11px] text-[#64748B]">{item.display_name}</p>
                  </div>
                </button>
              </li>
            ))}
          </ul>
          {attribution && (
            <div className="border-t border-[#E2E8E5] bg-[#F7F8F5] px-3 py-1.5 text-[10px] text-[#64748B]">
              {attribution}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

import {
  FACILITY_CATEGORY_OPTIONS,
  FACILITY_RADIUS_OPTIONS,
  filterFacilitiesByCategory,
  formatDistanceM,
  formatTimestampReadable,
} from "../utils/safety";
import { HeartPulseIcon, RefreshIcon } from "./Icons";
import { StatusPill, SurfaceCard } from "./ui/Primitives";

const FRIENDLY_UNAVAILABLE_MSG =
  "Nearby hospitals and police stations are temporarily unavailable. Please try again.";

export default function FacilitiesPanel({
  facilitiesResponse,
  loading,
  error,
  hasCoordinates,
  radiusM,
  category,
  onRadiusChange,
  onCategoryChange,
  onRefresh,
  onLoadDemoFallback,
  onFocusFacility,
}) {
  const allItems = facilitiesResponse?.items || [];
  const visibleItems = filterFacilitiesByCategory(allItems, category);
  const isDemoFallback = Boolean(
    facilitiesResponse?.is_demo_fallback ||
      facilitiesResponse?.provider_status === "demo_fallback",
  );

  return (
    <SurfaceCard>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <HeartPulseIcon className="h-5 w-5 text-[#124C46]" />
            <h2 className="text-base font-bold text-[#172B2A]">
              Hospitals &amp; Police Stations
            </h2>
          </div>
          <p className="mt-1 text-xs text-[#64748B]">
            Mapped via OpenStreetMap. Straight-line distances are approximate.
          </p>
        </div>

        <button
          type="button"
          onClick={onRefresh}
          disabled={!hasCoordinates || loading}
          className="inline-flex items-center gap-1.5 rounded-xl border border-[#E2E8E5] bg-white px-3 py-1.5 text-xs font-semibold text-[#172B2A] hover:bg-[#F7F8F5] disabled:cursor-not-allowed disabled:opacity-60"
        >
          <RefreshIcon className="h-3.5 w-3.5 text-[#64748B]" />
          {loading ? "Searching..." : "Refresh"}
        </button>
      </div>

      {/* Filters & Search Radius */}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-[#F7F8F5] p-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {FACILITY_CATEGORY_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              type="button"
              onClick={() => onCategoryChange(opt.value)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                category === opt.value
                  ? "bg-[#124C46] text-white"
                  : "bg-white text-[#64748B] border border-[#E2E8E5] hover:text-[#172B2A]"
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <label className="flex items-center gap-2 text-xs font-semibold text-[#64748B]">
          Radius
          <select
            value={radiusM}
            onChange={(e) => onRadiusChange(Number(e.target.value))}
            className="rounded-lg border border-[#E2E8E5] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#172B2A]"
          >
            {FACILITY_RADIUS_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </label>
      </div>

      {!hasCoordinates && (
        <div className="mt-4 rounded-xl bg-[#F7F8F5] p-4 text-xs text-[#64748B]">
          Select a location above to discover hospitals and police stations within{" "}
          {(radiusM / 1000).toFixed(0)} km.
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 p-3.5 text-xs text-[#C62838]"
        >
          <span>{FRIENDLY_UNAVAILABLE_MSG}</span>
          <button
            type="button"
            onClick={onRefresh}
            disabled={loading}
            className="rounded-lg bg-[#C62838] px-3 py-1 text-xs font-semibold text-white hover:bg-[#A51E2C]"
          >
            Retry
          </button>
        </div>
      )}

      {hasCoordinates && loading && (
        <div className="mt-4 flex items-center gap-2 rounded-xl bg-[#E6EEE9]/50 p-4 text-xs font-medium text-[#124C46]">
          <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-[#124C46] border-t-transparent" />
          Searching OpenStreetMap for nearby hospitals and police stations...
        </div>
      )}

      {!loading && facilitiesResponse && !facilitiesResponse.available && (
        <div
          role="status"
          className="mt-4 space-y-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-[#172B2A]"
        >
          <p className="font-semibold text-[#D97706]">{FRIENDLY_UNAVAILABLE_MSG}</p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={onRefresh}
              className="rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-xs font-semibold text-[#172B2A] hover:bg-amber-100"
            >
              Retry
            </button>
            {onLoadDemoFallback && (
              <button
                type="button"
                onClick={onLoadDemoFallback}
                className="rounded-lg bg-[#D97706] px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-700"
              >
                Show Demo Fallback
              </button>
            )}
          </div>
        </div>
      )}

      {!loading && facilitiesResponse && facilitiesResponse.available && (
        <div className="mt-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#64748B]">
            <span>
              <strong className="text-[#172B2A]">{visibleItems.length}</strong>{" "}
              {visibleItems.length === 1 ? "facility" : "facilities"} found within{" "}
              {(radiusM / 1000).toFixed(0)} km
            </span>
            {facilitiesResponse.retrieved_at && (
              <span>Updated {formatTimestampReadable(facilitiesResponse.retrieved_at)}</span>
            )}
          </div>

          {facilitiesResponse.stale && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-[#D97706]">
              {facilitiesResponse.detail ||
                "Showing previously cached results because live lookup is temporarily unavailable."}
            </div>
          )}

          {isDemoFallback && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-[#D97706]">
              <strong>Demonstration Fallback:</strong> Showing synthetic emergency facility data
              because live OpenStreetMap Overpass data was unavailable.
            </div>
          )}

          {visibleItems.length === 0 ? (
            <div className="rounded-xl bg-[#F7F8F5] p-6 text-center text-xs text-[#64748B]">
              No {category === "all" ? "hospitals or police stations" : category.replace("_", " ")} found
              within {(radiusM / 1000).toFixed(0)} km. Try increasing the search radius.
            </div>
          ) : (
            <ul className="divide-y divide-[#E2E8E5]">
              {visibleItems.map((facility, idx) => {
                const isHospital = facility.category === "hospital";
                return (
                  <li
                    key={`${facility.source_id || facility.name}-${idx}`}
                    className="flex flex-wrap items-center justify-between gap-3 py-3"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <StatusPill tone={isHospital ? "emergency" : "primary"}>
                          {isHospital ? "Hospital" : "Police Station"}
                        </StatusPill>
                        <p className="truncate text-sm font-semibold text-[#172B2A]">
                          {facility.name}
                        </p>
                        {facility.is_demo && <StatusPill tone="warning">Demo</StatusPill>}
                      </div>
                      <p className="mt-1 text-xs text-[#64748B]">
                        Approx. {formatDistanceM(facility.distance_m)} away
                      </p>
                    </div>

                    <div className="flex items-center gap-2">
                      {onFocusFacility && (
                        <button
                          type="button"
                          onClick={() => onFocusFacility(facility)}
                          className="rounded-lg border border-[#E2E8E5] bg-white px-3 py-1.5 text-xs font-semibold text-[#172B2A] hover:bg-[#E6EEE9]"
                        >
                          View on map
                        </button>
                      )}
                      {facility.osm_url && (
                        <a
                          href={facility.osm_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="rounded-lg border border-[#E2E8E5] bg-white px-3 py-1.5 text-xs font-semibold text-[#124C46] hover:bg-[#F7F8F5]"
                        >
                          OpenStreetMap
                        </a>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </SurfaceCard>
  );
}

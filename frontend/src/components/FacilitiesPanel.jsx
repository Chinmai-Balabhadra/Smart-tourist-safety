import {
  FACILITY_CATEGORY_OPTIONS,
  FACILITY_RADIUS_OPTIONS,
  filterFacilitiesByCategory,
  formatDistanceM,
} from "../utils/safety";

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
    <section
      aria-labelledby="facilities-panel-heading"
      className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="facilities-panel-heading" className="text-lg font-semibold text-slate-900">
            Nearby Emergency Facilities (Hospitals &amp; Police Stations)
          </h2>
          <p className="mt-1 text-xs text-slate-600">
            Sourced from OpenStreetMap Overpass API. Straight-line distances are approximate only.
          </p>
        </div>

        <button
          type="button"
          onClick={onRefresh}
          disabled={!hasCoordinates || loading}
          className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {loading ? "Searching..." : "Refresh Facilities"}
        </button>
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold text-slate-700">Category:</span>
          {FACILITY_CATEGORY_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              type="button"
              onClick={() => onCategoryChange(opt.value)}
              className={`rounded-md px-2.5 py-1 text-xs font-semibold transition ${
                category === opt.value
                  ? "bg-slate-900 text-white"
                  : "border border-slate-300 bg-white text-slate-700 hover:bg-slate-100"
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <label className="flex items-center gap-2 text-xs font-semibold text-slate-700">
          Search Radius:
          <select
            value={radiusM}
            onChange={(e) => onRadiusChange(Number(e.target.value))}
            className="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-800"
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
        <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm text-slate-700">
          Select coordinates above to discover mapped hospitals and police stations within{" "}
          {(radiusM / 1000).toFixed(0)} km.
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-rose-200 bg-rose-50 p-3.5 text-sm text-rose-900"
        >
          <span>{error}</span>
          <button
            type="button"
            onClick={onRefresh}
            disabled={loading}
            className="rounded-md bg-rose-700 px-3 py-1 text-xs font-semibold text-white hover:bg-rose-800"
          >
            Retry
          </button>
        </div>
      )}

      {hasCoordinates && loading && !facilitiesResponse && (
        <div className="mt-4 rounded-lg border border-sky-200 bg-sky-50 p-4 text-sm text-sky-900">
          Querying OpenStreetMap Overpass API for nearby hospitals and police stations...
        </div>
      )}

      {facilitiesResponse && !facilitiesResponse.available && (
        <div
          role="status"
          className="mt-4 rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900"
        >
          <p className="font-semibold">Facility lookup temporarily unavailable</p>
          <p className="mt-1 text-xs">
            {facilitiesResponse.detail ||
              "Overpass API did not respond cleanly. You can still submit an SOS alert independently."}
          </p>
          {onLoadDemoFallback && (
            <button
              type="button"
              onClick={onLoadDemoFallback}
              disabled={loading}
              className="mt-3 rounded-md border border-amber-400 bg-white px-3 py-1.5 text-xs font-semibold text-amber-950 hover:bg-amber-100 disabled:opacity-60"
            >
              Load Offline Demo Facilities (Not Live Data)
            </button>
          )}
        </div>
      )}

      {facilitiesResponse && facilitiesResponse.available && (
        <div className="mt-4 space-y-3">
          {isDemoFallback && (
            <div
              role="status"
              className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-950"
            >
              <span className="font-semibold">Offline Demonstration Data (Not Live):</span>{" "}
              {facilitiesResponse.detail ||
                "Live Overpass API is currently unreachable. Showing clearly labelled offline demonstration facilities for academic POC continuity."}
            </div>
          )}

          {facilitiesResponse.distance_notice && (
            <p className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600">
              {facilitiesResponse.distance_notice}
            </p>
          )}

          {visibleItems.length === 0 ? (
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm text-slate-700">
              No mapped {category === "all" ? "hospital or police facilities" : category} found in
              OpenStreetMap within {(radiusM / 1000).toFixed(0)} km of this point. Try expanding the
              search radius to 10 km.
            </div>
          ) : (
            <ul className="divide-y divide-slate-200 rounded-lg border border-slate-200">
              {visibleItems.map((facility) => {
                const isHospital = facility.category === "hospital";
                return (
                  <li
                    key={`${facility.osm_type}-${facility.osm_id}`}
                    className="flex flex-col gap-2 p-3.5 sm:flex-row sm:items-start sm:justify-between"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`rounded-full px-2 py-0.5 text-[11px] font-bold uppercase ${
                            isHospital
                              ? "bg-red-100 text-red-900"
                              : "bg-blue-100 text-blue-900"
                          }`}
                        >
                          {isHospital ? "Hospital" : "Police"}
                        </span>
                        <h3 className="text-sm font-semibold text-slate-900">{facility.name}</h3>
                        <span className="rounded bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700">
                          Approx. {formatDistanceM(facility.distance_m)}
                        </span>
                      </div>

                      <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600">
                        {facility.address && <span>Address: {facility.address}</span>}
                        {facility.phone && <span>Phone: {facility.phone}</span>}
                        {facility.opening_hours && <span>Hours: {facility.opening_hours}</span>}
                        {facility.emergency_tag && (
                          <span>Emergency tag: {facility.emergency_tag}</span>
                        )}
                      </div>
                    </div>

                    <div className="flex shrink-0 flex-wrap items-center gap-2">
                      {onFocusFacility && (
                        <button
                          type="button"
                          onClick={() => onFocusFacility(facility)}
                          className="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-800 hover:bg-slate-50"
                        >
                          Center Map
                        </button>
                      )}
                      {facility.osm_url && (
                        <a
                          href={facility.osm_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="rounded-md bg-slate-900 px-2.5 py-1 text-xs font-semibold text-white hover:bg-slate-800"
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

          <p className="text-xs text-slate-500">
            {facilitiesResponse.attribution || "OpenStreetMap contributors via Overpass API"} &bull;{" "}
            {isDemoFallback
              ? "Offline demonstration fallback dataset (not live data)"
              : facilitiesResponse.cached
                ? "Served from cache"
                : "Fresh Overpass query"}
          </p>
        </div>
      )}
    </section>
  );
}

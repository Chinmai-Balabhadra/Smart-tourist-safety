import { useCallback, useEffect, useRef, useState } from "react";
import DestinationSearchBox from "../components/DestinationSearchBox";
import FacilitiesPanel from "../components/FacilitiesPanel";
import { MapPinIcon } from "../components/Icons";
import LeafletMap from "../components/LeafletMap";
import { StatusPill, SurfaceCard } from "../components/ui/Primitives";
import { useLocationContext } from "../context/LocationContext";
import {
  extractErrorMessage,
  fetchActiveGeofences,
  fetchNearbyFacilities,
} from "../services/api";
import { filterFacilitiesByCategory, isRequestLatest } from "../utils/safety";

export default function TouristNearbyHelpPage() {
  const {
    locationCtx,
    gpsLoading,
    gpsError,
    selectSearchedDestination,
    requestConsentedGps,
  } = useLocationContext();

  const [geofences, setGeofences] = useState([]);
  const [facilitiesRes, setFacilitiesRes] = useState(null);
  const [facilitiesLoading, setFacilitiesLoading] = useState(false);
  const [facilitiesError, setFacilitiesError] = useState("");
  const [facilityRadiusM, setFacilityRadiusM] = useState(5000);
  const [facilityCategory, setFacilityCategory] = useState("all");

  const [viewTarget, setViewTarget] = useState(null);
  const [focusTrigger, setFocusTrigger] = useState(0);

  const facilitiesSeqRef = useRef(0);
  const geofencesSeqRef = useRef(0);
  const lastQueriedKeyRef = useRef("");

  const loadFacilitiesForCoords = useCallback(
    async (lat, lon, radiusM, refresh = false, allowDemoFallback = false) => {
      const seq = ++facilitiesSeqRef.current;
      setFacilitiesLoading(true);
      setFacilitiesError("");

      const res = await fetchNearbyFacilities({
        latitude: lat,
        longitude: lon,
        radius_m: radiusM,
        category: "all",
        limit: 15,
        refresh,
        allow_demo_fallback: allowDemoFallback,
      });
      if (!isRequestLatest(seq, facilitiesSeqRef.current)) return;

      if (res.ok && res.data) {
        setFacilitiesRes(res.data);
      } else {
        setFacilitiesError(
          extractErrorMessage(res, "Failed to query nearby emergency facilities."),
        );
      }
      setFacilitiesLoading(false);
    },
    [],
  );

  useEffect(() => {
    const seq = ++geofencesSeqRef.current;
    setGeofences([]);
    if (
      !locationCtx ||
      locationCtx.is_demo ||
      typeof locationCtx.latitude !== "number" ||
      typeof locationCtx.longitude !== "number"
    ) {
      return undefined;
    }
    fetchActiveGeofences({
      lat: locationCtx.latitude,
      lon: locationCtx.longitude,
      radiusM: 50000,
      isDemo: false,
      limit: 60,
    }).then((gfRes) => {
      if (!isRequestLatest(seq, geofencesSeqRef.current)) return;
      if (gfRes.ok && gfRes.data?.items) {
        setGeofences(gfRes.data.items.filter((g) => !g.is_demo));
      }
    });
    return undefined;
  }, [locationCtx]);

  useEffect(() => {
    if (
      locationCtx &&
      typeof locationCtx.latitude === "number" &&
      typeof locationCtx.longitude === "number"
    ) {
      const nextKey = `${locationCtx.latitude.toFixed(4)},${locationCtx.longitude.toFixed(4)},${facilityRadiusM}`;
      if (lastQueriedKeyRef.current === nextKey) return;
      lastQueriedKeyRef.current = nextKey;

      setFacilitiesRes(null);
      setViewTarget({ center: [locationCtx.latitude, locationCtx.longitude], zoom: 13 });
      setFocusTrigger((n) => n + 1);
      loadFacilitiesForCoords(locationCtx.latitude, locationCtx.longitude, facilityRadiusM, false);
    }
  }, [locationCtx, facilityRadiusM, loadFacilitiesForCoords]);

  const handleRadiusChange = (nextRadius) => {
    setFacilityRadiusM(nextRadius);
    if (locationCtx) {
      loadFacilitiesForCoords(locationCtx.latitude, locationCtx.longitude, nextRadius, false);
    }
  };

  const visibleFacilities = filterFacilitiesByCategory(
    facilitiesRes?.items || [],
    facilityCategory,
  );

  return (
    <div className="space-y-6">
      {/* Location Selector */}
      <SurfaceCard padding="p-5">
        <div className="space-y-4">
          <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
            <div className="space-y-1">
              <p className="text-xs font-semibold uppercase tracking-wider text-[#64748B]">
                Search Area
              </p>
              {locationCtx ? (
                <div className="flex flex-wrap items-center gap-2">
                  <MapPinIcon className="h-4 w-4 text-[#124C46]" />
                  <span className="text-sm font-semibold text-[#172B2A]">
                    {locationCtx.destination_label}
                  </span>
                  <StatusPill
                    tone={
                      locationCtx.is_demo
                        ? "warning"
                        : locationCtx.selection_kind === "live_gps"
                          ? "success"
                          : "primary"
                    }
                  >
                    {locationCtx.is_demo
                      ? "Simulated (Academic Demo)"
                      : locationCtx.selection_kind === "live_gps"
                        ? "Live GPS"
                        : "Selected Destination"}
                  </StatusPill>
                </div>
              ) : (
                <p className="text-sm text-[#64748B]">
                  Search any destination across India or share your live GPS to find nearby
                  hospitals and police stations.
                </p>
              )}
              {gpsError && <p className="text-xs font-medium text-[#C62838]">{gpsError}</p>}
            </div>

            <button
              type="button"
              onClick={requestConsentedGps}
              disabled={gpsLoading}
              className="inline-flex min-h-[40px] shrink-0 items-center gap-2 rounded-xl bg-[#124C46] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0E3B36] disabled:opacity-60"
            >
              <MapPinIcon className="h-4 w-4" />
              {gpsLoading ? "Locating..." : "Use my current location"}
            </button>
          </div>

          <DestinationSearchBox compact onSelectDestination={selectSearchedDestination} />
        </div>
      </SurfaceCard>

      {/* Facilities List + Map */}
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="lg:col-span-6">
          <FacilitiesPanel
            facilitiesResponse={facilitiesRes}
            loading={facilitiesLoading}
            error={facilitiesError}
            hasCoordinates={Boolean(locationCtx)}
            radiusM={facilityRadiusM}
            category={facilityCategory}
            onRadiusChange={handleRadiusChange}
            onCategoryChange={setFacilityCategory}
            onRefresh={() =>
              locationCtx &&
              loadFacilitiesForCoords(
                locationCtx.latitude,
                locationCtx.longitude,
                facilityRadiusM,
                true,
              )
            }
            onLoadDemoFallback={() =>
              locationCtx &&
              loadFacilitiesForCoords(
                locationCtx.latitude,
                locationCtx.longitude,
                facilityRadiusM,
                false,
                true,
              )
            }
            onFocusFacility={(facility) => {
              setViewTarget({ center: [facility.latitude, facility.longitude], zoom: 16 });
              setFocusTrigger((n) => n + 1);
            }}
          />
        </div>

        <div className="lg:col-span-6">
          <SurfaceCard padding="p-4">
            <h2 className="mb-3 text-base font-bold text-[#172B2A]">Nearby Facilities Map</h2>
            <LeafletMap
              geofences={geofences}
              facilities={visibleFacilities}
              searchRadiusOverlay={
                locationCtx
                  ? {
                      latitude: locationCtx.latitude,
                      longitude: locationCtx.longitude,
                      radius_m: facilityRadiusM,
                    }
                  : null
              }
              position={
                locationCtx
                  ? {
                      latitude: locationCtx.latitude,
                      longitude: locationCtx.longitude,
                      accuracy_m: locationCtx.accuracy_m,
                    }
                  : null
              }
              mode={locationCtx?.is_demo ? "simulation" : "live"}
              positionType={
                locationCtx?.is_demo
                  ? "simulation"
                  : locationCtx?.selection_kind === "live_gps"
                    ? "gps"
                    : locationCtx?.selection_kind === "map_point"
                      ? "map"
                      : "searched"
              }
              positionLabel={locationCtx?.destination_label || ""}
              legendMode={locationCtx?.is_demo ? "demo" : "explore"}
              viewTarget={viewTarget}
              focusTrigger={focusTrigger}
              heightClass="h-[380px] sm:h-[460px]"
            />
          </SurfaceCard>
        </div>
      </div>
    </div>
  );
}

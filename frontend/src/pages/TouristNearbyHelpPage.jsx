import { useCallback, useEffect, useRef, useState } from "react";
import FacilitiesPanel from "../components/FacilitiesPanel";
import { ChevronDownIcon, MapPinIcon } from "../components/Icons";
import LeafletMap from "../components/LeafletMap";
import { StatusPill, SurfaceCard } from "../components/ui/Primitives";
import { useLocationContext } from "../context/LocationContext";
import {
  extractErrorMessage,
  fetchActiveGeofences,
  fetchCurrentLocationSession,
  fetchNearbyFacilities,
} from "../services/api";
import {
  DEMO_DESTINATION_PRESETS,
  filterFacilitiesByCategory,
  isRequestLatest,
} from "../utils/safety";

export default function TouristNearbyHelpPage() {
  const { locationCtx } = useLocationContext();

  const [geofences, setGeofences] = useState([]);
  const [locationContext, setLocationContext] = useState(null);
  const [demoPickerOpen, setDemoPickerOpen] = useState(false);
  const [gpsLoading, setGpsLoading] = useState(false);
  const [gpsError, setGpsError] = useState("");

  const [facilitiesRes, setFacilitiesRes] = useState(null);
  const [facilitiesLoading, setFacilitiesLoading] = useState(false);
  const [facilitiesError, setFacilitiesError] = useState("");
  const [facilityRadiusM, setFacilityRadiusM] = useState(5000);
  const [facilityCategory, setFacilityCategory] = useState("all");

  const [viewTarget, setViewTarget] = useState(null);
  const [focusTrigger, setFocusTrigger] = useState(0);

  const facilitiesSeqRef = useRef(0);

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
    let active = true;
    Promise.all([fetchCurrentLocationSession(), fetchActiveGeofences()]).then(
      ([sessRes, gfRes]) => {
        if (!active) return;
        if (gfRes.ok && gfRes.data?.items) {
          setGeofences(gfRes.data.items);
        }

        const sess = sessRes.ok ? sessRes.data?.session : null;
        if (
          locationCtx &&
          typeof locationCtx.latitude === "number" &&
          typeof locationCtx.longitude === "number"
        ) {
          const ctx = {
            latitude: locationCtx.latitude,
            longitude: locationCtx.longitude,
            destinationLabel: locationCtx.destination_label,
            isDemo: Boolean(locationCtx.is_demo),
          };
          setLocationContext(ctx);
          setViewTarget({ center: [ctx.latitude, ctx.longitude], zoom: 14 });
          setFocusTrigger((n) => n + 1);
          loadFacilitiesForCoords(ctx.latitude, ctx.longitude, facilityRadiusM, false);
        } else if (
          sess &&
          typeof sess.latest_latitude === "number" &&
          typeof sess.latest_longitude === "number"
        ) {
          const isSim = sess.mode === "simulation";
          const ctx = {
            latitude: sess.latest_latitude,
            longitude: sess.latest_longitude,
            destinationLabel: isSim ? "Active Simulated Location" : "Live GPS Location",
            isDemo: isSim,
          };
          setLocationContext(ctx);
          setViewTarget({ center: [ctx.latitude, ctx.longitude], zoom: 14 });
          setFocusTrigger((n) => n + 1);
          loadFacilitiesForCoords(ctx.latitude, ctx.longitude, facilityRadiusM, false);
        }
      },
    );
    return () => {
      active = false;
    };
  }, [locationCtx, facilityRadiusM, loadFacilitiesForCoords]);

  const applyLocation = (ctx) => {
    setGpsError("");
    setLocationContext(ctx);
    setViewTarget({ center: [ctx.latitude, ctx.longitude], zoom: 14 });
    setFocusTrigger((n) => n + 1);
    loadFacilitiesForCoords(ctx.latitude, ctx.longitude, facilityRadiusM, false);
  };

  const handleCaptureBrowserGps = () => {
    setGpsError("");
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setGpsError("Browser geolocation is unavailable. Select a demo destination instead.");
      return;
    }
    setGpsLoading(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGpsLoading(false);
        const { latitude, longitude, accuracy } = pos.coords;
        applyLocation({
          latitude,
          longitude,
          accuracyM: accuracy,
          destinationLabel: `Live GPS (${latitude.toFixed(4)}, ${longitude.toFixed(4)})`,
          isDemo: false,
        });
      },
      (err) => {
        setGpsLoading(false);
        setGpsError(err?.message || "GPS permission denied or unavailable.");
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 10000 },
    );
  };

  const handleRadiusChange = (nextRadius) => {
    setFacilityRadiusM(nextRadius);
    if (locationContext) {
      loadFacilitiesForCoords(
        locationContext.latitude,
        locationContext.longitude,
        nextRadius,
        false,
      );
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
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div className="space-y-1">
            <p className="text-xs font-semibold uppercase tracking-wider text-[#64748B]">
              Search Area
            </p>
            {locationContext ? (
              <div className="flex flex-wrap items-center gap-2">
                <MapPinIcon className="h-4 w-4 text-[#124C46]" />
                <span className="text-sm font-semibold text-[#172B2A]">
                  {locationContext.destinationLabel}
                </span>
                <StatusPill tone={locationContext.isDemo ? "warning" : "success"}>
                  {locationContext.isDemo ? "Simulated" : "Live GPS"}
                </StatusPill>
              </div>
            ) : (
              <p className="text-sm text-[#64748B]">
                Choose your current location or a demo destination to find nearby hospitals and
                police stations.
              </p>
            )}
            {gpsError && <p className="text-xs font-medium text-[#C62838]">{gpsError}</p>}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleCaptureBrowserGps}
              disabled={gpsLoading}
              className="inline-flex min-h-[40px] items-center gap-2 rounded-xl bg-[#124C46] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0E3B36] disabled:opacity-60"
            >
              <MapPinIcon className="h-4 w-4" />
              {gpsLoading ? "Locating..." : "Use my current location"}
            </button>
            <button
              type="button"
              onClick={() => setDemoPickerOpen((v) => !v)}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#E2E8E5] bg-white px-3.5 py-2 text-xs font-semibold text-[#172B2A] hover:bg-[#F7F8F5]"
            >
              Demo destination
              <ChevronDownIcon
                className={`h-3.5 w-3.5 text-[#64748B] transition-transform ${
                  demoPickerOpen ? "rotate-180" : ""
                }`}
              />
            </button>
          </div>
        </div>

        {demoPickerOpen && (
          <div className="mt-4 flex flex-wrap gap-2 border-t border-[#E2E8E5] pt-4">
            {DEMO_DESTINATION_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => {
                  applyLocation({
                    latitude: preset.latitude,
                    longitude: preset.longitude,
                    destinationLabel: preset.label,
                    isDemo: true,
                  });
                  setDemoPickerOpen(false);
                }}
                className="rounded-xl border border-[#E2E8E5] bg-[#F7F8F5] px-3 py-2 text-xs font-semibold text-[#172B2A] hover:bg-[#E6EEE9]"
              >
                {preset.label}
              </button>
            ))}
          </div>
        )}
      </SurfaceCard>

      {/* Facilities List + Map */}
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="lg:col-span-6">
          <FacilitiesPanel
            facilitiesResponse={facilitiesRes}
            loading={facilitiesLoading}
            error={facilitiesError}
            hasCoordinates={Boolean(locationContext)}
            radiusM={facilityRadiusM}
            category={facilityCategory}
            onRadiusChange={handleRadiusChange}
            onCategoryChange={setFacilityCategory}
            onRefresh={() =>
              locationContext &&
              loadFacilitiesForCoords(
                locationContext.latitude,
                locationContext.longitude,
                facilityRadiusM,
                true,
              )
            }
            onLoadDemoFallback={() =>
              locationContext &&
              loadFacilitiesForCoords(
                locationContext.latitude,
                locationContext.longitude,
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
                locationContext
                  ? {
                      latitude: locationContext.latitude,
                      longitude: locationContext.longitude,
                      radius_m: facilityRadiusM,
                    }
                  : null
              }
              position={
                locationContext
                  ? {
                      latitude: locationContext.latitude,
                      longitude: locationContext.longitude,
                      accuracy_m: locationContext.accuracyM,
                    }
                  : null
              }
              mode={locationContext?.isDemo ? "simulation" : "live"}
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

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import DestinationSearchBox from "../components/DestinationSearchBox";
import ErrorState from "../components/ErrorState";
import GeofenceAlertsBanner from "../components/GeofenceAlertsBanner";
import {
  HeartPulseIcon,
  MapPinIcon,
  RefreshIcon,
  ShieldCheckIcon,
  SunCloudIcon,
} from "../components/Icons";
import LeafletMap from "../components/LeafletMap";
import LoadingState from "../components/LoadingState";
import { Disclosure, StatusPill, SurfaceCard } from "../components/ui/Primitives";
import { useAuth } from "../context/AuthContext";
import { useLocationContext } from "../context/LocationContext";
import {
  extractErrorMessage,
  fetchActiveGeofences,
  fetchCurrentLocationSession,
  fetchCurrentWeather,
  fetchHazardSyncStatus,
  fetchMyGeofenceEvents,
  fetchNearbyFacilities,
  reverseGeocodeCoordinates,
  startLocationSession,
  stopLocationSession,
  submitSessionPosition,
} from "../services/api";
import {
  ACTIVE_LOCATION_ZOOM,
  checkGeolocationSupport,
  clearLocationWatcher,
  DEMO_DESTINATIONS,
  isPoorAccuracy,
  mapGeolocationError,
  shouldThrottlePositionSend,
} from "../utils/geolocation";
import {
  FACILITY_RADIUS_OPTIONS,
  formatDistanceM,
  formatHumidity,
  formatTemperatureC,
  formatTimestampReadable,
  formatWindSpeed,
  isRequestLatest,
} from "../utils/safety";

function cleanZoneName(name) {
  return String(name || "").replace(/^(\[DEMO\]\s*)+/i, "").trim();
}

function getZoneTone(gf) {
  if (gf?.zone_category === "restricted" || gf?.severity === "high") return "emergency";
  if (gf?.zone_category === "caution" || gf?.severity === "moderate") return "warning";
  return "primary";
}

function formatCategoryLabel(category) {
  if (!category) return "Safety";
  const lower = String(category).toLowerCase();
  return lower.charAt(0).toUpperCase() + lower.slice(1);
}

export default function TouristMapPage() {
  const { user } = useAuth();
  const {
    locationCtx,
    selectSearchedDestination,
    selectMapPoint,
    selectSimulationPreset,
  } = useLocationContext();

  // Primary tab: "explore" (real-world India) | "demo" (Academic Demonstration)
  const [activeTab, setActiveTab] = useState(
    locationCtx?.is_demo ? "demo" : "explore",
  );

  const [consentChecked, setConsentChecked] = useState(false);
  const [initialLoading, setInitialLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [geofences, setGeofences] = useState([]);
  const [selectedZone, setSelectedZone] = useState(null);
  const [events, setEvents] = useState([]);
  const [session, setSession] = useState(null);

  // Real-world map position & overlays
  const [livePosition, setLivePosition] = useState(null);
  const [isMonitoring, setIsMonitoring] = useState(false);
  const [locationAvailability, setLocationAvailability] = useState("Ready");
  const [locationError, setLocationError] = useState("");
  const [lastUpdatedAt, setLastUpdatedAt] = useState("");
  const [busyAction, setBusyAction] = useState(false);

  // Explore overlays: Hospitals, Police, Safety Zones, Weather
  const [showHospitals, setShowHospitals] = useState(true);
  const [showPolice, setShowPolice] = useState(true);
  const [showSafetyZones, setShowSafetyZones] = useState(true);
  const [zoneCategoryFilter, setZoneCategoryFilter] = useState("all");
  const [realZonesLoading, setRealZonesLoading] = useState(false);
  const [syncStatus, setSyncStatus] = useState(null);
  const [facilityRadiusM, setFacilityRadiusM] = useState(5000);
  const [facilitiesRes, setFacilitiesRes] = useState(null);
  const [facilitiesLoading, setFacilitiesLoading] = useState(false);
  const [weather, setWeather] = useState(null);
  const [weatherLoading, setWeatherLoading] = useState(false);

  // Academic Demonstration state
  const [simPosition, setSimPosition] = useState(null);
  const [activeGeofences, setActiveGeofences] = useState([]);
  const [notifications, setNotifications] = useState([]);
  const [uncertainBoundary, setUncertainBoundary] = useState(false);
  const [statusNote, setStatusNote] = useState("");
  const [selectedDestId, setSelectedDestId] = useState(DEMO_DESTINATIONS[0].id);
  const [simLatInput, setSimLatInput] = useState(
    String(DEMO_DESTINATIONS[0].presets.outside.latitude),
  );
  const [simLonInput, setSimLonInput] = useState(
    String(DEMO_DESTINATIONS[0].presets.outside.longitude),
  );

  const [viewTarget, setViewTarget] = useState(null);
  const [focusTrigger, setFocusTrigger] = useState(0);

  const watchIdRef = useRef(null);
  const lastSentMsRef = useRef(0);
  const hasCenteredOnceRef = useRef(false);
  const sessionRef = useRef(null);
  const exploreSeqRef = useRef(0);
  const viewportSeqRef = useRef(0);
  const viewportDebounceRef = useRef(null);

  useEffect(() => {
    sessionRef.current = session;
  }, [session]);

  const stopWatcher = useCallback(() => {
    watchIdRef.current = clearLocationWatcher(watchIdRef.current);
    setIsMonitoring(false);
  }, []);

  useEffect(() => {
    if (!user) stopWatcher();
    return () => {
      watchIdRef.current = clearLocationWatcher(watchIdRef.current);
    };
  }, [user, stopWatcher]);

  const loadExploreDataForCoords = useCallback(async (lat, lon, radiusM, refresh = false) => {
    const seq = ++exploreSeqRef.current;
    viewportSeqRef.current += 1;
    // Immediately clear previous destination hazard results so stale warnings never linger
    setGeofences((prev) => prev.filter((g) => g.is_demo));
    setSelectedZone((prev) => (prev && !prev.is_demo ? null : prev));
    setRealZonesLoading(true);
    setFacilitiesRes(null);
    setFacilitiesLoading(true);
    setWeatherLoading(true);
    const [facRes, wRes, realGfRes] = await Promise.all([
      fetchNearbyFacilities({
        latitude: lat,
        longitude: lon,
        radius_m: radiusM,
        category: "all",
        limit: 15,
        refresh,
        allow_demo_fallback: false,
      }),
      fetchCurrentWeather({ latitude: lat, longitude: lon, refresh }),
      fetchActiveGeofences({ lat, lon, radiusM: 50000, isDemo: false, limit: 60 }),
    ]);
    if (!isRequestLatest(seq, exploreSeqRef.current)) return;
    if (facRes.ok && facRes.data) {
      setFacilitiesRes(facRes.data);
    } else {
      setFacilitiesRes({ available: false, items: [] });
    }
    if (wRes.ok && wRes.data) setWeather(wRes.data);
    if (realGfRes.ok && realGfRes.data?.items) {
      setGeofences((prev) => {
        const demoOnly = prev.filter((g) => g.is_demo);
        return [...realGfRes.data.items, ...demoOnly];
      });
    } else {
      setGeofences((prev) => prev.filter((g) => g.is_demo));
    }
    setRealZonesLoading(false);
    setFacilitiesLoading(false);
    setWeatherLoading(false);
  }, []);

  const loadEvents = useCallback(async () => {
    const res = await fetchMyGeofenceEvents(1, 15);
    if (res.ok && res.data?.items) {
      setEvents(res.data.items);
    }
  }, []);

  const loadInitialData = useCallback(async () => {
    setInitialLoading(true);
    setLoadError("");
    const [gfRes, sessRes, evtRes, syncRes] = await Promise.all([
      fetchActiveGeofences({ isDemo: true }),
      fetchCurrentLocationSession(),
      fetchMyGeofenceEvents(1, 15),
      fetchHazardSyncStatus(),
    ]);

    if (!gfRes.ok) {
      setLoadError(extractErrorMessage(gfRes, "Unable to load safety zone data."));
      setInitialLoading(false);
      return;
    }

    setGeofences(gfRes.data?.items || []);
    if (evtRes.ok && evtRes.data?.items) setEvents(evtRes.data.items);
    if (syncRes.ok && syncRes.data) setSyncStatus(syncRes.data);

    if (sessRes.ok && sessRes.data?.session) {
      const activeSess = sessRes.data.session;
      setSession(activeSess);
      if (activeSess.mode === "live" && activeSess.consent_granted) {
        setConsentChecked(true);
      }
      if (activeSess.mode === "simulation") {
        setActiveGeofences(sessRes.data.active_geofences || []);
        if (
          typeof activeSess.latest_latitude === "number" &&
          typeof activeSess.latest_longitude === "number"
        ) {
          setSimPosition({
            latitude: activeSess.latest_latitude,
            longitude: activeSess.latest_longitude,
            accuracy_m: activeSess.latest_accuracy_m,
          });
        }
      } else if (
        typeof activeSess.latest_latitude === "number" &&
        typeof activeSess.latest_longitude === "number"
      ) {
        setLivePosition({
          latitude: activeSess.latest_latitude,
          longitude: activeSess.latest_longitude,
          accuracy_m: activeSess.latest_accuracy_m,
        });
      }
    }

    // Center on shared LocationContext if already selected
    if (
      locationCtx &&
      typeof locationCtx.latitude === "number" &&
      typeof locationCtx.longitude === "number" &&
      !locationCtx.is_demo
    ) {
      setViewTarget({ center: [locationCtx.latitude, locationCtx.longitude], zoom: 13 });
      setFocusTrigger((n) => n + 1);
      loadExploreDataForCoords(locationCtx.latitude, locationCtx.longitude, facilityRadiusM);
    }

    setInitialLoading(false);
  }, [locationCtx, facilityRadiusM, loadExploreDataForCoords]);

  useEffect(() => {
    loadInitialData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // --- Real-World Exploration Handlers ---
  const handleSelectSearchedDestination = async (item) => {
    setLocationError("");
    stopWatcher();
    const ctx = selectSearchedDestination(item);
    setViewTarget({ center: [ctx.latitude, ctx.longitude], zoom: 13 });
    setFocusTrigger((n) => n + 1);
    await loadExploreDataForCoords(ctx.latitude, ctx.longitude, facilityRadiusM);
  };

  const handleExploreMapClick = async (lat, lon) => {
    setLocationError("");
    const fallbackLabel = `Selected Map Point (${lat.toFixed(4)}, ${lon.toFixed(4)})`;
    const ctx = selectMapPoint({ latitude: lat, longitude: lon, label: fallbackLabel });
    setViewTarget({ center: [lat, lon], zoom: 13 });
    setFocusTrigger((n) => n + 1);
    loadExploreDataForCoords(lat, lon, facilityRadiusM);

    // Reverse geocode clicked coordinates into a readable name (non-PII map point)
    const geoRes = await reverseGeocodeCoordinates({
      latitude: lat,
      longitude: lon,
      consent_granted: true,
    });
    if (geoRes.ok && geoRes.data?.available && geoRes.data?.label) {
      selectMapPoint({
        latitude: lat,
        longitude: lon,
        label: geoRes.data.label,
        city: geoRes.data.city || null,
        state: geoRes.data.state || null,
      });
    }
    return ctx;
  };

  const pushPositionToBackend = useCallback(
    async (targetSessionId, lat, lon, accuracyM = null, clientTsIso = null, isSim = false) => {
      const res = await submitSessionPosition(targetSessionId, {
        latitude: lat,
        longitude: lon,
        accuracy_m: accuracyM,
        client_timestamp: clientTsIso,
      });

      if (!res.ok) {
        setLocationError(extractErrorMessage(res, "Failed to evaluate position."));
        return false;
      }

      const payload = res.data;
      setSession(payload.session);
      if (isSim) {
        setSimPosition({ latitude: lat, longitude: lon, accuracy_m: accuracyM });
        setActiveGeofences(payload.active_geofences || []);
        setUncertainBoundary(Boolean(payload.uncertain_boundary));
        setStatusNote(payload.status_note || "");
        if (Array.isArray(payload.events_created) && payload.events_created.length > 0) {
          const stamped = payload.events_created.map((evt) => ({
            ...evt,
            localKey: `evt-${evt.event_id}-${Date.now()}`,
          }));
          setNotifications((prev) => [...stamped, ...prev].slice(0, 5));
          await loadEvents();
        }
      } else {
        setLivePosition({ latitude: lat, longitude: lon, accuracy_m: accuracyM });
      }
      setLastUpdatedAt(new Date().toLocaleTimeString());
      setLocationError("");
      return true;
    },
    [loadEvents],
  );

  const ensureActiveSession = useCallback(async (desiredMode, hasConsent) => {
    const current = sessionRef.current;
    if (current && current.is_active && current.mode === desiredMode) {
      return current;
    }
    const res = await startLocationSession({
      mode: desiredMode,
      consent_granted: hasConsent,
    });
    if (!res.ok) {
      setLocationError(extractErrorMessage(res, "Unable to start location session."));
      return null;
    }
    setSession(res.data);
    sessionRef.current = res.data;
    return res.data;
  }, []);

  const handleUseMyLocation = async () => {
    setLocationError("");
    const support = checkGeolocationSupport();
    if (!support.supported || !support.secureContext) {
      setLocationAvailability("Unavailable");
      setLocationError(support.message);
      return;
    }
    if (!consentChecked) {
      setLocationError("Please confirm location consent before sharing your GPS coordinates.");
      return;
    }

    setBusyAction(true);
    setLocationAvailability("Requesting browser GPS...");
    const activeSess = await ensureActiveSession("live", true);
    if (!activeSess) {
      setBusyAction(false);
      return;
    }

    navigator.geolocation.getCurrentPosition(
      async (geoPos) => {
        const { latitude, longitude, accuracy } = geoPos.coords;
        setLocationAvailability(
          isPoorAccuracy(accuracy) ? "Live GPS (Low accuracy > 150 m)" : "Live GPS Active",
        );
        lastSentMsRef.current = Date.now();
        await pushPositionToBackend(
          activeSess.id,
          latitude,
          longitude,
          accuracy,
          new Date(geoPos.timestamp).toISOString(),
          false,
        );
        setViewTarget({ center: [latitude, longitude], zoom: ACTIVE_LOCATION_ZOOM });
        setFocusTrigger((n) => n + 1);
        loadExploreDataForCoords(latitude, longitude, facilityRadiusM);
        setBusyAction(false);
      },
      (geoErr) => {
        setLocationAvailability("Unavailable");
        setLocationError(mapGeolocationError(geoErr));
        setBusyAction(false);
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 },
    );
  };

  const handleStopLiveMonitoring = async () => {
    stopWatcher();
    setLocationAvailability("Stopped");
    const current = sessionRef.current;
    if (current?.id && current.is_active && current.mode === "live") {
      await stopLocationSession(current.id);
    }
    setSession(null);
    sessionRef.current = null;
    setLivePosition(null);
  };

  // --- Academic Demonstration Handlers ---
  const handleSwitchTab = async (nextTab) => {
    if (nextTab === activeTab) return;
    setLocationError("");
    if (nextTab === "explore") {
      const current = sessionRef.current;
      if (current?.id && current.is_active && current.mode === "simulation") {
        await stopLocationSession(current.id);
        setSession(null);
        sessionRef.current = null;
      }
      setActiveTab("explore");
    } else {
      stopWatcher();
      setActiveTab("demo");
      const dest = DEMO_DESTINATIONS.find((d) => d.id === selectedDestId) || DEMO_DESTINATIONS[0];
      setStatusNote(
        "Academic Demonstration Mode: Select a preset or click the map to test simulated safety zone alerts.",
      );
      setViewTarget({ center: dest.center, zoom: dest.zoom });
      setFocusTrigger((n) => n + 1);
    }
  };

  const submitSimulatedCoordinates = async (lat, lon, reFocus = false, presetKey = null) => {
    setLocationError("");
    setBusyAction(true);
    const activeSess = await ensureActiveSession("simulation", false);
    if (!activeSess) {
      setBusyAction(false);
      return;
    }

    setSimLatInput(String(Number(lat).toFixed(5)));
    setSimLonInput(String(Number(lon).toFixed(5)));
    if (presetKey) {
      const dest = DEMO_DESTINATIONS.find((d) => d.id === selectedDestId) || DEMO_DESTINATIONS[0];
      selectSimulationPreset(dest, presetKey);
    }

    if (reFocus) {
      hasCenteredOnceRef.current = true;
      setViewTarget({ center: [lat, lon], zoom: ACTIVE_LOCATION_ZOOM });
      setFocusTrigger((prev) => prev + 1);
    }

    await pushPositionToBackend(activeSess.id, lat, lon, 5.0, new Date().toISOString(), true);
    setBusyAction(false);
  };

  const handleDestinationChange = (destId) => {
    setSelectedDestId(destId);
    const dest = DEMO_DESTINATIONS.find((d) => d.id === destId);
    if (!dest) return;
    setSimLatInput(String(dest.presets.outside.latitude));
    setSimLonInput(String(dest.presets.outside.longitude));
    setViewTarget({ center: dest.center, zoom: dest.zoom });
    setFocusTrigger((prev) => prev + 1);
  };

  const handleManualSimulationSubmit = async (event) => {
    event.preventDefault();
    const lat = Number(simLatInput);
    const lon = Number(simLonInput);
    if (!Number.isFinite(lat) || lat < -90 || lat > 90 || !Number.isFinite(lon) || lon < -180 || lon > 180) {
      setLocationError("Enter valid coordinates: latitude [-90, 90] and longitude [-180, 180].");
      return;
    }
    await submitSimulatedCoordinates(lat, lon, true);
  };

  const handleResetSimulation = async () => {
    const current = sessionRef.current;
    if (current?.id && current.is_active) {
      await stopLocationSession(current.id);
    }
    setSession(null);
    sessionRef.current = null;
    setSimPosition(null);
    setActiveGeofences([]);
    setNotifications([]);
    setLocationError("");
    hasCenteredOnceRef.current = false;
    const dest = DEMO_DESTINATIONS.find((d) => d.id === selectedDestId) || DEMO_DESTINATIONS[0];
    setViewTarget({ center: dest.center, zoom: dest.zoom });
    setFocusTrigger((prev) => prev + 1);
    setStatusNote("Demonstration session reset. Select a preset or click the map to begin.");
  };

  const selectedDest = DEMO_DESTINATIONS.find((d) => d.id === selectedDestId) || DEMO_DESTINATIONS[0];
  const demoGeofences = useMemo(() => geofences.filter((g) => g.is_demo), [geofences]);
  const realGeofences = useMemo(() => {
    const real = geofences.filter((g) => !g.is_demo);
    if (zoneCategoryFilter === "all") return real;
    return real.filter((g) => g.zone_category === zoneCategoryFilter);
  }, [geofences, zoneCategoryFilter]);

  const presetLabels = useMemo(() => {
    const destShort = selectedDest.label.split(",")[0].split("(")[0].trim().toLowerCase();
    const matching = demoGeofences.filter((g) => {
      const text = `${g.destination_label || ""} ${g.name || ""}`.toLowerCase();
      return text.includes(destShort);
    });
    const circleZone = matching.find((g) => g.geofence_type === "circle");
    const polygonZone = matching.find((g) => g.geofence_type === "polygon");
    return {
      circle: circleZone
        ? `Enter ${formatCategoryLabel(circleZone.zone_category)} Zone`
        : "Enter Caution Zone",
      polygon: polygonZone
        ? `Enter ${formatCategoryLabel(polygonZone.zone_category)} Zone`
        : "Enter Restricted Zone",
      outside: "Move Outside Safety Zones",
    };
  }, [demoGeofences, selectedDest]);

  const activeExplorePosition = useMemo(() => {
    if (locationCtx && !locationCtx.is_demo && typeof locationCtx.latitude === "number") {
      return {
        latitude: locationCtx.latitude,
        longitude: locationCtx.longitude,
        accuracy_m: locationCtx.accuracy_m ?? null,
      };
    }
    return livePosition;
  }, [locationCtx, livePosition]);

  const handleViewportChange = useCallback(
    (bounds) => {
      if (activeTab !== "explore") return;
      if (viewportDebounceRef.current) {
        clearTimeout(viewportDebounceRef.current);
      }
      viewportDebounceRef.current = setTimeout(async () => {
        const vSeq = ++viewportSeqRef.current;
        const exploreSeqSnapshot = exploreSeqRef.current;
        const res = await fetchActiveGeofences({
          lat: activeExplorePosition?.latitude ?? null,
          lon: activeExplorePosition?.longitude ?? null,
          radiusM: 50000,
          minLat: bounds.minLat,
          minLon: bounds.minLon,
          maxLat: bounds.maxLat,
          maxLon: bounds.maxLon,
          isDemo: false,
          limit: 60,
        });
        if (
          !isRequestLatest(vSeq, viewportSeqRef.current) ||
          !isRequestLatest(exploreSeqSnapshot, exploreSeqRef.current)
        ) {
          return;
        }
        if (res.ok && res.data?.items) {
          setGeofences((prev) => {
            const demoOnly = prev.filter((g) => g.is_demo);
            return [...res.data.items, ...demoOnly];
          });
        }
      }, 250);
    },
    [activeTab, activeExplorePosition],
  );

  useEffect(
    () => () => {
      if (viewportDebounceRef.current) {
        clearTimeout(viewportDebounceRef.current);
      }
    },
    [],
  );

  const destinationRealGeofences = useMemo(
    () =>
      realGeofences.filter(
        (g) => g.contains_point === true || g.relevance === "contains" || g.relevance === "nearby",
      ),
    [realGeofences],
  );
  const containingRealGeofences = useMemo(
    () =>
      destinationRealGeofences.filter(
        (g) => g.contains_point === true || g.relevance === "contains",
      ),
    [destinationRealGeofences],
  );
  const nearbyRealGeofences = useMemo(
    () =>
      destinationRealGeofences.filter(
        (g) => g.contains_point !== true && g.relevance !== "contains",
      ),
    [destinationRealGeofences],
  );

  const visibleFacilities = useMemo(() => {
    const items = facilitiesRes?.items || [];
    return items.filter((f) => {
      if (f.category === "hospital") return showHospitals;
      if (f.category === "police") return showPolice;
      return true;
    });
  }, [facilitiesRes, showHospitals, showPolice]);

  const mapPosition = activeTab === "demo" ? simPosition : activeExplorePosition;
  const mapGeofences =
    activeTab === "demo"
      ? demoGeofences
      : showSafetyZones
        ? realGeofences
        : [];

  if (initialLoading) {
    return <LoadingState message="Loading interactive India map..." />;
  }

  if (loadError) {
    return <ErrorState title="Could not load map" message={loadError} onRetry={loadInitialData} />;
  }

  return (
    <div className="space-y-5">
      {/* Mode Switcher: Real-World Exploration (Default) vs Academic Demonstration */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-xl border border-[#E2E8E5] bg-white p-1">
          <button
            type="button"
            onClick={() => handleSwitchTab("explore")}
            className={`rounded-lg px-4 py-2 text-xs font-semibold transition ${
              activeTab === "explore"
                ? "bg-[#124C46] text-white"
                : "text-[#64748B] hover:text-[#172B2A]"
            }`}
          >
            Explore India
          </button>
          <button
            type="button"
            onClick={() => handleSwitchTab("demo")}
            className={`rounded-lg px-4 py-2 text-xs font-semibold transition ${
              activeTab === "demo"
                ? "bg-[#D97706] text-white"
                : "text-[#64748B] hover:text-[#172B2A]"
            }`}
          >
            Academic Demonstration
          </button>
        </div>
      </div>

      {activeTab === "demo" && (
        <GeofenceAlertsBanner
          activeGeofences={activeGeofences}
          notifications={notifications}
          uncertainBoundary={uncertainBoundary}
          statusNote={statusNote}
          onDismissNotification={(key) =>
            setNotifications((prev) =>
              prev.filter((item) => (item.localKey || item.event_id) !== key),
            )
          }
        />
      )}

      {locationError && (
        <div
          role="alert"
          className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-[#C62838]"
        >
          {locationError}
        </div>
      )}

      {/* Map-First Grid */}
      <div className="grid gap-5 lg:grid-cols-12">
        {/* Interactive Map (8/12) */}
        <div className="space-y-4 lg:col-span-8">
          <SurfaceCard padding="p-3 sm:p-4">
            <LeafletMap
              geofences={mapGeofences}
              facilities={activeTab === "explore" ? visibleFacilities : []}
              searchRadiusOverlay={
                activeTab === "explore" && activeExplorePosition
                  ? {
                      latitude: activeExplorePosition.latitude,
                      longitude: activeExplorePosition.longitude,
                      radius_m: facilityRadiusM,
                    }
                  : null
              }
              position={mapPosition}
              mode={activeTab === "demo" ? "simulation" : "live"}
              positionType={
                activeTab === "demo"
                  ? "simulation"
                  : locationCtx?.selection_kind === "live_gps"
                    ? "gps"
                    : locationCtx?.selection_kind === "map_point"
                      ? "map"
                      : "searched"
              }
              positionLabel={
                activeTab === "demo" ? "" : locationCtx?.destination_label || ""
              }
              legendMode={activeTab === "demo" ? "demo" : "explore"}
              viewTarget={viewTarget}
              focusTrigger={focusTrigger}
              clickable
              onMapClick={(lat, lon) =>
                activeTab === "demo"
                  ? submitSimulatedCoordinates(lat, lon, false)
                  : handleExploreMapClick(lat, lon)
              }
              onViewportChange={activeTab === "explore" ? handleViewportChange : null}
              onRecenter={() => {
                if (mapPosition) {
                  setViewTarget({
                    center: [mapPosition.latitude, mapPosition.longitude],
                    zoom: activeTab === "demo" ? ACTIVE_LOCATION_ZOOM : 13,
                  });
                  setFocusTrigger((prev) => prev + 1);
                }
              }}
              heightClass="h-[400px] sm:h-[500px] lg:h-[580px]"
            />

            {/* Layer Filters */}
            <div className="mt-3 flex flex-wrap items-center justify-between gap-3 px-1 text-xs text-[#64748B]">
              {activeTab === "explore" ? (
                <div className="flex flex-wrap items-center gap-3">
                  <label className="inline-flex items-center gap-1.5 cursor-pointer text-[#172B2A] font-medium">
                    <input
                      type="checkbox"
                      checked={showHospitals}
                      onChange={(e) => setShowHospitals(e.target.checked)}
                      className="accent-[#C62838]"
                    />
                    Hospitals
                  </label>
                  <label className="inline-flex items-center gap-1.5 cursor-pointer text-[#172B2A] font-medium">
                    <input
                      type="checkbox"
                      checked={showPolice}
                      onChange={(e) => setShowPolice(e.target.checked)}
                      className="accent-[#1d4ed8]"
                    />
                    Police Stations
                  </label>
                  <label className="inline-flex items-center gap-1.5 cursor-pointer text-[#172B2A] font-medium">
                    <input
                      type="checkbox"
                      checked={showSafetyZones}
                      onChange={(e) => setShowSafetyZones(e.target.checked)}
                      className="accent-[#124C46]"
                    />
                    Safety Zones
                  </label>
                </div>
              ) : (
                <span className="text-xs text-[#64748B]">
                  Academic Demonstration Mode
                </span>
              )}

              <span className="font-medium text-[#124C46]">
                {activeTab === "explore"
                  ? "Click anywhere on the map to select a location"
                  : "Click anywhere on the map to move the simulated tourist"}
              </span>
            </div>
          </SurfaceCard>

          {selectedZone && (
            <SurfaceCard padding="p-4 sm:p-5">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-base font-bold text-[#172B2A]">
                      {cleanZoneName(selectedZone.name)}
                    </h3>
                    <StatusPill tone={getZoneTone(selectedZone)}>
                      {formatCategoryLabel(selectedZone.zone_category).replace("_", " ")} ·{" "}
                      {selectedZone.severity}
                    </StatusPill>
                    {selectedZone.is_historical && (
                      <StatusPill tone="neutral">Historical Susceptibility</StatusPill>
                    )}
                    {selectedZone.is_derived && (
                      <StatusPill tone="warning">Derived Geometry</StatusPill>
                    )}
                  </div>
                  {selectedZone.hazard_type && (
                    <p className="text-xs font-semibold text-[#124C46]">
                      Hazard: {selectedZone.hazard_type}
                      {selectedZone.source_severity ? ` (${selectedZone.source_severity})` : ""}
                    </p>
                  )}
                  <p className="text-sm text-[#64748B]">
                    {selectedZone.description || "Verified safety zone."}
                  </p>
                  {selectedZone.instructions && (
                    <div className="rounded-xl bg-[#E6EEE9]/60 p-3 text-xs text-[#172B2A]">
                      <strong>Source Precautions:</strong> {selectedZone.instructions}
                    </div>
                  )}
                  {selectedZone.applicability && (
                    <p className="text-xs text-[#172B2A]">
                      <strong>Permit Applicability:</strong> {selectedZone.applicability}
                    </p>
                  )}
                  <div className="flex flex-wrap items-center gap-3 pt-1 text-[11px] text-[#64748B]">
                    {selectedZone.source_name && <span>Source: {selectedZone.source_name}</span>}
                    {selectedZone.effective_at && (
                      <span>Effective: {formatTimestampReadable(selectedZone.effective_at)}</span>
                    )}
                    {selectedZone.expires_at && (
                      <span>Expires: {formatTimestampReadable(selectedZone.expires_at)}</span>
                    )}
                    {selectedZone.source_url && (
                      <a
                        href={selectedZone.source_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="font-semibold text-[#124C46] hover:underline"
                      >
                        Official Source &rarr;
                      </a>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedZone(null)}
                  className="text-xs font-semibold text-[#64748B] hover:text-[#172B2A]"
                >
                  Close
                </button>
              </div>
            </SurfaceCard>
          )}
        </div>

        {/* Right Control Column (4/12) */}
        <div className="space-y-4 lg:col-span-4">
          {activeTab === "explore" ? (
            <>
              {/* 1. Search Destination Across India */}
              <SurfaceCard padding="p-5">
                <h2 className="text-sm font-bold text-[#172B2A]">Search Destination</h2>
                <p className="mt-0.5 mb-3 text-xs text-[#64748B]">
                  Search any city, town, village, district, or landmark across India.
                </p>
                <DestinationSearchBox
                  compact
                  onSelectDestination={handleSelectSearchedDestination}
                />
              </SurfaceCard>

              {/* 2. Use My Location (Live GPS) */}
              <SurfaceCard padding="p-5">
                <h2 className="text-sm font-bold text-[#172B2A]">Use My Location</h2>
                <label className="mt-2.5 flex items-start gap-2.5 rounded-xl border border-[#E2E8E5] bg-[#F7F8F5] p-3 text-xs text-[#172B2A] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={consentChecked}
                    onChange={(e) => setConsentChecked(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded accent-[#124C46]"
                  />
                  <span>
                    I consent to share my browser GPS coordinates to check local conditions and
                    nearby help.
                  </span>
                </label>

                <div className="mt-3 flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={busyAction}
                    onClick={handleUseMyLocation}
                    className="flex-1 inline-flex min-h-[40px] items-center justify-center gap-2 rounded-xl bg-[#124C46] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0E3B36] disabled:opacity-60"
                  >
                    <MapPinIcon className="h-4 w-4" />
                    {busyAction ? "Locating..." : "Use My Location"}
                  </button>
                  {isMonitoring && (
                    <button
                      type="button"
                      onClick={handleStopLiveMonitoring}
                      className="rounded-xl bg-[#C62838] px-3 py-2 text-xs font-semibold text-white"
                    >
                      Stop
                    </button>
                  )}
                </div>
                <p className="mt-2 text-[11px] text-[#64748B]">
                  Status: {locationAvailability}
                  {lastUpdatedAt ? ` · ${lastUpdatedAt}` : ""}
                </p>
              </SurfaceCard>

              {/* 3. Selected Location Info + Weather + Safety Zone Availability */}
              <SurfaceCard padding="p-5">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-sm font-bold text-[#172B2A]">Selected Location</h2>
                  {locationCtx && !locationCtx.is_demo && (
                    <StatusPill
                      tone={locationCtx.selection_kind === "live_gps" ? "success" : "primary"}
                    >
                      {locationCtx.selection_kind === "live_gps"
                        ? "Live GPS"
                        : locationCtx.selection_kind === "map_point"
                          ? "Map Selection"
                          : "Searched Destination"}
                    </StatusPill>
                  )}
                </div>

                {activeExplorePosition ? (
                  <div className="mt-2.5 space-y-3 text-xs">
                    <p className="font-semibold text-[#172B2A]">
                      {locationCtx?.destination_label || "Selected Coordinates"}
                    </p>
                    <p className="font-mono text-[11px] text-[#64748B]">
                      {activeExplorePosition.latitude.toFixed(4)},{" "}
                      {activeExplorePosition.longitude.toFixed(4)}
                    </p>

                    {/* Weather Snapshot */}
                    <div className="rounded-xl bg-[#F7F8F5] p-3">
                      <div className="flex items-center gap-1.5 font-semibold text-[#172B2A]">
                        <SunCloudIcon className="h-4 w-4 text-[#124C46]" />
                        Local Weather
                      </div>
                      {weatherLoading ? (
                        <p className="mt-1 text-[#64748B]">Loading weather...</p>
                      ) : weather?.available ? (
                        <div className="mt-1.5 space-y-0.5 text-[#172B2A]">
                          <p className="font-bold">
                            {formatTemperatureC(weather.temperature_c)} ·{" "}
                            <span className="capitalize font-normal">
                              {weather.weather_description || weather.weather_main}
                            </span>
                          </p>
                          <p className="text-[11px] text-[#64748B]">
                            Humidity {formatHumidity(weather.humidity_pct)} · Wind{" "}
                            {formatWindSpeed(weather.wind_speed_ms)}
                          </p>
                        </div>
                      ) : (
                        <p className="mt-1 text-[#64748B]">Weather unavailable for this point.</p>
                      )}
                    </div>

                    {/* Real Safety Zone Status */}
                    <div className="rounded-xl border border-[#E2E8E5] p-3">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 font-semibold text-[#172B2A]">
                          <ShieldCheckIcon className="h-4 w-4 text-[#124C46]" />
                          Safety Zone Status
                        </div>
                        <select
                          aria-label="Filter safety zone category"
                          value={zoneCategoryFilter}
                          onChange={(e) => setZoneCategoryFilter(e.target.value)}
                          className="rounded-lg border border-[#E2E8E5] bg-white px-2 py-1 text-[11px] font-semibold text-[#172B2A]"
                        >
                          <option value="all">All Zones</option>
                          <option value="advisory">Advisory</option>
                          <option value="caution">Caution</option>
                          <option value="restricted">Restricted</option>
                          <option value="permit_required">Permit Required</option>
                          <option value="other">Other</option>
                        </select>
                      </div>
                      {syncStatus?.synced_at && (
                        <p className="mt-1 text-[10px] text-[#64748B]">
                          Official feed synced: {formatTimestampReadable(syncStatus.synced_at)} (
                          {syncStatus.status})
                        </p>
                      )}
                      {realZonesLoading ? (
                        <p className="mt-2 text-xs text-[#64748B]">
                          Checking verified safety zones...
                        </p>
                      ) : destinationRealGeofences.length === 0 ? (
                        <div className="mt-1.5 space-y-1">
                          <p className="font-medium text-[#172B2A]">
                            No verified safety zone data is currently available for this location.
                          </p>
                          <p className="text-[11px] text-[#64748B]">
                            This does not confirm that the destination is safe.
                          </p>
                        </div>
                      ) : (
                        <div className="mt-2 space-y-2.5">
                          {containingRealGeofences.length > 0 && (
                            <div>
                              <p className="mb-1 text-[11px] font-bold uppercase tracking-wide text-[#C62838]">
                                Affecting Selected Location ({containingRealGeofences.length})
                              </p>
                              <ul className="max-h-36 space-y-1.5 overflow-y-auto">
                                {containingRealGeofences.map((gf) => (
                                  <li key={gf.id}>
                                    <button
                                      type="button"
                                      onClick={() => setSelectedZone(gf)}
                                      className="flex w-full items-center justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50/70 px-2.5 py-1.5 text-left hover:bg-amber-100/70"
                                    >
                                      <span className="truncate font-semibold text-[#172B2A]">
                                        {cleanZoneName(gf.name)}
                                      </span>
                                      <StatusPill tone={getZoneTone(gf)}>
                                        Inside · {formatCategoryLabel(gf.zone_category).replace("_", " ")}
                                      </StatusPill>
                                    </button>
                                  </li>
                                ))}
                              </ul>
                            </div>
                          )}

                          {nearbyRealGeofences.length > 0 && (
                            <div>
                              <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-[#64748B]">
                                Nearby Zones Within 50 km ({nearbyRealGeofences.length})
                              </p>
                              <ul className="max-h-36 space-y-1.5 overflow-y-auto">
                                {nearbyRealGeofences.map((gf) => (
                                  <li key={gf.id}>
                                    <button
                                      type="button"
                                      onClick={() => setSelectedZone(gf)}
                                      className="flex w-full items-center justify-between gap-2 rounded-lg bg-[#F7F8F5] px-2.5 py-1.5 text-left hover:bg-[#E6EEE9]"
                                    >
                                      <span className="truncate font-semibold text-[#172B2A]">
                                        {cleanZoneName(gf.name)}
                                      </span>
                                      <span className="flex shrink-0 items-center gap-1.5">
                                        {typeof gf.distance_m === "number" && (
                                          <span className="text-[10px] font-medium text-[#64748B]">
                                            {formatDistanceM(gf.distance_m)}
                                          </span>
                                        )}
                                        <StatusPill tone={getZoneTone(gf)}>
                                          {formatCategoryLabel(gf.zone_category).replace("_", " ")}
                                        </StatusPill>
                                      </span>
                                    </button>
                                  </li>
                                ))}
                              </ul>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                ) : (
                  <p className="mt-2 text-xs text-[#64748B]">
                    Search a destination, use your live GPS, or click on the map to explore local
                    weather and nearby emergency services.
                  </p>
                )}
              </SurfaceCard>

              {/* 4. Nearby Emergency Facilities Summary */}
              {activeExplorePosition && (
                <SurfaceCard padding="p-5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <HeartPulseIcon className="h-4 w-4 text-[#124C46]" />
                      <h2 className="text-sm font-bold text-[#172B2A]">Nearby Help</h2>
                    </div>
                    <select
                      aria-label="Search radius"
                      value={facilityRadiusM}
                      onChange={(e) => {
                        const r = Number(e.target.value);
                        setFacilityRadiusM(r);
                        loadExploreDataForCoords(
                          activeExplorePosition.latitude,
                          activeExplorePosition.longitude,
                          r,
                        );
                      }}
                      className="rounded-lg border border-[#E2E8E5] bg-white px-2 py-1 text-xs font-semibold text-[#172B2A]"
                    >
                      {FACILITY_RADIUS_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  {facilitiesLoading ? (
                    <div className="mt-3 flex items-center gap-2 text-xs text-[#64748B]">
                      <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-[#124C46] border-t-transparent" />
                      Searching OpenStreetMap...
                    </div>
                  ) : facilitiesRes && !facilitiesRes.available ? (
                    <div className="mt-3 space-y-2 text-xs">
                      <p className="font-medium text-[#D97706]">
                        Nearby hospitals and police stations are temporarily unavailable. Please try
                        again.
                      </p>
                      <button
                        type="button"
                        onClick={() =>
                          loadExploreDataForCoords(
                            activeExplorePosition.latitude,
                            activeExplorePosition.longitude,
                            facilityRadiusM,
                            true,
                          )
                        }
                        className="rounded-lg border border-[#E2E8E5] bg-white px-3 py-1.5 text-xs font-semibold text-[#172B2A] hover:bg-[#F7F8F5]"
                      >
                        Retry
                      </button>
                    </div>
                  ) : visibleFacilities.length === 0 ? (
                    <p className="mt-3 text-xs text-[#64748B]">
                      No mapped hospitals or police stations found within{" "}
                      {(facilityRadiusM / 1000).toFixed(0)} km.
                    </p>
                  ) : (
                    <>
                      <div className="mt-2 flex items-center justify-between text-[11px] text-[#64748B]">
                        <span>{visibleFacilities.length} found</span>
                        {facilitiesRes?.retrieved_at && (
                          <span>Updated {formatTimestampReadable(facilitiesRes.retrieved_at)}</span>
                        )}
                      </div>
                      <ul className="mt-2 max-h-56 divide-y divide-[#E2E8E5] overflow-y-auto text-xs">
                        {visibleFacilities.map((f, idx) => (
                          <li
                            key={`${f.source_id || f.name}-${idx}`}
                            className="flex items-center justify-between gap-2 py-2"
                          >
                            <div className="min-w-0">
                              <p className="truncate font-semibold text-[#172B2A]">{f.name}</p>
                              <p className="text-[11px] text-[#64748B]">
                                {f.category === "hospital" ? "Hospital" : "Police Station"} ·{" "}
                                {formatDistanceM(f.distance_m)}
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={() => {
                                setViewTarget({ center: [f.latitude, f.longitude], zoom: 16 });
                                setFocusTrigger((n) => n + 1);
                              }}
                              className="shrink-0 rounded-lg border border-[#E2E8E5] px-2 py-1 text-[11px] font-semibold text-[#124C46] hover:bg-[#E6EEE9]"
                            >
                              Focus
                            </button>
                          </li>
                        ))}
                      </ul>
                    </>
                  )}
                </SurfaceCard>
              )}
            </>
          ) : (
            /* Academic Demonstration Tab */
            <>
              <SurfaceCard padding="p-5">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-sm font-bold text-[#172B2A]">Academic Demonstration</h2>
                  <StatusPill tone="warning">Simulated</StatusPill>
                </div>
                <p className="mt-1 text-xs text-[#64748B]">
                  Synthetic destinations and safety zones for academic testing only.
                </p>

                <div className="mt-3 space-y-3">
                  <div>
                    <label
                      htmlFor="demo-dest-select"
                      className="block text-xs font-semibold text-[#64748B]"
                    >
                      Demo Destination
                    </label>
                    <select
                      id="demo-dest-select"
                      value={selectedDestId}
                      onChange={(e) => handleDestinationChange(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-[#E2E8E5] bg-white px-3 py-2 text-xs font-semibold text-[#172B2A]"
                    >
                      {DEMO_DESTINATIONS.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-1.5">
                    <button
                      type="button"
                      disabled={busyAction}
                      onClick={() =>
                        submitSimulatedCoordinates(
                          selectedDest.presets.insideCircle.latitude,
                          selectedDest.presets.insideCircle.longitude,
                          true,
                          "insideCircle",
                        )
                      }
                      className="flex w-full items-center justify-between rounded-xl border border-[#E2E8E5] bg-[#F7F8F5] px-3 py-2 text-left text-xs font-semibold text-[#172B2A] hover:bg-[#E6EEE9]"
                    >
                      <span>{presetLabels.circle}</span>
                      <span className="text-[#124C46]">&rarr;</span>
                    </button>
                    <button
                      type="button"
                      disabled={busyAction}
                      onClick={() =>
                        submitSimulatedCoordinates(
                          selectedDest.presets.insidePolygon.latitude,
                          selectedDest.presets.insidePolygon.longitude,
                          true,
                          "insidePolygon",
                        )
                      }
                      className="flex w-full items-center justify-between rounded-xl border border-[#E2E8E5] bg-[#F7F8F5] px-3 py-2 text-left text-xs font-semibold text-[#172B2A] hover:bg-[#E6EEE9]"
                    >
                      <span>{presetLabels.polygon}</span>
                      <span className="text-[#124C46]">&rarr;</span>
                    </button>
                    <button
                      type="button"
                      disabled={busyAction}
                      onClick={() =>
                        submitSimulatedCoordinates(
                          selectedDest.presets.outside.latitude,
                          selectedDest.presets.outside.longitude,
                          true,
                          "outside",
                        )
                      }
                      className="flex w-full items-center justify-between rounded-xl border border-[#E2E8E5] bg-white px-3 py-2 text-left text-xs font-semibold text-[#64748B] hover:bg-[#F7F8F5] hover:text-[#172B2A]"
                    >
                      <span>{presetLabels.outside}</span>
                      <span>&rarr;</span>
                    </button>
                  </div>

                  <form onSubmit={handleManualSimulationSubmit} className="space-y-2 border-t border-[#E2E8E5] pt-3">
                    <p className="text-xs font-semibold text-[#172B2A]">
                      Custom Simulated Coordinates
                    </p>
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="text"
                        value={simLatInput}
                        onChange={(e) => setSimLatInput(e.target.value)}
                        aria-label="Simulated latitude"
                        className="rounded-xl border border-[#E2E8E5] bg-white px-3 py-1.5 text-xs"
                      />
                      <input
                        type="text"
                        value={simLonInput}
                        onChange={(e) => setSimLonInput(e.target.value)}
                        aria-label="Simulated longitude"
                        className="rounded-xl border border-[#E2E8E5] bg-white px-3 py-1.5 text-xs"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={busyAction}
                      className="w-full rounded-xl bg-[#124C46] px-3 py-2 text-xs font-semibold text-white hover:bg-[#0E3B36]"
                    >
                      Apply Simulated Coordinates
                    </button>
                  </form>

                  <button
                    type="button"
                    onClick={handleResetSimulation}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#64748B] hover:text-[#172B2A]"
                  >
                    <RefreshIcon className="h-3.5 w-3.5" /> Reset Demo Session
                  </button>
                </div>
              </SurfaceCard>

              <SurfaceCard padding="p-5">
                <h2 className="text-sm font-bold text-[#172B2A]">
                  Synthetic Safety Zones ({demoGeofences.length})
                </h2>
                <div className="mt-3 max-h-56 space-y-2 overflow-y-auto pr-1">
                  {demoGeofences.map((gf) => (
                    <button
                      key={gf.id}
                      type="button"
                      onClick={() => {
                        setSelectedZone(gf);
                        if (gf.geofence_type === "circle" && gf.center) {
                          setViewTarget({
                            center: [gf.center.latitude, gf.center.longitude],
                            zoom: 15,
                          });
                          setFocusTrigger((n) => n + 1);
                        }
                      }}
                      className="w-full rounded-xl border border-[#E2E8E5] bg-white p-2.5 text-left text-xs hover:bg-[#F7F8F5]"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate font-semibold text-[#172B2A]">
                          {cleanZoneName(gf.name)}
                        </span>
                        <StatusPill tone={getZoneTone(gf)}>
                          {formatCategoryLabel(gf.zone_category)}
                        </StatusPill>
                      </div>
                    </button>
                  ))}
                </div>
              </SurfaceCard>
            </>
          )}
        </div>
      </div>

      {activeTab === "demo" && (
        <Disclosure
          title="Simulated Safety Zone Event Log"
          subtitle={`${events.length} recorded event(s)`}
        >
          {events.length === 0 ? (
            <p className="text-xs text-[#64748B]">No simulated entry or exit events recorded yet.</p>
          ) : (
            <ul className="max-h-48 space-y-1.5 overflow-y-auto text-xs">
              {events.map((ev) => (
                <li
                  key={ev.id}
                  className="flex items-center justify-between gap-2 rounded-lg border border-[#E2E8E5] bg-white px-3 py-2"
                >
                  <span className="font-medium text-[#172B2A]">
                    {ev.event_type === "entry" ? "Entered" : "Exited"}{" "}
                    {cleanZoneName(ev.geofence_name)}
                  </span>
                  <span className="text-[#64748B]">
                    {ev.created_at ? new Date(ev.created_at).toLocaleTimeString() : ""}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Disclosure>
      )}
    </div>
  );
}

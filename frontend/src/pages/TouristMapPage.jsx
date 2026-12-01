import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import ErrorState from "../components/ErrorState";
import GeofenceAlertsBanner from "../components/GeofenceAlertsBanner";
import { MapPinIcon, RefreshIcon, ShieldCheckIcon } from "../components/Icons";
import LeafletMap from "../components/LeafletMap";
import LoadingState from "../components/LoadingState";
import { Disclosure, StatusPill, SurfaceCard } from "../components/ui/Primitives";
import { useAuth } from "../context/AuthContext";
import {
  extractErrorMessage,
  fetchActiveGeofences,
  fetchCurrentLocationSession,
  fetchMyGeofenceEvents,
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

  const [mode, setMode] = useState("live"); // "live" | "simulation"
  const [consentChecked, setConsentChecked] = useState(false);
  const [geocodeConsent, setGeocodeConsent] = useState(false);

  const [initialLoading, setInitialLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [geofences, setGeofences] = useState([]);
  const [selectedZone, setSelectedZone] = useState(null);
  const [events, setEvents] = useState([]);
  const [session, setSession] = useState(null);
  const [position, setPosition] = useState(null);
  const [activeGeofences, setActiveGeofences] = useState([]);
  const [notifications, setNotifications] = useState([]);
  const [uncertainBoundary, setUncertainBoundary] = useState(false);
  const [statusNote, setStatusNote] = useState("");

  const [isMonitoring, setIsMonitoring] = useState(false);
  const [locationAvailability, setLocationAvailability] = useState("Idle (not started)");
  const [locationError, setLocationError] = useState("");
  const [lastUpdatedAt, setLastUpdatedAt] = useState("");

  const [selectedDestId, setSelectedDestId] = useState(DEMO_DESTINATIONS[0].id);
  const [simLatInput, setSimLatInput] = useState(
    String(DEMO_DESTINATIONS[0].presets.outside.latitude),
  );
  const [simLonInput, setSimLonInput] = useState(
    String(DEMO_DESTINATIONS[0].presets.outside.longitude),
  );

  const [geocodeResult, setGeocodeResult] = useState(null);
  const [geocodeLoading, setGeocodeLoading] = useState(false);
  const [busyAction, setBusyAction] = useState(false);

  const [viewTarget, setViewTarget] = useState(null);
  const [focusTrigger, setFocusTrigger] = useState(0);

  const watchIdRef = useRef(null);
  const lastSentMsRef = useRef(0);
  const hasCenteredOnceRef = useRef(false);
  const sessionRef = useRef(null);

  useEffect(() => {
    sessionRef.current = session;
  }, [session]);

  const stopWatcher = useCallback(() => {
    watchIdRef.current = clearLocationWatcher(watchIdRef.current);
    setIsMonitoring(false);
  }, []);

  useEffect(() => {
    if (!user) {
      stopWatcher();
    }
    return () => {
      watchIdRef.current = clearLocationWatcher(watchIdRef.current);
    };
  }, [user, stopWatcher]);

  const loadEvents = useCallback(async () => {
    const res = await fetchMyGeofenceEvents(1, 15);
    if (res.ok && res.data?.items) {
      setEvents(res.data.items);
    }
  }, []);

  const loadInitialData = useCallback(async () => {
    setInitialLoading(true);
    setLoadError("");
    const [gfRes, sessRes, evtRes] = await Promise.all([
      fetchActiveGeofences(),
      fetchCurrentLocationSession(),
      fetchMyGeofenceEvents(1, 15),
    ]);

    if (!gfRes.ok) {
      setLoadError(extractErrorMessage(gfRes, "Unable to load safety zones."));
      setInitialLoading(false);
      return;
    }

    setGeofences(gfRes.data?.items || []);
    if (evtRes.ok && evtRes.data?.items) {
      setEvents(evtRes.data.items);
    }

    if (sessRes.ok && sessRes.data?.session) {
      const activeSess = sessRes.data.session;
      setSession(activeSess);
      setMode(activeSess.mode === "simulation" ? "simulation" : "live");
      if (activeSess.mode === "live" && activeSess.consent_granted) {
        setConsentChecked(true);
      }
      setActiveGeofences(sessRes.data.active_geofences || []);
      if (
        typeof activeSess.latest_latitude === "number" &&
        typeof activeSess.latest_longitude === "number"
      ) {
        setPosition({
          latitude: activeSess.latest_latitude,
          longitude: activeSess.latest_longitude,
          accuracy_m: activeSess.latest_accuracy_m,
        });
        setLocationAvailability("Restored active session");
        setLastUpdatedAt(
          activeSess.latest_position_at
            ? new Date(activeSess.latest_position_at).toLocaleTimeString()
            : "",
        );
        setViewTarget({
          center: [activeSess.latest_latitude, activeSess.latest_longitude],
          zoom: ACTIVE_LOCATION_ZOOM,
        });
        setFocusTrigger((prev) => prev + 1);
        hasCenteredOnceRef.current = true;
      }
    }

    setInitialLoading(false);
  }, []);

  useEffect(() => {
    loadInitialData();
  }, [loadInitialData]);

  const pushPositionToBackend = useCallback(
    async (targetSessionId, lat, lon, accuracyM = null, clientTsIso = null) => {
      const res = await submitSessionPosition(targetSessionId, {
        latitude: lat,
        longitude: lon,
        accuracy_m: accuracyM,
        client_timestamp: clientTsIso,
      });

      if (!res.ok) {
        setLocationError(extractErrorMessage(res, "Failed to evaluate location against safety zones."));
        return false;
      }

      const payload = res.data;
      setSession(payload.session);
      setPosition({
        latitude: lat,
        longitude: lon,
        accuracy_m: accuracyM,
      });
      setActiveGeofences(payload.active_geofences || []);
      setUncertainBoundary(Boolean(payload.uncertain_boundary));
      setStatusNote(payload.status_note || "");
      setLastUpdatedAt(new Date().toLocaleTimeString());
      setLocationError("");

      if (!hasCenteredOnceRef.current) {
        hasCenteredOnceRef.current = true;
        setViewTarget({ center: [lat, lon], zoom: ACTIVE_LOCATION_ZOOM });
        setFocusTrigger((prev) => prev + 1);
      }

      if (Array.isArray(payload.events_created) && payload.events_created.length > 0) {
        const stamped = payload.events_created.map((evt) => ({
          ...evt,
          localKey: `evt-${evt.event_id}-${Date.now()}`,
        }));
        setNotifications((prev) => [...stamped, ...prev].slice(0, 5));
        await loadEvents();
      }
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
    setActiveGeofences([]);
    setUncertainBoundary(false);
    setStatusNote("");
    return res.data;
  }, []);

  const handleSingleGpsCapture = async () => {
    setLocationError("");
    const support = checkGeolocationSupport();
    if (!support.supported || !support.secureContext) {
      setLocationAvailability("Unavailable");
      setLocationError(support.message);
      return;
    }
    if (!consentChecked) {
      setLocationError("Please confirm location consent before sharing your GPS position.");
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
          isPoorAccuracy(accuracy) ? "Available (Low GPS accuracy > 150 m)" : "Available (Live GPS)",
        );
        lastSentMsRef.current = Date.now();
        await pushPositionToBackend(
          activeSess.id,
          latitude,
          longitude,
          accuracy,
          new Date(geoPos.timestamp).toISOString(),
        );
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

  const handleStartLiveMonitoring = async () => {
    setLocationError("");
    const support = checkGeolocationSupport();
    if (!support.supported || !support.secureContext) {
      setLocationAvailability("Unavailable");
      setLocationError(support.message);
      return;
    }
    if (!consentChecked) {
      setLocationError("Please confirm location consent before starting live monitoring.");
      return;
    }

    setBusyAction(true);
    const activeSess = await ensureActiveSession("live", true);
    if (!activeSess) {
      setBusyAction(false);
      return;
    }

    stopWatcher();
    setIsMonitoring(true);
    setLocationAvailability("Monitoring live GPS...");

    const onGeoSuccess = async (geoPos) => {
      const nowMs = Date.now();
      const { latitude, longitude, accuracy } = geoPos.coords;
      setLocationAvailability(
        isPoorAccuracy(accuracy) ? "Monitoring (Low GPS accuracy > 150 m)" : "Monitoring (Live GPS active)",
      );

      if (shouldThrottlePositionSend(lastSentMsRef.current, nowMs)) return;
      lastSentMsRef.current = nowMs;
      const currentSess = sessionRef.current;
      if (currentSess?.id && currentSess.is_active && currentSess.mode === "live") {
        await pushPositionToBackend(
          currentSess.id,
          latitude,
          longitude,
          accuracy,
          new Date(geoPos.timestamp).toISOString(),
        );
      }
    };

    const onGeoError = (geoErr) => {
      setLocationAvailability("Unavailable");
      setLocationError(mapGeolocationError(geoErr));
    };

    navigator.geolocation.getCurrentPosition(
      async (initialPos) => {
        lastSentMsRef.current = Date.now();
        await pushPositionToBackend(
          activeSess.id,
          initialPos.coords.latitude,
          initialPos.coords.longitude,
          initialPos.coords.accuracy,
          new Date(initialPos.timestamp).toISOString(),
        );
        setBusyAction(false);
      },
      (err) => {
        onGeoError(err);
        setBusyAction(false);
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 },
    );

    watchIdRef.current = navigator.geolocation.watchPosition(onGeoSuccess, onGeoError, {
      enableHighAccuracy: true,
      timeout: 12000,
      maximumAge: 3000,
    });
  };

  const handleStopMonitoring = async () => {
    stopWatcher();
    setLocationAvailability("Stopped");
    setLocationError("");
    const current = sessionRef.current;
    if (current?.id && current.is_active) {
      await stopLocationSession(current.id);
    }
    setSession(null);
    sessionRef.current = null;
    setPosition(null);
    setActiveGeofences([]);
    setUncertainBoundary(false);
    setStatusNote("Location monitoring stopped and latest coordinates cleared.");
    hasCenteredOnceRef.current = false;
  };

  const handleSwitchMode = async (nextMode) => {
    if (nextMode === mode) return;
    stopWatcher();
    setLocationError("");
    setGeocodeResult(null);

    const current = sessionRef.current;
    if (current?.id && current.is_active) {
      await stopLocationSession(current.id);
    }

    setMode(nextMode);
    setSession(null);
    sessionRef.current = null;
    setPosition(null);
    setActiveGeofences([]);
    setNotifications([]);
    setUncertainBoundary(false);
    hasCenteredOnceRef.current = false;

    if (nextMode === "simulation") {
      const dest = DEMO_DESTINATIONS.find((d) => d.id === selectedDestId) || DEMO_DESTINATIONS[0];
      setLocationAvailability("Simulation Mode Ready");
      setStatusNote("Select a safety zone preset or click anywhere on the map to simulate movement.");
      setViewTarget({ center: dest.center, zoom: dest.zoom });
      setFocusTrigger((prev) => prev + 1);
    } else {
      setLocationAvailability("Idle (live GPS not started)");
      setStatusNote("");
    }
  };

  const submitSimulatedCoordinates = async (lat, lon, reFocus = false) => {
    setLocationError("");
    setBusyAction(true);
    const activeSess = await ensureActiveSession("simulation", false);
    if (!activeSess) {
      setBusyAction(false);
      return;
    }

    setSimLatInput(String(Number(lat).toFixed(5)));
    setSimLonInput(String(Number(lon).toFixed(5)));
    setLocationAvailability("Simulation Mode Active");

    if (reFocus) {
      hasCenteredOnceRef.current = true;
      setViewTarget({ center: [lat, lon], zoom: ACTIVE_LOCATION_ZOOM });
      setFocusTrigger((prev) => prev + 1);
    }

    await pushPositionToBackend(activeSess.id, lat, lon, 5.0, new Date().toISOString());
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
    setPosition(null);
    setActiveGeofences([]);
    setNotifications([]);
    setGeocodeResult(null);
    setLocationError("");
    hasCenteredOnceRef.current = false;
    const dest = DEMO_DESTINATIONS.find((d) => d.id === selectedDestId) || DEMO_DESTINATIONS[0];
    setViewTarget({ center: dest.center, zoom: dest.zoom });
    setFocusTrigger((prev) => prev + 1);
    setStatusNote("Demonstration session reset. Select a preset or click the map to begin.");
  };

  const handleReverseGeocode = async () => {
    if (!position) return;
    if (!geocodeConsent) {
      setLocationError("Check external lookup consent before looking up an address.");
      return;
    }
    setGeocodeLoading(true);
    setLocationError("");
    const res = await reverseGeocodeCoordinates({
      latitude: position.latitude,
      longitude: position.longitude,
      consent_granted: true,
    });
    setGeocodeLoading(false);
    if (!res.ok) {
      setLocationError(extractErrorMessage(res, "Address lookup failed."));
      return;
    }
    setGeocodeResult(res.data);
  };

  const handleFocusZone = (gf) => {
    setSelectedZone(gf);
    if (gf.geofence_type === "circle" && gf.center) {
      setViewTarget({ center: [gf.center.latitude, gf.center.longitude], zoom: 15 });
      setFocusTrigger((prev) => prev + 1);
    } else if (Array.isArray(gf.polygon_vertices) && gf.polygon_vertices.length > 0) {
      const avgLat =
        gf.polygon_vertices.reduce((s, v) => s + v.latitude, 0) / gf.polygon_vertices.length;
      const avgLon =
        gf.polygon_vertices.reduce((s, v) => s + v.longitude, 0) / gf.polygon_vertices.length;
      setViewTarget({ center: [avgLat, avgLon], zoom: 15 });
      setFocusTrigger((prev) => prev + 1);
    }
  };

  const selectedDest = DEMO_DESTINATIONS.find((d) => d.id === selectedDestId) || DEMO_DESTINATIONS[0];

  // Dynamically derive plain-language labels for the selected destination's circular & polygon presets
  const presetLabels = useMemo(() => {
    const destShort = selectedDest.label.split(",")[0].split("(")[0].trim().toLowerCase();
    const matching = geofences.filter((g) => {
      const text = `${g.destination_label || ""} ${g.name || ""}`.toLowerCase();
      return text.includes(destShort);
    });
    const circleZone = matching.find((g) => g.geofence_type === "circle");
    const polygonZone = matching.find((g) => g.geofence_type === "polygon");
    return {
      circle: circleZone
        ? `Enter ${formatCategoryLabel(circleZone.zone_category)} Zone`
        : "Enter Primary Safety Zone",
      polygon: polygonZone
        ? `Enter ${formatCategoryLabel(polygonZone.zone_category)} Zone`
        : "Enter Secondary Safety Zone",
      outside: "Move Outside Safety Zones",
    };
  }, [geofences, selectedDest]);

  if (initialLoading) {
    return <LoadingState message="Loading interactive map and safety zones..." />;
  }

  if (loadError) {
    return <ErrorState title="Could not load map" message={loadError} onRetry={loadInitialData} />;
  }

  return (
    <div className="space-y-5">
      {/* Entry / Exit & Active Safety Zone Alerts */}
      <GeofenceAlertsBanner
        activeGeofences={activeGeofences}
        notifications={notifications}
        uncertainBoundary={uncertainBoundary}
        statusNote={statusNote}
        onDismissNotification={(key) =>
          setNotifications((prev) => prev.filter((item) => (item.localKey || item.event_id) !== key))
        }
      />

      {locationError && (
        <div
          role="alert"
          className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-[#C62838]"
        >
          {locationError}
        </div>
      )}

      {/* Map-First Grid: Large Interactive Map + Compact Control Sidebar */}
      <div className="grid gap-5 lg:grid-cols-12">
        {/* Map Column (8/12) */}
        <div className="space-y-4 lg:col-span-8">
          <SurfaceCard padding="p-3 sm:p-4">
            <LeafletMap
              geofences={geofences}
              position={position}
              mode={mode}
              viewTarget={viewTarget}
              focusTrigger={focusTrigger}
              clickable={mode === "simulation"}
              onMapClick={(lat, lon) => submitSimulatedCoordinates(lat, lon, false)}
              onRecenter={() => {
                if (position) {
                  setViewTarget({
                    center: [position.latitude, position.longitude],
                    zoom: ACTIVE_LOCATION_ZOOM,
                  });
                  setFocusTrigger((prev) => prev + 1);
                }
              }}
              heightClass="h-[380px] sm:h-[480px] lg:h-[560px]"
            />

            {/* Simple Map Legend */}
            <div className="mt-3 flex flex-wrap items-center justify-between gap-3 px-1 text-xs text-[#64748B]">
              <div className="flex flex-wrap items-center gap-4">
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full bg-[#C62838]" /> Restricted Zone
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full bg-[#D97706]" /> Caution Zone
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full bg-[#124C46]" /> Advisory / Demo Zone
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full bg-sky-600" /> Your Position
                </span>
              </div>
              {mode === "simulation" && (
                <span className="font-medium text-[#124C46]">
                  Tip: Click anywhere on the map to move your simulated position
                </span>
              )}
            </div>
          </SurfaceCard>

          {/* Selected Zone Details (when a zone is clicked from the list) */}
          {selectedZone && (
            <SurfaceCard padding="p-4 sm:p-5">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-base font-bold text-[#172B2A]">
                      {cleanZoneName(selectedZone.name)}
                    </h3>
                    <StatusPill tone={getZoneTone(selectedZone)}>
                      {formatCategoryLabel(selectedZone.zone_category)} · {selectedZone.severity}
                    </StatusPill>
                    {selectedZone.is_demo && <StatusPill tone="neutral">Demo Zone</StatusPill>}
                  </div>
                  <p className="mt-1.5 text-sm text-[#64748B]">
                    {selectedZone.description || "Active safety zone monitored on the map."}
                  </p>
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

        {/* Compact Control Panel (4/12) */}
        <div className="space-y-4 lg:col-span-4">
          <SurfaceCard padding="p-5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-[#172B2A]">Location Mode</h2>
              <StatusPill tone={mode === "simulation" ? "warning" : "primary"}>
                {mode === "simulation" ? "Demonstration" : "Live GPS"}
              </StatusPill>
            </div>

            {/* Mode Switch */}
            <div className="mt-3 grid grid-cols-2 gap-1.5 rounded-xl bg-[#F7F8F5] p-1">
              <button
                type="button"
                onClick={() => handleSwitchMode("live")}
                className={`rounded-lg py-2 text-xs font-semibold transition ${
                  mode === "live"
                    ? "bg-white text-[#124C46] shadow-sm"
                    : "text-[#64748B] hover:text-[#172B2A]"
                }`}
              >
                Current Location
              </button>
              <button
                type="button"
                onClick={() => handleSwitchMode("simulation")}
                className={`rounded-lg py-2 text-xs font-semibold transition ${
                  mode === "simulation"
                    ? "bg-white text-[#124C46] shadow-sm"
                    : "text-[#64748B] hover:text-[#172B2A]"
                }`}
              >
                Demo Mode
              </button>
            </div>

            {mode === "live" ? (
              <div className="mt-4 space-y-3">
                <label className="flex items-start gap-2.5 rounded-xl border border-[#E2E8E5] bg-[#F7F8F5] p-3 text-xs text-[#172B2A] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={consentChecked}
                    onChange={(e) => setConsentChecked(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded border-[#E2E8E5] accent-[#124C46]"
                  />
                  <span>
                    I consent to share my browser GPS coordinates to check nearby safety zones.
                  </span>
                </label>

                <div className="flex flex-col gap-2">
                  <button
                    type="button"
                    disabled={busyAction}
                    onClick={handleSingleGpsCapture}
                    className="flex min-h-[40px] items-center justify-center gap-2 rounded-xl bg-[#124C46] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#0E3B36] disabled:opacity-60"
                  >
                    <MapPinIcon className="h-4 w-4" />
                    Check My Current Location
                  </button>

                  {!isMonitoring ? (
                    <button
                      type="button"
                      disabled={busyAction}
                      onClick={handleStartLiveMonitoring}
                      className="flex min-h-[40px] items-center justify-center gap-2 rounded-xl border border-[#E2E8E5] bg-white px-4 py-2 text-xs font-semibold text-[#172B2A] transition hover:bg-[#F7F8F5] disabled:opacity-60"
                    >
                      Start Live Monitoring
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={handleStopMonitoring}
                      className="flex min-h-[40px] items-center justify-center gap-2 rounded-xl bg-[#C62838] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#A51E2C]"
                    >
                      Stop Monitoring
                    </button>
                  )}
                </div>

                <p className="text-xs text-[#64748B]">
                  Status: <span className="font-medium text-[#172B2A]">{locationAvailability}</span>
                  {lastUpdatedAt ? ` · ${lastUpdatedAt}` : ""}
                </p>
              </div>
            ) : (
              <div className="mt-4 space-y-3">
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
                  <p className="text-xs font-semibold text-[#64748B]">Quick Zone Simulation</p>
                  <button
                    type="button"
                    disabled={busyAction}
                    onClick={() =>
                      submitSimulatedCoordinates(
                        selectedDest.presets.insideCircle.latitude,
                        selectedDest.presets.insideCircle.longitude,
                        true,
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
                      )
                    }
                    className="flex w-full items-center justify-between rounded-xl border border-[#E2E8E5] bg-white px-3 py-2 text-left text-xs font-semibold text-[#64748B] hover:bg-[#F7F8F5] hover:text-[#172B2A]"
                  >
                    <span>{presetLabels.outside}</span>
                    <span>&rarr;</span>
                  </button>
                </div>

                <button
                  type="button"
                  onClick={handleResetSimulation}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#64748B] hover:text-[#172B2A]"
                >
                  <RefreshIcon className="h-3.5 w-3.5" /> Reset Demo Session
                </button>
              </div>
            )}
          </SurfaceCard>

          {/* Active Safety Zones List */}
          <SurfaceCard padding="p-5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ShieldCheckIcon className="h-4 w-4 text-[#124C46]" />
                <h2 className="text-sm font-bold text-[#172B2A]">
                  Safety Zones ({geofences.length})
                </h2>
              </div>
            </div>
            <div className="mt-3 max-h-64 space-y-2 overflow-y-auto pr-1">
              {geofences.length === 0 ? (
                <p className="text-xs text-[#64748B]">No active safety zones configured.</p>
              ) : (
                geofences.map((gf) => (
                  <button
                    key={gf.id}
                    type="button"
                    onClick={() => handleFocusZone(gf)}
                    className={`w-full rounded-xl border p-3 text-left transition ${
                      selectedZone?.id === gf.id
                        ? "border-[#124C46] bg-[#E6EEE9]/60"
                        : "border-[#E2E8E5] bg-white hover:bg-[#F7F8F5]"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-xs font-semibold text-[#172B2A]">
                        {cleanZoneName(gf.name)}
                      </span>
                      <StatusPill tone={getZoneTone(gf)}>
                        {formatCategoryLabel(gf.zone_category)}
                      </StatusPill>
                    </div>
                    {gf.destination_label && (
                      <p className="mt-1 text-[11px] text-[#64748B]">{gf.destination_label}</p>
                    )}
                  </button>
                ))
              )}
            </div>
          </SurfaceCard>
        </div>
      </div>

      {/* Expandable Academic & Technical Details */}
      <Disclosure
        title="Technical & Demonstration Details"
        subtitle="Custom coordinates, address lookup, and safety zone event log"
      >
        <div className="grid gap-6 md:grid-cols-2">
          <div className="space-y-4">
            <div>
              <h3 className="text-xs font-bold uppercase tracking-wide text-[#64748B]">
                Current Position Telemetry
              </h3>
              <p className="mt-1 font-mono text-xs text-[#172B2A]">
                {position
                  ? `Lat ${position.latitude.toFixed(5)}, Lon ${position.longitude.toFixed(5)}${
                      typeof position.accuracy_m === "number"
                        ? ` (±${Math.round(position.accuracy_m)} m)`
                        : ""
                    }`
                  : "No active coordinates"}
              </p>
              {session?.id && (
                <p className="mt-0.5 text-xs text-[#64748B]">
                  Session #{session.id} · Mode: {session.mode}
                </p>
              )}
            </div>

            {mode === "simulation" && (
              <form onSubmit={handleManualSimulationSubmit} className="space-y-2">
                <p className="text-xs font-semibold text-[#172B2A]">Custom Simulated Coordinates</p>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={simLatInput}
                    onChange={(e) => setSimLatInput(e.target.value)}
                    aria-label="Simulated latitude"
                    placeholder="Latitude"
                    className="rounded-xl border border-[#E2E8E5] bg-white px-3 py-1.5 text-xs text-[#172B2A]"
                  />
                  <input
                    type="text"
                    value={simLonInput}
                    onChange={(e) => setSimLonInput(e.target.value)}
                    aria-label="Simulated longitude"
                    placeholder="Longitude"
                    className="rounded-xl border border-[#E2E8E5] bg-white px-3 py-1.5 text-xs text-[#172B2A]"
                  />
                </div>
                <button
                  type="submit"
                  disabled={busyAction}
                  className="rounded-xl bg-[#124C46] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#0E3B36]"
                >
                  Apply Coordinates
                </button>
              </form>
            )}

            {position && (
              <div className="space-y-2 border-t border-[#E2E8E5] pt-3">
                <label className="flex items-center gap-2 text-xs text-[#64748B]">
                  <input
                    type="checkbox"
                    checked={geocodeConsent}
                    onChange={(e) => setGeocodeConsent(e.target.checked)}
                    className="h-3.5 w-3.5 accent-[#124C46]"
                  />
                  Consent to send coordinates to OpenStreetMap Nominatim for address lookup
                </label>
                <button
                  type="button"
                  disabled={geocodeLoading}
                  onClick={handleReverseGeocode}
                  className="rounded-xl border border-[#E2E8E5] bg-white px-3 py-1.5 text-xs font-semibold text-[#172B2A] hover:bg-[#F7F8F5]"
                >
                  {geocodeLoading ? "Looking up..." : "Lookup Address"}
                </button>
                {geocodeResult?.display_name && (
                  <p className="text-xs text-[#172B2A]">{geocodeResult.display_name}</p>
                )}
              </div>
            )}
          </div>

          <div>
            <h3 className="text-xs font-bold uppercase tracking-wide text-[#64748B]">
              Recent Safety Zone Event Log
            </h3>
            {events.length === 0 ? (
              <p className="mt-2 text-xs text-[#64748B]">No entry or exit events recorded yet.</p>
            ) : (
              <ul className="mt-2 max-h-48 space-y-1.5 overflow-y-auto text-xs">
                {events.map((ev) => (
                  <li
                    key={ev.id}
                    className="flex items-center justify-between gap-2 rounded-lg bg-white px-3 py-2 border border-[#E2E8E5]"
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
          </div>
        </div>
      </Disclosure>
    </div>
  );
}

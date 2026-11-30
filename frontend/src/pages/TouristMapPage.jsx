import { useCallback, useEffect, useRef, useState } from "react";

import ErrorState from "../components/ErrorState";
import GeofenceAlertsBanner from "../components/GeofenceAlertsBanner";
import LeafletMap from "../components/LeafletMap";
import LoadingState from "../components/LoadingState";
import SosModal from "../components/SosModal";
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

export default function TouristMapPage() {
  const { user } = useAuth();

  const [mode, setMode] = useState("live"); // "live" | "simulation"
  const [consentChecked, setConsentChecked] = useState(false);
  const [geocodeConsent, setGeocodeConsent] = useState(false);

  const [initialLoading, setInitialLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [geofences, setGeofences] = useState([]);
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

  // Clear watcher when component unmounts or user logs out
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
      setLoadError(extractErrorMessage(gfRes, "Unable to load geofences."));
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
        setLocationError(extractErrorMessage(res, "Failed to evaluate location against geofences."));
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

  const ensureActiveSession = useCallback(
    async (desiredMode, hasConsent) => {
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
    },
    [],
  );

  const handleSingleGpsCapture = async () => {
    setLocationError("");
    const support = checkGeolocationSupport();
    if (!support.supported || !support.secureContext) {
      setLocationAvailability("Unavailable");
      setLocationError(support.message);
      return;
    }
    if (!consentChecked) {
      setLocationError("Please review and check the location consent confirmation first.");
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
          isPoorAccuracy(accuracy)
            ? "Available (Low GPS accuracy > 150 m)"
            : "Available (Live GPS)",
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
      setLocationError("Explicit location consent is required before starting live monitoring.");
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
        isPoorAccuracy(accuracy)
          ? "Monitoring (Low GPS accuracy > 150 m)"
          : "Monitoring (Live GPS active)",
      );

      if (shouldThrottlePositionSend(lastSentMsRef.current, nowMs)) {
        return;
      }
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
      setStatusNote("Click a demonstration preset or click anywhere on the map to move the simulated tourist.");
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

  const handleDestinationChange = async (destId) => {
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
      setLocationError(
        "Check external lookup consent before sending coordinates to OpenStreetMap Nominatim.",
      );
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
      setLocationError(extractErrorMessage(res, "Reverse geocoding request failed."));
      return;
    }
    setGeocodeResult(res.data);
  };

  if (initialLoading) {
    return (
      <main className="mx-auto max-w-6xl px-4 py-10 sm:px-6 lg:px-8">
        <LoadingState message="Loading interactive map and demonstration geofences..." />
      </main>
    );
  }

  if (loadError) {
    return (
      <main className="mx-auto max-w-4xl px-4 py-10 sm:px-6 lg:px-8">
        <ErrorState title="Could not load map workspace" message={loadError} onRetry={loadInitialData} />
      </main>
    );
  }

  const selectedDest =
    DEMO_DESTINATIONS.find((d) => d.id === selectedDestId) || DEMO_DESTINATIONS[0];

  return (
    <main className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
      {mode === "simulation" && (
        <div
          role="region"
          aria-label="Simulation Mode Banner"
          className="rounded-xl border-2 border-amber-400 bg-amber-100 px-4 py-3 text-center text-sm font-bold tracking-wide text-amber-950 shadow-sm"
        >
          SIMULATION MODE &mdash; DEMONSTRATION DATA (Synthetic coordinates &amp; demo geofences only)
        </div>
      )}

      <header className="flex flex-col gap-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-teal-700">
            Module 4 &bull; Location &amp; Geofencing Monitor
          </p>
          <h1 className="mt-1 text-2xl font-bold text-slate-900">
            Interactive Tourist Map &amp; Geofence Alerts
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Consented foreground GPS detection or deterministic simulation evaluated authoritatively in PostGIS.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <SosModal
            sessionPosition={position}
            sessionMode={mode}
            positionTimestampIso={session?.latest_position_at}
            locationLabelHint={geocodeResult?.label || ""}
          />
          <div className="inline-flex rounded-lg border border-slate-300 bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => handleSwitchMode("live")}
              className={`rounded-md px-3.5 py-2 text-xs font-semibold transition ${
                mode === "live"
                  ? "bg-slate-900 text-white shadow-sm"
                  : "text-slate-700 hover:text-slate-900"
              }`}
            >
              Live GPS Mode
            </button>
            <button
              type="button"
              onClick={() => handleSwitchMode("simulation")}
              className={`rounded-md px-3.5 py-2 text-xs font-semibold transition ${
                mode === "simulation"
                  ? "bg-amber-600 text-white shadow-sm"
                  : "text-slate-700 hover:text-slate-900"
              }`}
            >
              Simulation Mode
            </button>
          </div>
        </div>
      </header>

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
          className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-900"
        >
          {locationError}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-3">
        <section className="space-y-4 lg:col-span-2">
          <LeafletMap
            geofences={geofences}
            position={position}
            mode={mode}
            viewTarget={viewTarget}
            focusTrigger={focusTrigger}
            clickable={mode === "simulation"}
            onMapClick={
              mode === "simulation"
                ? (lat, lon) => submitSimulatedCoordinates(lat, lon, false)
                : null
            }
            onRecenter={() => {
              if (position) {
                setViewTarget({
                  center: [position.latitude, position.longitude],
                  zoom: ACTIVE_LOCATION_ZOOM,
                });
                setFocusTrigger((prev) => prev + 1);
              }
            }}
          />
        </section>

        <aside className="space-y-5">
          {mode === "live" ? (
            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <h2 className="text-base font-semibold text-slate-900">
                Consent-Based Browser GPS
              </h2>
              <p className="mt-1 text-xs text-slate-600">
                Foreground-only tracking while this page is active. Only your latest fix is kept
                during an active session; no raw coordinate breadcrumb trail is stored. Stopping
                monitoring or logging out clears stored coordinates.
              </p>

              <label className="mt-3 flex items-start gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-800">
                <input
                  type="checkbox"
                  checked={consentChecked}
                  onChange={(e) => setConsentChecked(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-slate-300 text-teal-700 focus:ring-teal-500"
                />
                <span>
                  I consent to share my browser location while actively monitoring demonstration geofences.
                </span>
              </label>

              <div className="mt-4 flex flex-col gap-2">
                {!isMonitoring ? (
                  <button
                    type="button"
                    disabled={busyAction}
                    onClick={handleStartLiveMonitoring}
                    className="rounded-lg bg-teal-700 px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-teal-800 disabled:opacity-60"
                  >
                    Enable Location &amp; Start Monitoring
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handleStopMonitoring}
                    className="rounded-lg bg-rose-700 px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-rose-800"
                  >
                    Stop Monitoring
                  </button>
                )}

                <button
                  type="button"
                  disabled={busyAction}
                  onClick={handleSingleGpsCapture}
                  className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-800 transition hover:bg-slate-50 disabled:opacity-60"
                >
                  {position ? "Refresh Location" : "Check Location Once"}
                </button>
              </div>
            </section>
          ) : (
            <section className="rounded-2xl border border-amber-300 bg-white p-5 shadow-sm">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-base font-semibold text-slate-900">
                  Simulation Controls
                </h2>
                <button
                  type="button"
                  onClick={handleResetSimulation}
                  className="text-xs font-semibold text-rose-700 hover:underline"
                >
                  Reset Session
                </button>
              </div>
              <p className="mt-1 text-xs text-slate-600">
                Select a demo destination, click a preset, or click directly on the map to evaluate
                deterministic entry/exit events.
              </p>

              <div className="mt-3">
                <label htmlFor="demo-destination" className="block text-xs font-medium text-slate-700">
                  Demonstration Destination
                </label>
                <select
                  id="demo-destination"
                  value={selectedDestId}
                  onChange={(e) => handleDestinationChange(e.target.value)}
                  className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900 focus:border-teal-600 focus:outline-none"
                >
                  {DEMO_DESTINATIONS.map((dest) => (
                    <option key={dest.id} value={dest.id}>
                      {dest.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="mt-3 grid gap-2">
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
                  className="rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-left text-xs font-semibold text-slate-800 hover:bg-slate-100"
                >
                  1. Move Outside Zones
                </button>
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
                  className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-left text-xs font-semibold text-amber-950 hover:bg-amber-100"
                >
                  2. Move Inside Circular Geofence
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
                  className="rounded-lg border border-rose-300 bg-rose-50 px-3 py-2 text-left text-xs font-semibold text-rose-950 hover:bg-rose-100"
                >
                  3. Move Inside Polygon Geofence
                </button>
              </div>

              <form onSubmit={handleManualSimulationSubmit} className="mt-4 space-y-2 border-t border-slate-200 pt-3">
                <p className="text-xs font-medium text-slate-700">Set Custom Simulated Coordinates</p>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="number"
                    step="any"
                    value={simLatInput}
                    onChange={(e) => setSimLatInput(e.target.value)}
                    aria-label="Simulated Latitude"
                    placeholder="Latitude"
                    className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs text-slate-900"
                  />
                  <input
                    type="number"
                    step="any"
                    value={simLonInput}
                    onChange={(e) => setSimLonInput(e.target.value)}
                    aria-label="Simulated Longitude"
                    placeholder="Longitude"
                    className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs text-slate-900"
                  />
                </div>
                <button
                  type="submit"
                  disabled={busyAction}
                  className="w-full rounded-lg bg-slate-900 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-800"
                >
                  Apply Simulated Position
                </button>
              </form>
            </section>
          )}

          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="text-base font-semibold text-slate-900">Current Position &amp; Place</h2>
            <dl className="mt-3 space-y-2 text-xs">
              <div className="flex justify-between gap-2">
                <dt className="text-slate-500">Status</dt>
                <dd className="font-semibold text-slate-900">{locationAvailability}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-slate-500">Latitude / Longitude</dt>
                <dd className="font-mono text-slate-900">
                  {position
                    ? `${position.latitude.toFixed(5)}, ${position.longitude.toFixed(5)}`
                    : "Not available"}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-slate-500">Accuracy</dt>
                <dd className="text-slate-800">
                  {typeof position?.accuracy_m === "number"
                    ? `±${Math.round(position.accuracy_m)} m`
                    : "N/A"}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-slate-500">Last Update</dt>
                <dd className="text-slate-800">{lastUpdatedAt || "None yet"}</dd>
              </div>
            </dl>

            <div className="mt-4 border-t border-slate-200 pt-3">
              <label className="flex items-start gap-2 text-[11px] text-slate-600">
                <input
                  type="checkbox"
                  checked={geocodeConsent}
                  onChange={(e) => setGeocodeConsent(e.target.checked)}
                  className="mt-0.5 h-3.5 w-3.5 rounded border-slate-300 text-teal-700"
                />
                <span>
                  Allow sending coordinates (no account info) to OpenStreetMap Nominatim for optional
                  place-name lookup.
                </span>
              </label>

              <button
                type="button"
                disabled={!position || geocodeLoading}
                onClick={handleReverseGeocode}
                className="mt-2.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50"
              >
                {geocodeLoading ? "Looking up place..." : "Resolve Place Name (Nominatim)"}
              </button>

              {geocodeResult && (
                <div className="mt-3 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs">
                  <p className="font-semibold text-slate-900">{geocodeResult.label}</p>
                  <p className="mt-1 text-slate-600">
                    {[
                      geocodeResult.locality,
                      geocodeResult.city,
                      geocodeResult.state,
                      geocodeResult.country,
                    ]
                      .filter(Boolean)
                      .join(" • ") || "Partial address returned"}
                  </p>
                  {geocodeResult.detail && (
                    <p className="mt-1 text-amber-800">{geocodeResult.detail}</p>
                  )}
                  <p className="mt-1.5 text-[10px] text-slate-500">
                    {geocodeResult.attribution} {geocodeResult.cached ? "(Cached)" : ""}
                  </p>
                </div>
              )}
            </div>
          </section>
        </aside>
      </div>

      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">
              Recent Geofence Entry &amp; Exit History
            </h2>
            <p className="text-xs text-slate-500">
              Discrete transition events recorded per session without storing raw GPS trails.
            </p>
          </div>
          <button
            type="button"
            onClick={loadEvents}
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            Refresh Events
          </button>
        </div>

        <div className="mt-4 overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
            <thead className="bg-slate-50 text-[11px] font-semibold uppercase text-slate-600">
              <tr>
                <th className="px-3 py-2.5">Event</th>
                <th className="px-3 py-2.5">Geofence</th>
                <th className="px-3 py-2.5">Mode</th>
                <th className="px-3 py-2.5">Accuracy</th>
                <th className="px-3 py-2.5">Timestamp</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {events.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-3 py-6 text-center text-slate-500">
                    No geofence entry or exit events recorded yet.
                  </td>
                </tr>
              ) : (
                events.map((evt) => (
                  <tr key={evt.event_id}>
                    <td className="px-3 py-2.5">
                      <span
                        className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold uppercase ${
                          evt.event_type === "entry"
                            ? "bg-amber-100 text-amber-900"
                            : "bg-emerald-100 text-emerald-900"
                        }`}
                      >
                        {evt.event_type}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 font-medium text-slate-900">
                      {evt.geofence_name}
                    </td>
                    <td className="px-3 py-2.5 capitalize text-slate-700">{evt.mode}</td>
                    <td className="px-3 py-2.5 text-slate-600">
                      {typeof evt.accuracy_m === "number" ? `±${Math.round(evt.accuracy_m)} m` : "—"}
                    </td>
                    <td className="px-3 py-2.5 text-slate-600">
                      {new Date(evt.created_at).toLocaleString()}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </main>
  );
}

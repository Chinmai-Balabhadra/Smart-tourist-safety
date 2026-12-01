import { createContext, useCallback, useContext, useEffect, useState } from "react";
import {
  fetchCurrentLocationSession,
  reverseGeocodeCoordinates,
  stopLocationSession,
} from "../services/api";
import { DEMO_DESTINATIONS } from "../utils/geolocation";
import { useAuth } from "./AuthContext";

const SIM_PRESET_STORAGE_KEY = "sts_sim_preset_v1";
const SELECTED_DEST_STORAGE_KEY = "sts_selected_dest_v1";
const LEGACY_ASSISTANT_LOC_KEY = "sts_assistant_location_ctx";

const LocationContext = createContext(null);

function readStoredSimulationContext() {
  try {
    sessionStorage.removeItem(LEGACY_ASSISTANT_LOC_KEY);
    const raw = sessionStorage.getItem(SIM_PRESET_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed?.destId) return null;
    const dest = DEMO_DESTINATIONS.find((d) => d.id === parsed.destId);
    if (!dest) return null;
    const preset = dest.presets?.[parsed.presetKey || "insideCircle"] || {
      latitude: dest.center[0],
      longitude: dest.center[1],
      label: dest.label,
    };
    return {
      latitude: preset.latitude,
      longitude: preset.longitude,
      location_source: "simulation",
      location_consent_given: true,
      destination_label: `${dest.label} — ${preset.label}`,
      is_demo: true,
      selection_kind: "simulation",
      destId: dest.id,
      presetKey: parsed.presetKey || "insideCircle",
    };
  } catch {
    return null;
  }
}

function readStoredSelectedDestination() {
  try {
    const raw = sessionStorage.getItem(SELECTED_DEST_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (
      typeof parsed?.latitude !== "number" ||
      typeof parsed?.longitude !== "number" ||
      !parsed?.destination_label
    ) {
      return null;
    }
    return {
      ...parsed,
      location_source: "manual_coordinates",
      location_consent_given: false,
      is_demo: false,
    };
  } catch {
    return null;
  }
}

export function LocationProvider({ children }) {
  const { user } = useAuth();
  const [locationCtx, setLocationCtx] = useState(null);
  const [gpsLoading, setGpsLoading] = useState(false);
  const [gpsError, setGpsError] = useState("");
  const [sessionInfo, setSessionInfo] = useState(null);

  const clearLocation = useCallback(() => {
    setLocationCtx(null);
    setSessionInfo(null);
    setGpsError("");
    try {
      sessionStorage.removeItem(SIM_PRESET_STORAGE_KEY);
      sessionStorage.removeItem(SELECTED_DEST_STORAGE_KEY);
      sessionStorage.removeItem(LEGACY_ASSISTANT_LOC_KEY);
    } catch {
      // ignore storage errors
    }
  }, []);

  const stopActiveSimulationIfNeeded = useCallback((currentSess) => {
    if (currentSess?.id && currentSess.is_active && currentSess.mode === "simulation") {
      stopLocationSession(currentSess.id).catch(() => {});
      setSessionInfo(null);
    }
  }, []);

  useEffect(() => {
    if (!user?.id) {
      clearLocation();
      return;
    }
    const storedDest = readStoredSelectedDestination();
    const storedSim = !storedDest ? readStoredSimulationContext() : null;
    if (storedDest) {
      setLocationCtx(storedDest);
    } else if (storedSim) {
      setLocationCtx(storedSim);
    }

    let active = true;
    fetchCurrentLocationSession().then((res) => {
      if (!active) return;
      if (res.ok && res.data?.session) {
        const s = res.data.session;
        setSessionInfo(s);
        if (
          !storedDest &&
          typeof s.latest_latitude === "number" &&
          typeof s.latest_longitude === "number"
        ) {
          setLocationCtx((prev) =>
            prev || {
              latitude: s.latest_latitude,
              longitude: s.latest_longitude,
              location_source: s.mode === "simulation" ? "simulation" : "live_gps",
              location_consent_given: Boolean(s.consent_granted || s.mode === "simulation"),
              destination_label:
                s.mode === "simulation" ? "Active Simulation Session" : "Consented Live GPS Session",
              is_demo: s.mode === "simulation",
              selection_kind: s.mode === "simulation" ? "simulation" : "live_gps",
              updated_at: s.latest_position_at || s.last_updated_at,
            },
          );
        }
      }
    });
    return () => {
      active = false;
    };
  }, [user?.id, clearLocation]);

  const selectSearchedDestination = useCallback(
    (item) => {
      setGpsError("");
      stopActiveSimulationIfNeeded(sessionInfo);
      const next = {
        latitude: Number(item.latitude),
        longitude: Number(item.longitude),
        location_source: "manual_coordinates",
        location_consent_given: false,
        destination_label: item.short_name || item.display_name,
        display_name: item.display_name || item.short_name,
        city: item.city || null,
        state: item.state || null,
        is_demo: false,
        selection_kind: "searched_destination",
        updated_at: new Date().toISOString(),
      };
      setLocationCtx(next);
      try {
        sessionStorage.removeItem(SIM_PRESET_STORAGE_KEY);
        sessionStorage.setItem(SELECTED_DEST_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    },
    [sessionInfo, stopActiveSimulationIfNeeded],
  );

  const selectMapPoint = useCallback(
    ({ latitude, longitude, label = "", state = null, city = null }) => {
      setGpsError("");
      stopActiveSimulationIfNeeded(sessionInfo);
      const resolvedLabel =
        label || `Selected Map Point (${Number(latitude).toFixed(4)}, ${Number(longitude).toFixed(4)})`;
      const next = {
        latitude: Number(latitude),
        longitude: Number(longitude),
        location_source: "manual_coordinates",
        location_consent_given: false,
        destination_label: resolvedLabel,
        display_name: resolvedLabel,
        city,
        state,
        is_demo: false,
        selection_kind: "map_point",
        updated_at: new Date().toISOString(),
      };
      setLocationCtx(next);
      try {
        sessionStorage.removeItem(SIM_PRESET_STORAGE_KEY);
        sessionStorage.setItem(SELECTED_DEST_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    },
    [sessionInfo, stopActiveSimulationIfNeeded],
  );

  const selectSimulationPreset = useCallback((dest, presetKey = "insideCircle") => {
    setGpsError("");
    const preset = dest.presets?.[presetKey] || {
      latitude: dest.center[0],
      longitude: dest.center[1],
      label: dest.label,
    };
    const next = {
      latitude: preset.latitude,
      longitude: preset.longitude,
      location_source: "simulation",
      location_consent_given: true,
      destination_label: `${dest.label} — ${preset.label}`,
      is_demo: true,
      selection_kind: "simulation",
      destId: dest.id,
      presetKey,
      updated_at: new Date().toISOString(),
    };
    setLocationCtx(next);
    try {
      sessionStorage.removeItem(SELECTED_DEST_STORAGE_KEY);
      sessionStorage.setItem(SIM_PRESET_STORAGE_KEY, JSON.stringify({ destId: dest.id, presetKey }));
    } catch {
      // ignore storage errors
    }
    return next;
  }, []);

  const requestConsentedGps = useCallback(() => {
    setGpsError("");
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setGpsError("Browser geolocation is unavailable on this device. Search a destination instead.");
      return;
    }
    setGpsLoading(true);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        setGpsLoading(false);
        stopActiveSimulationIfNeeded(sessionInfo);
        try {
          sessionStorage.removeItem(SIM_PRESET_STORAGE_KEY);
          sessionStorage.removeItem(SELECTED_DEST_STORAGE_KEY);
        } catch {
          // ignore
        }
        const lat = pos.coords.latitude;
        const lon = pos.coords.longitude;
        const baseCtx = {
          latitude: lat,
          longitude: lon,
          accuracy_m: pos.coords.accuracy,
          location_source: "live_gps",
          location_consent_given: true,
          destination_label: `Live GPS (${lat.toFixed(4)}, ${lon.toFixed(4)})`,
          is_demo: false,
          selection_kind: "live_gps",
          updated_at: new Date().toISOString(),
        };
        setLocationCtx(baseCtx);

        // Reverse-geocode into readable place name with explicit consent
        const geoRes = await reverseGeocodeCoordinates({
          latitude: lat,
          longitude: lon,
          consent_granted: true,
        });
        if (geoRes.ok && geoRes.data?.available && geoRes.data?.label) {
          setLocationCtx((prev) =>
            prev && prev.selection_kind === "live_gps"
              ? {
                  ...prev,
                  destination_label: geoRes.data.label,
                  city: geoRes.data.city || null,
                  state: geoRes.data.state || null,
                }
              : prev,
          );
        }
      },
      (err) => {
        setGpsLoading(false);
        setGpsError(err?.message || "GPS permission denied or unavailable.");
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 10000 },
    );
  }, [sessionInfo, stopActiveSimulationIfNeeded]);

  return (
    <LocationContext.Provider
      value={{
        locationCtx,
        setLocationCtx,
        sessionInfo,
        setSessionInfo,
        gpsLoading,
        gpsError,
        selectSearchedDestination,
        selectMapPoint,
        selectSimulationPreset,
        requestConsentedGps,
        clearLocation,
      }}
    >
      {children}
    </LocationContext.Provider>
  );
}

export function useLocationContext() {
  const ctx = useContext(LocationContext);
  if (!ctx) {
    throw new Error("useLocationContext must be used inside a LocationProvider");
  }
  return ctx;
}

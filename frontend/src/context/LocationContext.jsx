import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { useAuth } from "./AuthContext";
import { fetchCurrentLocationSession } from "../services/api";
import { DEMO_DESTINATIONS } from "../utils/geolocation";

const SIM_PRESET_STORAGE_KEY = "sts_sim_preset_v1";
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
      destId: dest.id,
      presetKey: parsed.presetKey || "insideCircle",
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
      sessionStorage.removeItem(LEGACY_ASSISTANT_LOC_KEY);
    } catch {
      // ignore storage errors
    }
  }, []);

  // Synchronize with authenticated user: clear on logout, hydrate simulation preset or active DB session on login
  useEffect(() => {
    if (!user?.id) {
      clearLocation();
      return;
    }
    const storedSim = readStoredSimulationContext();
    if (storedSim) {
      setLocationCtx(storedSim);
    }
    let active = true;
    fetchCurrentLocationSession().then((res) => {
      if (!active) return;
      if (res.ok && res.data?.session) {
        const s = res.data.session;
        setSessionInfo(s);
        if (typeof s.latest_latitude === "number" && typeof s.latest_longitude === "number") {
          setLocationCtx((prev) =>
            prev || {
              latitude: s.latest_latitude,
              longitude: s.latest_longitude,
              location_source: s.mode === "simulation" ? "simulation" : "live_gps",
              location_consent_given: Boolean(s.consent_given || s.mode === "simulation"),
              destination_label:
                s.mode === "simulation" ? "Active Simulation Session" : "Consented Active GPS Session",
              is_demo: s.mode === "simulation",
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
      destId: dest.id,
      presetKey,
      updated_at: new Date().toISOString(),
    };
    setLocationCtx(next);
    try {
      // Persist only non-sensitive public simulation preset identifier, never live GPS coordinates.
      sessionStorage.setItem(SIM_PRESET_STORAGE_KEY, JSON.stringify({ destId: dest.id, presetKey }));
    } catch {
      // ignore storage errors
    }
    return next;
  }, []);

  const requestConsentedGps = useCallback(() => {
    setGpsError("");
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setGpsError("Browser geolocation unavailable. Select a simulation preset instead.");
      return;
    }
    setGpsLoading(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGpsLoading(false);
        try {
          sessionStorage.removeItem(SIM_PRESET_STORAGE_KEY);
        } catch {
          // ignore
        }
        setLocationCtx({
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
          accuracy_m: pos.coords.accuracy,
          location_source: "live_gps",
          location_consent_given: true,
          destination_label: "Consented Browser GPS",
          is_demo: false,
          updated_at: new Date().toISOString(),
        });
      },
      (err) => {
        setGpsLoading(false);
        setGpsError(err?.message || "GPS permission denied or unavailable.");
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 10000 },
    );
  }, []);

  return (
    <LocationContext.Provider
      value={{
        locationCtx,
        setLocationCtx,
        sessionInfo,
        setSessionInfo,
        gpsLoading,
        gpsError,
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

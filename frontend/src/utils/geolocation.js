export const DEFAULT_INDIA_CENTER = [20.5937, 78.9629];
export const DEFAULT_INDIA_ZOOM = 5;
export const ACTIVE_LOCATION_ZOOM = 15;
export const POOR_ACCURACY_METRES = 150;
export const LOCATION_THROTTLE_MS = 5000;

export const DEMO_DESTINATIONS = [
  {
    id: "manali",
    label: "Manali, Himachal Pradesh (Demo)",
    center: [32.2442, 77.1922],
    zoom: 15,
    presets: {
      outside: { latitude: 32.235, longitude: 77.18, label: "Outside Manali Demo Zones" },
      insideCircle: { latitude: 32.2432, longitude: 77.1892, label: "Inside Mall Road Circle" },
      insidePolygon: { latitude: 32.2445, longitude: 77.194, label: "Inside Beas Riverbank Polygon" },
    },
  },
  {
    id: "new_delhi",
    label: "New Delhi (Demo)",
    center: [28.6225, 77.2235],
    zoom: 14,
    presets: {
      outside: { latitude: 28.622, longitude: 77.205, label: "Outside New Delhi Demo Zones" },
      insideCircle: { latitude: 28.6315, longitude: 77.2167, label: "Inside Connaught Place Circle" },
      insidePolygon: { latitude: 28.613, longitude: 77.23, label: "Inside India Gate Polygon" },
    },
  },
  {
    id: "phagwara",
    label: "Phagwara, Punjab (Demo)",
    center: [31.239, 75.736],
    zoom: 13,
    presets: {
      outside: { latitude: 31.21, longitude: 75.755, label: "Outside Phagwara Demo Zones" },
      insideCircle: { latitude: 31.224, longitude: 75.7708, label: "Inside Phagwara Town Circle" },
      insidePolygon: { latitude: 31.2545, longitude: 75.704, label: "Inside University Corridor Polygon" },
    },
  },
];

export function checkGeolocationSupport(nav = globalThis.navigator, win = globalThis.window) {
  if (!nav || !("geolocation" in nav) || typeof nav.geolocation?.getCurrentPosition !== "function") {
    return {
      supported: false,
      secureContext: true,
      message: "Your browser does not support the HTML5 Geolocation API. Use Simulation Mode for demonstration.",
    };
  }

  if (win) {
    const hostname = win.location?.hostname || "";
    const isLoopback = hostname === "127.0.0.1" || hostname === "localhost";
    const isSecure = win.isSecureContext === true || isLoopback;
    if (!isSecure) {
      return {
        supported: true,
        secureContext: false,
        message:
          "Browser geolocation requires a secure context (HTTPS) or local loopback (http://127.0.0.1:5173). Switch to HTTPS or use Simulation Mode.",
      };
    }
  }

  return { supported: true, secureContext: true, message: "" };
}

export function mapGeolocationError(error) {
  const code = error?.code;
  if (code === 1) {
    return "Location permission was denied. Allow browser location access in site settings or switch to Simulation Mode.";
  }
  if (code === 2) {
    return "Current position is unavailable from the device/OS location provider. Try again or use Simulation Mode.";
  }
  if (code === 3) {
    return "Location request timed out before a coordinate fix arrived. Click Refresh Location or use Simulation Mode.";
  }
  return error?.message || "Unable to read browser location.";
}

export function clearLocationWatcher(watchId, nav = globalThis.navigator) {
  if (watchId !== null && watchId !== undefined && nav?.geolocation?.clearWatch) {
    nav.geolocation.clearWatch(watchId);
  }
  return null;
}

export function shouldThrottlePositionSend(lastSentAtMs, nowMs, minIntervalMs = LOCATION_THROTTLE_MS) {
  if (!lastSentAtMs) return false;
  return nowMs - lastSentAtMs < minIntervalMs;
}

export function isPoorAccuracy(accuracyM, threshold = POOR_ACCURACY_METRES) {
  return typeof accuracyM === "number" && Number.isFinite(accuracyM) && accuracyM > threshold;
}

export function getGeofenceStyle(geofence) {
  if (!geofence?.is_active) {
    return {
      color: "#64748b",
      fillColor: "#94a3b8",
      fillOpacity: 0.12,
      weight: 1.5,
      dashArray: "4 4",
    };
  }

  const category = geofence.zone_category;
  if (category === "restricted" || geofence.severity === "high") {
    return {
      color: "#be123c",
      fillColor: "#f43f5e",
      fillOpacity: 0.22,
      weight: 2.5,
      dashArray: "6 4",
    };
  }
  if (category === "permit_required") {
    return {
      color: "#6d28d9",
      fillColor: "#8b5cf6",
      fillOpacity: 0.18,
      weight: 2.2,
      dashArray: "6 3",
    };
  }
  if (category === "caution") {
    return {
      color: "#b45309",
      fillColor: "#f59e0b",
      fillOpacity: 0.2,
      weight: 2,
    };
  }
  if (category === "advisory") {
    return {
      color: "#4338ca",
      fillColor: "#6366f1",
      fillOpacity: 0.16,
      weight: 2,
      dashArray: "3 4",
    };
  }
  return {
    color: "#0f766e",
    fillColor: "#14b8a6",
    fillOpacity: 0.18,
    weight: 2,
  };
}

export function validateAdminGeofenceInput(form) {
  const name = typeof form?.name === "string" ? form.name.trim() : "";
  if (name.length < 3) {
    return "Geofence name must be at least 3 characters long.";
  }

  if (form.geofence_type === "circle") {
    const lat = Number(form.center_lat);
    const lon = Number(form.center_lon);
    const radius = Number(form.radius_m);
    if (!Number.isFinite(lat) || lat < -90 || lat > 90) {
      return "Center latitude must be between -90 and 90.";
    }
    if (!Number.isFinite(lon) || lon < -180 || lon > 180) {
      return "Center longitude must be between -180 and 180.";
    }
    if (!Number.isFinite(radius) || radius < 1 || radius > 50000) {
      return "Circle radius must be between 1 and 50,000 metres.";
    }
    return null;
  }

  if (form.geofence_type === "polygon") {
    const vertices = Array.isArray(form.polygon_vertices) ? form.polygon_vertices : [];
    if (vertices.length < 3) {
      return "Polygon geofences require at least 3 vertices clicked on the map.";
    }
    for (const v of vertices) {
      if (
        !Number.isFinite(v?.latitude) ||
        v.latitude < -90 ||
        v.latitude > 90 ||
        !Number.isFinite(v?.longitude) ||
        v.longitude < -180 ||
        v.longitude > 180
      ) {
        return "All polygon vertices must have valid WGS84 coordinates.";
      }
    }
    return null;
  }

  return "Unsupported geofence type.";
}

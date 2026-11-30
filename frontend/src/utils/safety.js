/**
 * Pure helper utilities for Module 6: weather display formatting, nearby
 * emergency facility filtering/distance formatting, and rule-based risk badges.
 */

export const FACILITY_RADIUS_OPTIONS = [
  { label: "2 km", value: 2000 },
  { label: "5 km", value: 5000 },
  { label: "10 km", value: 10000 },
];

export const FACILITY_CATEGORY_OPTIONS = [
  { label: "All Facilities", value: "all" },
  { label: "Hospitals", value: "hospital" },
  { label: "Police Stations", value: "police" },
];

export const DEMO_DESTINATION_PRESETS = [
  {
    id: "manali-mall-road",
    label: "Demo Destination: Manali Mall Road (Himachal Pradesh)",
    latitude: 32.2432,
    longitude: 77.1892,
  },
  {
    id: "shimla-ridge",
    label: "Demo Destination: Shimla Ridge Hazard Zone (Himachal Pradesh)",
    latitude: 31.1048,
    longitude: 77.1734,
  },
  {
    id: "india-gate-delhi",
    label: "Demo Destination: India Gate, New Delhi",
    latitude: 28.6129,
    longitude: 77.2295,
  },
  {
    id: "gateway-mumbai",
    label: "Demo Destination: Gateway of India, Mumbai",
    latitude: 18.922,
    longitude: 72.8347,
  },
];

export function formatTemperatureC(value) {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return "Not available";
  }
  return `${value.toFixed(1)} °C`;
}

export function formatWindSpeed(speedMs) {
  if (typeof speedMs !== "number" || !Number.isFinite(speedMs)) {
    return "Not available";
  }
  const kmh = speedMs * 3.6;
  return `${speedMs.toFixed(1)} m/s (${kmh.toFixed(1)} km/h)`;
}

export function formatVisibility(visibilityM) {
  if (typeof visibilityM !== "number" || !Number.isFinite(visibilityM)) {
    return "Not available";
  }
  if (visibilityM < 1000) {
    return `${Math.round(visibilityM)} m`;
  }
  return `${(visibilityM / 1000).toFixed(1)} km`;
}

export function formatHumidity(humidityPct) {
  if (typeof humidityPct !== "number" || !Number.isFinite(humidityPct)) {
    return "Not available";
  }
  return `${Math.round(humidityPct)}%`;
}

export function formatPrecipitationMm(value) {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return "Not reported";
  }
  return `${value.toFixed(1)} mm/h`;
}

export function formatDistanceM(distanceM) {
  if (typeof distanceM !== "number" || !Number.isFinite(distanceM) || distanceM < 0) {
    return "Distance unavailable";
  }
  if (distanceM < 1000) {
    return `${Math.round(distanceM)} m`;
  }
  return `${(distanceM / 1000).toFixed(2)} km`;
}

export function filterFacilitiesByCategory(items, category = "all") {
  if (!Array.isArray(items)) return [];
  if (!category || category === "all") return items;
  return items.filter((item) => item?.category === category);
}

export function getRiskLevelStyle(riskLevel) {
  const level = (riskLevel || "Unknown").toLowerCase();
  if (level === "high") {
    return {
      badgeClass: "border-rose-300 bg-rose-100 text-rose-900",
      cardClass: "border-rose-300 bg-rose-50/70",
      label: "High Risk",
    };
  }
  if (level === "moderate") {
    return {
      badgeClass: "border-amber-300 bg-amber-100 text-amber-900",
      cardClass: "border-amber-300 bg-amber-50/70",
      label: "Moderate Risk",
    };
  }
  if (level === "low") {
    return {
      badgeClass: "border-emerald-300 bg-emerald-100 text-emerald-900",
      cardClass: "border-emerald-300 bg-emerald-50/70",
      label: "Low Risk",
    };
  }
  return {
    badgeClass: "border-slate-300 bg-slate-200 text-slate-800",
    cardClass: "border-slate-300 bg-slate-50",
    label: "Unknown Risk",
  };
}

export function getWeatherFreshnessMeta(weather) {
  if (!weather) {
    return { label: "Unavailable", badgeClass: "bg-slate-200 text-slate-800" };
  }
  if (!weather.available) {
    return { label: "Live weather unavailable", badgeClass: "bg-amber-100 text-amber-900" };
  }
  if (weather.stale) {
    return { label: "Cached (Stale fallback)", badgeClass: "bg-amber-100 text-amber-900" };
  }
  if (weather.cached) {
    return { label: "Cached (Recent)", badgeClass: "bg-sky-100 text-sky-900" };
  }
  return { label: "Live observation", badgeClass: "bg-emerald-100 text-emerald-900" };
}

export function formatTimestampReadable(isoString) {
  if (!isoString) return "Unavailable";
  const parsed = new Date(isoString);
  if (Number.isNaN(parsed.getTime())) return "Unavailable";
  return parsed.toLocaleString();
}

export function getRefreshCooldownRemainingMs(lastAttemptAtMs, cooldownMs = 5000, nowMs = Date.now()) {
  if (!lastAttemptAtMs) return 0;
  const elapsed = nowMs - lastAttemptAtMs;
  if (elapsed >= cooldownMs) return 0;
  return cooldownMs - elapsed;
}

export function isRequestLatest(requestSeq, activeSeq) {
  return requestSeq === activeSeq;
}

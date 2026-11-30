export const INCIDENT_CATEGORIES = [
  "Medical Emergency",
  "Accident or Injury",
  "Lost or Stranded Tourist",
  "Personal Safety Concern",
  "Theft or Lost Property",
  "Natural Disaster",
  "Other Emergency",
];

export const INCIDENT_PRIORITIES = ["Low", "Moderate", "High", "Critical"];

export const INCIDENT_STATUSES = [
  "Reported",
  "Acknowledged",
  "In Progress",
  "Resolved",
];

export const ALLOWED_NEXT_STATUS = {
  Reported: "Acknowledged",
  Acknowledged: "In Progress",
  "In Progress": "Resolved",
  Resolved: null,
};

export const OFFICIAL_EMERGENCY_NOTICE =
  "This is an academic demonstration. Submitting an SOS creates an internal incident record and does not contact police, ambulance services or real emergency responders.";

export function generateIdempotencyKey(prefix = "inc") {
  if (globalThis.crypto?.randomUUID) {
    return `${prefix}-${globalThis.crypto.randomUUID()}`;
  }
  const rand = Math.random().toString(36).slice(2, 10);
  return `${prefix}-${Date.now()}-${rand}`;
}

export function formatLocationSourceLabel(source) {
  switch (source) {
    case "live_gps":
      return "Live GPS (Consented Snapshot)";
    case "simulation":
      return "Simulated Demo Coordinates";
    case "manual_coordinates":
      return "Manual Coordinates";
    case "manual_text":
      return "Manual Location Description";
    case "none":
    default:
      return "Location Not Provided";
  }
}

export function getStatusBadgeStyle(status) {
  switch (status) {
    case "Reported":
      return "border-rose-200 bg-rose-100 text-rose-900";
    case "Acknowledged":
      return "border-amber-200 bg-amber-100 text-amber-900";
    case "In Progress":
      return "border-sky-200 bg-sky-100 text-sky-900";
    case "Resolved":
      return "border-emerald-200 bg-emerald-100 text-emerald-900";
    default:
      return "border-slate-200 bg-slate-100 text-slate-800";
  }
}

export function getPriorityBadgeStyle(priority) {
  switch (priority) {
    case "Critical":
      return "border-rose-300 bg-rose-700 text-white";
    case "High":
      return "border-orange-200 bg-orange-100 text-orange-900";
    case "Moderate":
      return "border-amber-200 bg-amber-100 text-amber-900";
    case "Low":
    default:
      return "border-slate-200 bg-slate-100 text-slate-800";
  }
}

export function isSessionPositionStale(positionTimestampIso, maxAgeMs = 5 * 60 * 1000) {
  if (!positionTimestampIso) return false;
  const parsed = Date.parse(positionTimestampIso);
  if (Number.isNaN(parsed)) return false;
  return Date.now() - parsed > maxAgeMs;
}

export function validateIncidentSubmission({
  reportMode = "sos",
  category,
  title = "",
  description = "",
  attachmentMode = "none", // "session" | "manual_coordinates" | "manual_text" | "none"
  sessionPosition = null,
  sessionMode = "live",
  liveConsentGiven = false,
  staleConfirmed = false,
  positionIsStale = false,
  manualLat = "",
  manualLon = "",
  manualText = "",
}) {
  if (!INCIDENT_CATEGORIES.includes(category)) {
    return "Select a valid incident category.";
  }

  if (reportMode === "standard") {
    if (typeof title !== "string" || title.trim().length < 3) {
      return "Incident title must be at least 3 characters.";
    }
    if (typeof description !== "string" || description.trim().length < 5) {
      return "Incident description must be at least 5 characters.";
    }
  }

  if (attachmentMode === "session") {
    if (
      !sessionPosition ||
      !Number.isFinite(sessionPosition.latitude) ||
      !Number.isFinite(sessionPosition.longitude)
    ) {
      return "No active session coordinates are available to attach. Choose manual entry or submit without location.";
    }
    if (sessionMode !== "simulation" && !liveConsentGiven) {
      return "Confirm consent to attach your live GPS coordinates to this incident.";
    }
    if (sessionMode !== "simulation" && positionIsStale && !staleConfirmed) {
      return "Your last GPS fix is older than 5 minutes. Confirm stale location attachment or choose another option.";
    }
  } else if (attachmentMode === "manual_coordinates") {
    const lat = Number(manualLat);
    const lon = Number(manualLon);
    if (manualLat === "" || manualLon === "" || !Number.isFinite(lat) || lat < -90 || lat > 90) {
      return "Manual latitude must be between -90 and 90.";
    }
    if (!Number.isFinite(lon) || lon < -180 || lon > 180) {
      return "Manual longitude must be between -180 and 180.";
    }
  } else if (attachmentMode === "manual_text") {
    if (typeof manualText !== "string" || manualText.trim().length < 2) {
      return "Enter a brief location description (at least 2 characters).";
    }
  }

  return null;
}

export function buildIncidentLocationFields({
  attachmentMode = "none",
  sessionPosition = null,
  sessionMode = "live",
  liveConsentGiven = false,
  staleConfirmed = false,
  manualLat = "",
  manualLon = "",
  manualText = "",
  locationLabel = "",
}) {
  if (attachmentMode === "session" && sessionPosition) {
    const isSim = sessionMode === "simulation";
    return {
      latitude: Number(sessionPosition.latitude),
      longitude: Number(sessionPosition.longitude),
      accuracy_m:
        typeof sessionPosition.accuracy_m === "number"
          ? sessionPosition.accuracy_m
          : null,
      location_label: locationLabel?.trim() || (isSim ? "Simulated Destination Snapshot" : null),
      location_source: isSim ? "simulation" : "live_gps",
      location_consent_given: isSim ? false : Boolean(liveConsentGiven),
      stale_confirmed: Boolean(staleConfirmed),
      is_demo: true,
    };
  }

  if (attachmentMode === "manual_coordinates") {
    return {
      latitude: Number(manualLat),
      longitude: Number(manualLon),
      accuracy_m: null,
      location_label: locationLabel?.trim() || null,
      location_source: "manual_coordinates",
      location_consent_given: true,
      stale_confirmed: false,
      is_demo: true,
    };
  }

  if (attachmentMode === "manual_text") {
    return {
      latitude: null,
      longitude: null,
      accuracy_m: null,
      location_label: manualText.trim(),
      location_source: "manual_text",
      location_consent_given: true,
      stale_confirmed: false,
      is_demo: true,
    };
  }

  return {
    latitude: null,
    longitude: null,
    accuracy_m: null,
    location_label: "Location Not Provided",
    location_source: "none",
    location_consent_given: false,
    stale_confirmed: false,
    is_demo: true,
  };
}

export function interpretIncidentSubmissionResult(res, extractErrorFn) {
  if (res?.ok && res.data?.incident_ref) {
    return {
      outcome: res.data.idempotent_replay ? "replayed" : "created",
      keepIdempotencyKey: false,
      incident: res.data,
      message: res.data.idempotent_replay
        ? `Existing incident ${res.data.incident_ref} returned idempotently (no duplicate created).`
        : `Incident ${res.data.incident_ref} recorded cleanly.`,
    };
  }

  // Timeout, network loss, or 5xx means submission outcome is uncertain -> retain key!
  if (!res || res.status === 0 || res.status >= 500) {
    return {
      outcome: "uncertain",
      keepIdempotencyKey: true,
      incident: null,
      message:
        "Submission outcome uncertain due to network timeout or server disruption. " +
        "Your request key is preserved — click Retry / Reconcile safely without creating duplicates.",
    };
  }

  return {
    outcome: "rejected",
    keepIdempotencyKey: res.status === 409 ? false : true,
    incident: null,
    message: extractErrorFn
      ? extractErrorFn(res, "Unable to submit incident.")
      : res?.data?.detail || "Unable to submit incident.",
  };
}

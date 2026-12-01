import { useCallback, useEffect, useState } from "react";
import ErrorState from "../components/ErrorState";
import LeafletMap from "../components/LeafletMap";
import LoadingState from "../components/LoadingState";
import { StatusPill, SurfaceCard } from "../components/ui/Primitives";
import { RefreshIcon } from "../components/Icons";
import {
  createAdminGeofence,
  extractErrorMessage,
  fetchAdminGeofences,
  fetchHazardSyncStatus,
  triggerAdminSachetSync,
  updateAdminGeofence,
} from "../services/api";
import { validateAdminGeofenceInput } from "../utils/geolocation";

const INITIAL_FORM = {
  name: "",
  description: "",
  zone_category: "demonstration",
  severity: "moderate",
  geofence_type: "circle",
  center_lat: "32.24320",
  center_lon: "77.18920",
  radius_m: "350",
  destination_label: "",
  is_demo: true,
  polygon_vertices: [],
};

function getZoneTone(gf) {
  if (gf.zone_category === "restricted" || gf.severity === "high") return "emergency";
  if (gf.zone_category === "caution" || gf.severity === "moderate") return "warning";
  return "primary";
}

export default function AdminGeofencesPage() {
  const [geofences, setGeofences] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");

  const [filterType, setFilterType] = useState("");
  const [filterStatus, setFilterStatus] = useState("all");
  const [filterOrigin, setFilterOrigin] = useState("all"); // all | real | demo
  const [syncStatus, setSyncStatus] = useState(null);
  const [syncing, setSyncing] = useState(false);

  const [form, setForm] = useState(INITIAL_FORM);
  const [creating, setCreating] = useState(false);
  const [formError, setFormError] = useState("");
  const [formSuccess, setFormSuccess] = useState("");

  const [editingId, setEditingId] = useState(null);
  const [editForm, setEditForm] = useState(null);
  const [updating, setUpdating] = useState(false);

  const [viewTarget, setViewTarget] = useState({ center: [28.6225, 77.2235], zoom: 5 });
  const [focusTrigger, setFocusTrigger] = useState(0);

  const loadGeofences = useCallback(async () => {
    setLoading(true);
    setLoadError("");
    const activeOnly =
      filterStatus === "active" ? true : filterStatus === "inactive" ? false : null;
    const isDemo = filterOrigin === "demo" ? true : filterOrigin === "real" ? false : null;
    const [res, syncRes] = await Promise.all([
      fetchAdminGeofences({
        activeOnly,
        geofenceType: filterType,
        isDemo,
        includeExpired: true,
      }),
      fetchHazardSyncStatus(),
    ]);
    if (!res.ok) {
      if (res.status !== 401) {
        setLoadError(extractErrorMessage(res, "Unable to fetch safety zones."));
      }
      setLoading(false);
      return;
    }
    setGeofences(res.data?.items || []);
    if (syncRes.ok && syncRes.data) {
      setSyncStatus(syncRes.data);
    }
    setLoading(false);
  }, [filterType, filterStatus, filterOrigin]);

  const handleManualSachetSync = async () => {
    setSyncing(true);
    setFormError("");
    setFormSuccess("");
    const res = await triggerAdminSachetSync();
    setSyncing(false);
    if (!res.ok) {
      setFormError(extractErrorMessage(res, "NDMA Sachet synchronization failed."));
      return;
    }
    setSyncStatus(res.data);
    setFormSuccess(
      `NDMA Sachet sync ${res.data.status}: ${res.data.inserted_count} new, ${res.data.updated_count} updated, ${res.data.expired_count} expired.`,
    );
    await loadGeofences();
  };

  useEffect(() => {
    loadGeofences();
  }, [loadGeofences]);

  const handleMapClick = (lat, lon) => {
    const roundedLat = Number(lat.toFixed(6));
    const roundedLon = Number(lon.toFixed(6));
    if (form.geofence_type === "circle") {
      setForm((prev) => ({
        ...prev,
        center_lat: String(roundedLat),
        center_lon: String(roundedLon),
      }));
    } else {
      setForm((prev) => ({
        ...prev,
        polygon_vertices: [
          ...prev.polygon_vertices,
          { latitude: roundedLat, longitude: roundedLon },
        ],
      }));
    }
  };

  const handleCreateSubmit = async (event) => {
    event.preventDefault();
    setFormError("");
    setFormSuccess("");

    const validationError = validateAdminGeofenceInput(form);
    if (validationError) {
      setFormError(validationError);
      return;
    }

    const payload = {
      name: form.name.trim(),
      description: form.description.trim(),
      zone_category: form.zone_category,
      severity: form.severity,
      geofence_type: form.geofence_type,
      destination_label: form.destination_label.trim() || null,
      is_demo: Boolean(form.is_demo),
      is_active: true,
    };

    if (form.geofence_type === "circle") {
      payload.center = {
        latitude: Number(form.center_lat),
        longitude: Number(form.center_lon),
      };
      payload.radius_m = Number(form.radius_m);
    } else {
      payload.polygon_vertices = form.polygon_vertices;
    }

    setCreating(true);
    const res = await createAdminGeofence(payload);
    setCreating(false);

    if (!res.ok) {
      setFormError(extractErrorMessage(res, "Unable to create safety zone."));
      return;
    }

    setFormSuccess(`Safety zone "${res.data.name}" created.`);
    setForm((prev) => ({
      ...INITIAL_FORM,
      geofence_type: prev.geofence_type,
    }));
    await loadGeofences();
  };

  const handleToggleActive = async (gf) => {
    setUpdating(true);
    setFormError("");
    const res = await updateAdminGeofence(gf.id, { is_active: !gf.is_active });
    setUpdating(false);
    if (!res.ok) {
      setFormError(extractErrorMessage(res, "Unable to update safety zone status."));
      return;
    }
    await loadGeofences();
  };

  const startEdit = (gf) => {
    setEditingId(gf.id);
    setEditForm({
      name: gf.name,
      description: gf.description || "",
      zone_category: gf.zone_category,
      severity: gf.severity,
      radius_m: gf.radius_m ? String(gf.radius_m) : "",
      destination_label: gf.destination_label || "",
      geofence_type: gf.geofence_type,
    });
  };

  const handleSaveEdit = async (event) => {
    event.preventDefault();
    if (!editForm || !editingId) return;
    setFormError("");
    setFormSuccess("");

    const payload = {
      name: editForm.name.trim(),
      description: editForm.description.trim(),
      zone_category: editForm.zone_category,
      severity: editForm.severity,
      destination_label: editForm.destination_label.trim() || null,
    };
    if (editForm.geofence_type === "circle") {
      payload.radius_m = Number(editForm.radius_m);
    }

    setUpdating(true);
    const res = await updateAdminGeofence(editingId, payload);
    setUpdating(false);

    if (!res.ok) {
      setFormError(extractErrorMessage(res, "Unable to update safety zone details."));
      return;
    }

    setEditingId(null);
    setEditForm(null);
    setFormSuccess(`Safety zone "${res.data.name}" updated.`);
    await loadGeofences();
  };

  const focusGeofenceOnMap = (gf) => {
    if (gf.geofence_type === "circle" && gf.center) {
      setViewTarget({ center: [gf.center.latitude, gf.center.longitude], zoom: 15 });
      setFocusTrigger((prev) => prev + 1);
    } else if (gf.geofence_type === "polygon" && gf.polygon_vertices?.length > 0) {
      setViewTarget({
        center: [gf.polygon_vertices[0].latitude, gf.polygon_vertices[0].longitude],
        zoom: 15,
      });
      setFocusTrigger((prev) => prev + 1);
    }
  };

  const previewCircle =
    form.geofence_type === "circle"
      ? {
          latitude: Number(form.center_lat),
          longitude: Number(form.center_lon),
          radius_m: Number(form.radius_m),
        }
      : null;

  const previewPolygonVertices =
    form.geofence_type === "polygon" ? form.polygon_vertices : null;

  const realCount = geofences.filter((g) => !g.is_demo).length;
  const demoCount = geofences.filter((g) => g.is_demo).length;

  return (
    <div className="space-y-6">
      {/* Official Hazard Feed Synchronization Bar */}
      <SurfaceCard padding="p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm font-bold text-[#172B2A]">
                Real-World Hazard Synchronization (NDMA Sachet CAP)
              </h2>
              {syncStatus && (
                <StatusPill tone={syncStatus.status === "ok" ? "success" : "warning"}>
                  {syncStatus.status}
                </StatusPill>
              )}
              {syncStatus && (
                <StatusPill tone={syncStatus.auto_sync_active ? "info" : "neutral"}>
                  {syncStatus.auto_sync_active
                    ? `Auto-sync: Every ${Math.max(1, Math.round((syncStatus.sync_interval_seconds || 900) / 60))}m`
                    : syncStatus.auto_sync_enabled
                    ? "Auto-sync: Configured"
                    : "Auto-sync: Disabled"}
                </StatusPill>
              )}
              {syncStatus?.source_available === true && (
                <StatusPill tone="success">Source Available</StatusPill>
              )}
              {syncStatus?.source_available === false && (
                <StatusPill tone="warning">Source Unavailable</StatusPill>
              )}
            </div>
            <p className="mt-1 text-xs text-[#64748B]">
              {syncStatus?.synced_at
                ? `Last run ${new Date(syncStatus.synced_at).toLocaleString()} · ${syncStatus.detail || ""}`
                : "No synchronization run recorded yet."}{" "}
              · Real-world zones: <strong className="text-[#172B2A]">{realCount}</strong> · Demo
              zones: <strong className="text-[#172B2A]">{demoCount}</strong>
            </p>
            {(syncStatus?.last_successful_synced_at || syncStatus?.next_scheduled_sync_at) && (
              <p className="mt-1 text-xs text-[#64748B]">
                {syncStatus.last_successful_synced_at
                  ? `Last successful sync: ${new Date(syncStatus.last_successful_synced_at).toLocaleString()}`
                  : "No successful sync recorded yet"}
                {syncStatus.next_scheduled_sync_at
                  ? ` · Next scheduled sync: ${new Date(syncStatus.next_scheduled_sync_at).toLocaleString()}`
                  : ""}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={handleManualSachetSync}
            disabled={syncing}
            className="inline-flex shrink-0 items-center gap-2 rounded-xl bg-[#124C46] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0E3B36] disabled:opacity-60"
          >
            <RefreshIcon className="h-3.5 w-3.5" />
            {syncing ? "Syncing Sachet..." : "Sync NDMA Sachet Alerts"}
          </button>
        </div>
      </SurfaceCard>

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Map Column */}
        <div className="lg:col-span-7">
          <SurfaceCard padding="p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-bold text-[#172B2A]">Safety Zones Map</h2>
              <span className="text-xs text-[#64748B]">
                Click map to set {form.geofence_type === "circle" ? "zone center" : "polygon vertex"}
              </span>
            </div>
            <LeafletMap
              geofences={geofences}
              viewTarget={viewTarget}
              focusTrigger={focusTrigger}
              clickable
              onMapClick={handleMapClick}
              previewCircle={previewCircle}
              previewPolygonVertices={previewPolygonVertices}
              heightClass="h-[380px] sm:h-[460px]"
            />
          </SurfaceCard>
        </div>

        {/* Create Safety Zone Form */}
        <div className="lg:col-span-5">
          <SurfaceCard padding="p-5">
            <h2 className="text-base font-bold text-[#172B2A]">Create Safety Zone</h2>
            <form onSubmit={handleCreateSubmit} className="mt-4 space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-[#172B2A]">Zone Name</label>
                <input
                  type="text"
                  required
                  value={form.name}
                  onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
                  placeholder="e.g., Mall Road Caution Zone"
                  className="mt-1 w-full rounded-xl border border-[#E2E8E5] px-3 py-2 text-xs"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-semibold text-[#172B2A]">Shape</label>
                  <select
                    value={form.geofence_type}
                    onChange={(e) => setForm((p) => ({ ...p, geofence_type: e.target.value }))}
                    className="mt-1 w-full rounded-xl border border-[#E2E8E5] bg-white px-2.5 py-2 text-xs"
                  >
                    <option value="circle">Circular Zone</option>
                    <option value="polygon">Polygon Zone</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-[#172B2A]">Category</label>
                  <select
                    value={form.zone_category}
                    onChange={(e) => setForm((p) => ({ ...p, zone_category: e.target.value }))}
                    className="mt-1 w-full rounded-xl border border-[#E2E8E5] bg-white px-2.5 py-2 text-xs"
                  >
                    <option value="demonstration">Demonstration</option>
                    <option value="advisory">Advisory</option>
                    <option value="caution">Caution</option>
                    <option value="restricted">Restricted</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-semibold text-[#172B2A]">Severity</label>
                  <select
                    value={form.severity}
                    onChange={(e) => setForm((p) => ({ ...p, severity: e.target.value }))}
                    className="mt-1 w-full rounded-xl border border-[#E2E8E5] bg-white px-2.5 py-2 text-xs"
                  >
                    <option value="low">Low</option>
                    <option value="moderate">Moderate</option>
                    <option value="high">High</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-[#172B2A]">Destination Label</label>
                  <input
                    type="text"
                    value={form.destination_label}
                    onChange={(e) => setForm((p) => ({ ...p, destination_label: e.target.value }))}
                    placeholder="e.g., Manali"
                    className="mt-1 w-full rounded-xl border border-[#E2E8E5] px-3 py-2 text-xs"
                  />
                </div>
              </div>

              {form.geofence_type === "circle" ? (
                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="block font-semibold text-[#172B2A]">Lat</label>
                    <input
                      type="number"
                      step="any"
                      value={form.center_lat}
                      onChange={(e) => setForm((p) => ({ ...p, center_lat: e.target.value }))}
                      className="mt-1 w-full rounded-xl border border-[#E2E8E5] px-2.5 py-1.5 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-[#172B2A]">Lon</label>
                    <input
                      type="number"
                      step="any"
                      value={form.center_lon}
                      onChange={(e) => setForm((p) => ({ ...p, center_lon: e.target.value }))}
                      className="mt-1 w-full rounded-xl border border-[#E2E8E5] px-2.5 py-1.5 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-[#172B2A]">Radius (m)</label>
                    <input
                      type="number"
                      value={form.radius_m}
                      onChange={(e) => setForm((p) => ({ ...p, radius_m: e.target.value }))}
                      className="mt-1 w-full rounded-xl border border-[#E2E8E5] px-2.5 py-1.5 text-xs"
                    />
                  </div>
                </div>
              ) : (
                <div className="rounded-xl bg-[#F7F8F5] p-3">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-[#172B2A]">
                      Polygon Vertices ({form.polygon_vertices.length})
                    </span>
                    <button
                      type="button"
                      onClick={() => setForm((p) => ({ ...p, polygon_vertices: [] }))}
                      className="font-semibold text-[#C62838] hover:underline"
                    >
                      Clear Vertices
                    </button>
                  </div>
                  <p className="mt-1 text-[11px] text-[#64748B]">
                    Click at least 3 points on the map to define the polygon boundary.
                  </p>
                </div>
              )}

              <div>
                <label className="block font-semibold text-[#172B2A]">Description</label>
                <textarea
                  rows={2}
                  value={form.description}
                  onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
                  className="mt-1 w-full rounded-xl border border-[#E2E8E5] px-3 py-2 text-xs"
                />
              </div>

              {formError && (
                <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-[#C62838]">
                  {formError}
                </div>
              )}
              {formSuccess && (
                <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-[#15803D]">
                  {formSuccess}
                </div>
              )}

              <button
                type="submit"
                disabled={creating}
                className="w-full rounded-xl bg-[#124C46] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#0E3B36] disabled:opacity-60"
              >
                {creating ? "Creating..." : "Create Safety Zone"}
              </button>
            </form>
          </SurfaceCard>
        </div>
      </div>

      {/* Configured Safety Zones List */}
      <SurfaceCard>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-base font-bold text-[#172B2A]">
            Configured Safety Zones ({geofences.length})
          </h2>
          <div className="flex flex-wrap gap-2">
            <select
              aria-label="Filter by origin"
              value={filterOrigin}
              onChange={(e) => setFilterOrigin(e.target.value)}
              className="rounded-xl border border-[#E2E8E5] bg-white px-3 py-1.5 text-xs font-semibold text-[#172B2A]"
            >
              <option value="all">All Origins</option>
              <option value="real">Real-World Only</option>
              <option value="demo">Demo Only</option>
            </select>
            <select
              aria-label="Filter by shape"
              value={filterType}
              onChange={(e) => setFilterType(e.target.value)}
              className="rounded-xl border border-[#E2E8E5] bg-white px-3 py-1.5 text-xs font-semibold text-[#172B2A]"
            >
              <option value="">All Shapes</option>
              <option value="circle">Circle</option>
              <option value="polygon">Polygon</option>
            </select>
            <select
              aria-label="Filter by status"
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value)}
              className="rounded-xl border border-[#E2E8E5] bg-white px-3 py-1.5 text-xs font-semibold text-[#172B2A]"
            >
              <option value="all">All Statuses</option>
              <option value="active">Active Only</option>
              <option value="inactive">Inactive Only</option>
            </select>
          </div>
        </div>

        {loadError && <div className="mt-4"><ErrorState message={loadError} onRetry={loadGeofences} /></div>}
        {loading && <div className="mt-4"><LoadingState message="Loading safety zones..." /></div>}

        {!loading && !loadError && (
          <div className="mt-4 space-y-3">
            {geofences.map((gf) => (
              <div
                key={gf.id}
                className="rounded-xl border border-[#E2E8E5] p-4 text-xs"
              >
                {editingId === gf.id && editForm ? (
                  <form onSubmit={handleSaveEdit} className="space-y-3">
                    <div className="grid gap-2 sm:grid-cols-3">
                      <input
                        type="text"
                        value={editForm.name}
                        onChange={(e) => setEditForm((p) => ({ ...p, name: e.target.value }))}
                        className="rounded-xl border border-[#E2E8E5] px-3 py-1.5"
                      />
                      <select
                        value={editForm.zone_category}
                        onChange={(e) =>
                          setEditForm((p) => ({ ...p, zone_category: e.target.value }))
                        }
                        className="rounded-xl border border-[#E2E8E5] bg-white px-2.5 py-1.5"
                      >
                        <option value="demonstration">Demonstration</option>
                        <option value="advisory">Advisory</option>
                        <option value="caution">Caution</option>
                        <option value="restricted">Restricted</option>
                      </select>
                      <select
                        value={editForm.severity}
                        onChange={(e) => setEditForm((p) => ({ ...p, severity: e.target.value }))}
                        className="rounded-xl border border-[#E2E8E5] bg-white px-2.5 py-1.5"
                      >
                        <option value="low">Low</option>
                        <option value="moderate">Moderate</option>
                        <option value="high">High</option>
                      </select>
                    </div>
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        className="rounded-xl border border-[#E2E8E5] px-3 py-1.5 font-semibold"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        disabled={updating}
                        className="rounded-xl bg-[#124C46] px-3.5 py-1.5 font-semibold text-white"
                      >
                        Save
                      </button>
                    </div>
                  </form>
                ) : (
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-bold text-[#172B2A]">{gf.name}</span>
                        <StatusPill tone={getZoneTone(gf)}>
                          {gf.zone_category} · {gf.severity}
                        </StatusPill>
                        <StatusPill tone={gf.is_active ? "success" : "neutral"}>
                          {gf.is_active ? "Active" : "Inactive"}
                        </StatusPill>
                        {gf.is_demo ? (
                          <StatusPill tone="warning">Demo</StatusPill>
                        ) : gf.source_dataset ? (
                          <StatusPill tone="primary">Official Source</StatusPill>
                        ) : (
                          <StatusPill tone="neutral">Manual</StatusPill>
                        )}
                      </div>
                      <p className="text-[#64748B]">
                        {gf.geofence_type === "circle"
                          ? `Circle · ${gf.radius_m} m radius`
                          : `Polygon · ${gf.polygon_vertices?.length || 0} vertices`}
                        {gf.destination_label ? ` · ${gf.destination_label}` : ""}
                        {gf.source_name ? ` · ${gf.source_name}` : ""}
                        {gf.expires_at
                          ? ` · Expires ${new Date(gf.expires_at).toLocaleString()}`
                          : ""}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => focusGeofenceOnMap(gf)}
                        className="rounded-xl border border-[#E2E8E5] px-3 py-1.5 font-semibold text-[#172B2A] hover:bg-[#F7F8F5]"
                      >
                        Focus
                      </button>
                      {!gf.source_dataset && (
                        <button
                          type="button"
                          onClick={() => startEdit(gf)}
                          className="rounded-xl border border-[#E2E8E5] px-3 py-1.5 font-semibold text-[#172B2A] hover:bg-[#F7F8F5]"
                        >
                          Edit
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={updating}
                        onClick={() => handleToggleActive(gf)}
                        className="rounded-xl bg-[#E6EEE9] px-3 py-1.5 font-semibold text-[#124C46] hover:bg-[#d5e5dc]"
                      >
                        {gf.is_active ? "Deactivate" : "Activate"}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </SurfaceCard>
    </div>
  );
}

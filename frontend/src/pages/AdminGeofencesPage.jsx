import { useCallback, useEffect, useState } from "react";

import ErrorState from "../components/ErrorState";
import LeafletMap from "../components/LeafletMap";
import LoadingState from "../components/LoadingState";
import {
  createAdminGeofence,
  extractErrorMessage,
  fetchAdminGeofences,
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

export default function AdminGeofencesPage() {
  const [geofences, setGeofences] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");

  const [filterType, setFilterType] = useState("");
  const [filterStatus, setFilterStatus] = useState("all"); // all | active | inactive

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
    const res = await fetchAdminGeofences({
      activeOnly,
      geofenceType: filterType,
    });
    if (!res.ok) {
      if (res.status !== 401) {
        setLoadError(extractErrorMessage(res, "Unable to fetch geofences."));
      }
      setLoading(false);
      return;
    }
    setGeofences(res.data?.items || []);
    setLoading(false);
  }, [filterType, filterStatus]);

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
      setFormError(extractErrorMessage(res, "Unable to create geofence."));
      return;
    }

    setFormSuccess(`Geofence "${res.data.name}" created cleanly.`);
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
      setFormError(extractErrorMessage(res, "Unable to update geofence status."));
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
      setFormError(extractErrorMessage(res, "Unable to update geofence details."));
      return;
    }

    setEditingId(null);
    setEditForm(null);
    setFormSuccess(`Geofence "${res.data.name}" updated.`);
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

  return (
    <main className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
      <header className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <p className="text-xs font-semibold uppercase tracking-wider text-teal-700">
          Administrator Geofence Console
        </p>
        <h1 className="mt-1 text-2xl font-bold text-slate-900">
          Circular &amp; Polygon Geofence Management
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Create PostGIS-validated demonstration geofences, inspect boundaries on the interactive map,
          edit details, and activate or deactivate zones without erasing historical event integrity.
        </p>
      </header>

      {formError && (
        <div
          role="alert"
          className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-900"
        >
          {formError}
        </div>
      )}
      {formSuccess && (
        <div
          role="status"
          className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900"
        >
          {formSuccess}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-3">
        <section className="space-y-3 lg:col-span-2">
          <LeafletMap
            geofences={geofences}
            viewTarget={viewTarget}
            focusTrigger={focusTrigger}
            clickable
            onMapClick={handleMapClick}
            previewCircle={previewCircle}
            previewPolygonVertices={previewPolygonVertices}
          />
          <p className="text-xs text-slate-600">
            Map interaction:{" "}
            {form.geofence_type === "circle"
              ? "Click anywhere on the map to set the circular zone center."
              : `Click multiple points on the map to add polygon vertices (${form.polygon_vertices.length} selected).`}
          </p>
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-base font-semibold text-slate-900">Create Geofence</h2>
          <form onSubmit={handleCreateSubmit} className="mt-4 space-y-3 text-xs">
            <div>
              <label htmlFor="gf-type" className="block font-medium text-slate-700">
                Zone Type
              </label>
              <select
                id="gf-type"
                value={form.geofence_type}
                onChange={(e) =>
                  setForm((prev) => ({
                    ...prev,
                    geofence_type: e.target.value,
                    polygon_vertices: [],
                  }))
                }
                className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-slate-900"
              >
                <option value="circle">Circular Geofence</option>
                <option value="polygon">Polygon Geofence</option>
              </select>
            </div>

            <div>
              <label htmlFor="gf-name" className="block font-medium text-slate-700">
                Zone Name
              </label>
              <input
                id="gf-name"
                type="text"
                required
                minLength={3}
                maxLength={150}
                value={form.name}
                onChange={(e) => setForm((prev) => ({ ...prev, name: e.target.value }))}
                placeholder="e.g., [DEMO] Shimla Ridge Advisory Circle"
                className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-slate-900"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label htmlFor="gf-category" className="block font-medium text-slate-700">
                  Category
                </label>
                <select
                  id="gf-category"
                  value={form.zone_category}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, zone_category: e.target.value }))
                  }
                  className="mt-1 block w-full rounded-lg border border-slate-300 px-2.5 py-2 text-slate-900"
                >
                  <option value="demonstration">Demonstration</option>
                  <option value="caution">Caution</option>
                  <option value="restricted">Restricted</option>
                  <option value="advisory">Advisory</option>
                </select>
              </div>
              <div>
                <label htmlFor="gf-severity" className="block font-medium text-slate-700">
                  Severity
                </label>
                <select
                  id="gf-severity"
                  value={form.severity}
                  onChange={(e) => setForm((prev) => ({ ...prev, severity: e.target.value }))}
                  className="mt-1 block w-full rounded-lg border border-slate-300 px-2.5 py-2 text-slate-900"
                >
                  <option value="low">Low</option>
                  <option value="moderate">Moderate</option>
                  <option value="high">High</option>
                </select>
              </div>
            </div>

            {form.geofence_type === "circle" ? (
              <>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label htmlFor="gf-lat" className="block font-medium text-slate-700">
                      Center Lat
                    </label>
                    <input
                      id="gf-lat"
                      type="number"
                      step="any"
                      value={form.center_lat}
                      onChange={(e) =>
                        setForm((prev) => ({ ...prev, center_lat: e.target.value }))
                      }
                      className="mt-1 block w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-slate-900"
                    />
                  </div>
                  <div>
                    <label htmlFor="gf-lon" className="block font-medium text-slate-700">
                      Center Lon
                    </label>
                    <input
                      id="gf-lon"
                      type="number"
                      step="any"
                      value={form.center_lon}
                      onChange={(e) =>
                        setForm((prev) => ({ ...prev, center_lon: e.target.value }))
                      }
                      className="mt-1 block w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-slate-900"
                    />
                  </div>
                </div>
                <div>
                  <label htmlFor="gf-radius" className="block font-medium text-slate-700">
                    Radius (metres, 1–50000)
                  </label>
                  <input
                    id="gf-radius"
                    type="number"
                    min={1}
                    max={50000}
                    step="any"
                    value={form.radius_m}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, radius_m: e.target.value }))
                    }
                    className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-1.5 text-slate-900"
                  />
                </div>
              </>
            ) : (
              <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-3">
                <p className="font-medium text-slate-800">
                  Selected Vertices: {form.polygon_vertices.length} (minimum 3)
                </p>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setForm((prev) => ({
                        ...prev,
                        polygon_vertices: prev.polygon_vertices.slice(0, -1),
                      }))
                    }
                    className="rounded border border-slate-300 bg-white px-2.5 py-1 font-semibold text-slate-700 hover:bg-slate-100"
                  >
                    Undo Vertex
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setForm((prev) => ({ ...prev, polygon_vertices: [] }))
                    }
                    className="rounded border border-slate-300 bg-white px-2.5 py-1 font-semibold text-rose-700 hover:bg-rose-50"
                  >
                    Clear Vertices
                  </button>
                </div>
              </div>
            )}

            <div>
              <label htmlFor="gf-dest" className="block font-medium text-slate-700">
                Destination Label (Optional)
              </label>
              <input
                id="gf-dest"
                type="text"
                maxLength={120}
                value={form.destination_label}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, destination_label: e.target.value }))
                }
                placeholder="e.g., Manali (Demo)"
                className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-1.5 text-slate-900"
              />
            </div>

            <div>
              <label htmlFor="gf-desc" className="block font-medium text-slate-700">
                Description
              </label>
              <textarea
                id="gf-desc"
                rows={2}
                maxLength={1000}
                value={form.description}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, description: e.target.value }))
                }
                placeholder="Illustrative description for demonstration zone..."
                className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-1.5 text-slate-900"
              />
            </div>

            <label className="flex items-center gap-2 text-slate-700">
              <input
                type="checkbox"
                checked={form.is_demo}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, is_demo: e.target.checked }))
                }
                className="h-4 w-4 rounded border-slate-300 text-teal-700"
              />
              <span>Label as Demonstration Data</span>
            </label>

            <button
              type="submit"
              disabled={creating}
              className="w-full rounded-lg bg-teal-700 px-4 py-2.5 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-60"
            >
              {creating ? "Creating Geofence..." : "Create Geofence"}
            </button>
          </form>
        </section>
      </div>

      {editingId && editForm && (
        <section className="rounded-2xl border border-teal-300 bg-teal-50/40 p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-slate-900">
              Edit Geofence #{editingId}
            </h2>
            <button
              type="button"
              onClick={() => {
                setEditingId(null);
                setEditForm(null);
              }}
              className="text-xs font-semibold text-slate-600 hover:underline"
            >
              Cancel
            </button>
          </div>
          <form onSubmit={handleSaveEdit} className="mt-4 grid gap-3 text-xs sm:grid-cols-3">
            <div>
              <label className="block font-medium text-slate-700">Name</label>
              <input
                type="text"
                required
                minLength={3}
                value={editForm.name}
                onChange={(e) => setEditForm((prev) => ({ ...prev, name: e.target.value }))}
                className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700">Category</label>
              <select
                value={editForm.zone_category}
                onChange={(e) =>
                  setEditForm((prev) => ({ ...prev, zone_category: e.target.value }))
                }
                className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5"
              >
                <option value="demonstration">Demonstration</option>
                <option value="caution">Caution</option>
                <option value="restricted">Restricted</option>
                <option value="advisory">Advisory</option>
              </select>
            </div>
            <div>
              <label className="block font-medium text-slate-700">Severity</label>
              <select
                value={editForm.severity}
                onChange={(e) =>
                  setEditForm((prev) => ({ ...prev, severity: e.target.value }))
                }
                className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5"
              >
                <option value="low">Low</option>
                <option value="moderate">Moderate</option>
                <option value="high">High</option>
              </select>
            </div>
            {editForm.geofence_type === "circle" && (
              <div>
                <label className="block font-medium text-slate-700">Radius (m)</label>
                <input
                  type="number"
                  min={1}
                  max={50000}
                  value={editForm.radius_m}
                  onChange={(e) =>
                    setEditForm((prev) => ({ ...prev, radius_m: e.target.value }))
                  }
                  className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5"
                />
              </div>
            )}
            <div className="sm:col-span-2">
              <label className="block font-medium text-slate-700">Description</label>
              <input
                type="text"
                value={editForm.description}
                onChange={(e) =>
                  setEditForm((prev) => ({ ...prev, description: e.target.value }))
                }
                className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5"
              />
            </div>
            <div className="flex items-end sm:col-span-3">
              <button
                type="submit"
                disabled={updating}
                className="rounded-lg bg-slate-900 px-4 py-2 font-semibold text-white hover:bg-slate-800"
              >
                {updating ? "Saving..." : "Save Changes"}
              </button>
            </div>
          </form>
        </section>
      )}

      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">
              Configured Geofences ({geofences.length})
            </h2>
            <p className="text-xs text-slate-500">
              Deactivation preserves historical geofence event logs without producing synthetic boundary events.
            </p>
          </div>

          <div className="flex flex-wrap gap-2 text-xs">
            <select
              aria-label="Filter by zone type"
              value={filterType}
              onChange={(e) => setFilterType(e.target.value)}
              className="rounded-lg border border-slate-300 px-3 py-1.5 text-slate-800"
            >
              <option value="">All Types</option>
              <option value="circle">Circle Only</option>
              <option value="polygon">Polygon Only</option>
            </select>
            <select
              aria-label="Filter by active status"
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value)}
              className="rounded-lg border border-slate-300 px-3 py-1.5 text-slate-800"
            >
              <option value="all">All Statuses</option>
              <option value="active">Active Only</option>
              <option value="inactive">Inactive Only</option>
            </select>
          </div>
        </div>

        {loading ? (
          <div className="mt-4">
            <LoadingState message="Loading configured geofences..." />
          </div>
        ) : loadError ? (
          <div className="mt-4">
            <ErrorState title="Could not load geofences" message={loadError} onRetry={loadGeofences} />
          </div>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
              <thead className="bg-slate-50 text-[11px] font-semibold uppercase text-slate-600">
                <tr>
                  <th className="px-3 py-2.5">Name</th>
                  <th className="px-3 py-2.5">Type</th>
                  <th className="px-3 py-2.5">Category / Severity</th>
                  <th className="px-3 py-2.5">Status</th>
                  <th className="px-3 py-2.5">Updated</th>
                  <th className="px-3 py-2.5">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {geofences.map((gf) => (
                  <tr key={gf.id}>
                    <td className="px-3 py-3">
                      <button
                        type="button"
                        onClick={() => focusGeofenceOnMap(gf)}
                        className="text-left font-semibold text-teal-800 hover:underline"
                      >
                        {gf.name}
                      </button>
                      {gf.destination_label && (
                        <p className="text-[11px] text-slate-500">{gf.destination_label}</p>
                      )}
                    </td>
                    <td className="px-3 py-3 capitalize text-slate-700">
                      {gf.geofence_type}
                      {gf.radius_m ? ` (${Math.round(gf.radius_m)} m)` : ""}
                    </td>
                    <td className="px-3 py-3 capitalize text-slate-700">
                      {gf.zone_category} &bull; {gf.severity}
                    </td>
                    <td className="px-3 py-3">
                      <span
                        className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                          gf.is_active
                            ? "bg-emerald-100 text-emerald-800"
                            : "bg-slate-200 text-slate-700"
                        }`}
                      >
                        {gf.is_active ? "Active" : "Inactive"}
                      </span>
                    </td>
                    <td className="px-3 py-3 text-slate-600">
                      {new Date(gf.updated_at).toLocaleString()}
                    </td>
                    <td className="px-3 py-3">
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => startEdit(gf)}
                          className="rounded border border-slate-300 px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-50"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          disabled={updating}
                          onClick={() => handleToggleActive(gf)}
                          className={`rounded px-2.5 py-1 font-medium ${
                            gf.is_active
                              ? "border border-rose-300 text-rose-700 hover:bg-rose-50"
                              : "border border-emerald-300 text-emerald-700 hover:bg-emerald-50"
                          }`}
                        >
                          {gf.is_active ? "Deactivate" : "Activate"}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </main>
  );
}

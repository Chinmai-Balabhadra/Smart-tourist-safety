import { useEffect, useRef, useState } from "react";
import L from "leaflet";
import markerIcon2x from "leaflet/dist/images/marker-icon-2x.png";
import markerIcon from "leaflet/dist/images/marker-icon.png";
import markerShadow from "leaflet/dist/images/marker-shadow.png";
import {
  Circle,
  MapContainer,
  Marker,
  Polygon,
  Popup,
  TileLayer,
  useMap,
  useMapEvents,
} from "react-leaflet";

import {
  ACTIVE_LOCATION_ZOOM,
  DEFAULT_INDIA_CENTER,
  DEFAULT_INDIA_ZOOM,
  getGeofenceStyle,
} from "../utils/geolocation";
import { formatDistanceM } from "../utils/safety";

L.Icon.Default.mergeOptions({
  iconRetinaUrl: markerIcon2x,
  iconUrl: markerIcon,
  shadowUrl: markerShadow,
});

const TOURIST_ICON = new L.Icon({
  iconRetinaUrl: markerIcon2x,
  iconUrl: markerIcon,
  shadowUrl: markerShadow,
  iconSize: [25, 41],
  iconAnchor: [12, 41],
  popupAnchor: [1, -34],
  shadowSize: [41, 41],
});

const HOSPITAL_ICON = L.divIcon({
  className: "sts-facility-marker",
  html: '<div style="display:flex;align-items:center;justify-content:center;width:28px;height:28px;border-radius:9999px;background:#dc2626;color:#ffffff;font-weight:700;font-size:15px;border:2px solid #ffffff;box-shadow:0 2px 6px rgba(15,23,42,0.35);">+</div>',
  iconSize: [28, 28],
  iconAnchor: [14, 14],
  popupAnchor: [0, -14],
});

const POLICE_ICON = L.divIcon({
  className: "sts-facility-marker",
  html: '<div style="display:flex;align-items:center;justify-content:center;width:28px;height:28px;border-radius:9999px;background:#1d4ed8;color:#ffffff;font-weight:700;font-size:12px;border:2px solid #ffffff;box-shadow:0 2px 6px rgba(15,23,42,0.35);">P</div>',
  iconSize: [28, 28],
  iconAnchor: [14, 14],
  popupAnchor: [0, -14],
});

function ViewportController({ targetCenter, targetZoom, focusTrigger }) {
  const map = useMap();
  const lastTriggerRef = useRef(null);

  useEffect(() => {
    if (!targetCenter || focusTrigger === null || focusTrigger === undefined) return;
    if (lastTriggerRef.current === focusTrigger) return;
    lastTriggerRef.current = focusTrigger;
    map.setView(targetCenter, targetZoom ?? ACTIVE_LOCATION_ZOOM, { animate: true });
  }, [map, targetCenter, targetZoom, focusTrigger]);

  return null;
}

function MapClickHandler({ enabled, onMapClick }) {
  useMapEvents({
    click(event) {
      if (enabled && onMapClick) {
        onMapClick(event.latlng.lat, event.latlng.lng);
      }
    },
  });
  return null;
}

export default function LeafletMap({
  geofences = [],
  facilities = [],
  searchRadiusOverlay = null,
  position = null,
  mode = "live",
  viewTarget = null,
  focusTrigger = null,
  clickable = false,
  onMapClick = null,
  previewCircle = null,
  previewPolygonVertices = null,
  onRecenter = null,
  heightClass = "h-[340px] sm:h-[440px]",
}) {
  const [tileError, setTileError] = useState(false);

  const initialCenter = viewTarget?.center || DEFAULT_INDIA_CENTER;
  const initialZoom = viewTarget?.zoom ?? DEFAULT_INDIA_ZOOM;

  return (
    <div className="space-y-3">
      {tileError && (
        <div
          role="alert"
          className="rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900"
        >
          OpenStreetMap tiles failed to load (network offline or rate-limited). Coordinate detection
          and PostGIS geofencing continue functioning locally.
        </div>
      )}

      <div className={`relative w-full overflow-hidden rounded-xl border border-slate-300 bg-slate-100 shadow-sm ${heightClass}`}>
        <MapContainer
          center={initialCenter}
          zoom={initialZoom}
          scrollWheelZoom
          className="h-full w-full z-0"
        >
          <TileLayer
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
            eventHandlers={{
              tileerror: () => setTileError(true),
              tileload: () => setTileError(false),
            }}
          />

          <ViewportController
            targetCenter={viewTarget?.center}
            targetZoom={viewTarget?.zoom}
            focusTrigger={focusTrigger}
          />
          <MapClickHandler enabled={clickable} onMapClick={onMapClick} />

          {geofences.map((gf) => {
            const style = getGeofenceStyle(gf);
            const popupContent = (
              <div className="min-w-[180px] space-y-1 text-xs">
                <div className="flex flex-wrap items-center gap-1.5">
                  {gf.is_demo && (
                    <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-900">
                      DEMO DATA
                    </span>
                  )}
                  <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-slate-700">
                    {gf.zone_category} &bull; {gf.severity}
                  </span>
                </div>
                <p className="font-semibold text-slate-900">{gf.name}</p>
                <p className="text-slate-600">{gf.description || "No description provided."}</p>
                <p className="text-[11px] text-slate-500">
                  Type: {gf.geofence_type}
                  {gf.radius_m ? ` (${Math.round(gf.radius_m)} m radius)` : ""}
                  {!gf.is_active ? " • Inactive" : ""}
                </p>
              </div>
            );

            if (gf.geofence_type === "circle" && gf.center) {
              return (
                <Circle
                  key={`gf-${gf.id}`}
                  center={[gf.center.latitude, gf.center.longitude]}
                  radius={gf.radius_m}
                  pathOptions={style}
                >
                  <Popup>{popupContent}</Popup>
                </Circle>
              );
            }

            if (
              gf.geofence_type === "polygon" &&
              Array.isArray(gf.polygon_vertices) &&
              gf.polygon_vertices.length >= 3
            ) {
              return (
                <Polygon
                  key={`gf-${gf.id}`}
                  positions={gf.polygon_vertices.map((v) => [v.latitude, v.longitude])}
                  pathOptions={style}
                >
                  <Popup>{popupContent}</Popup>
                </Polygon>
              );
            }

            return null;
          })}

          {previewCircle &&
            Number.isFinite(previewCircle.latitude) &&
            Number.isFinite(previewCircle.longitude) &&
            Number.isFinite(previewCircle.radius_m) &&
            previewCircle.radius_m > 0 && (
              <Circle
                center={[previewCircle.latitude, previewCircle.longitude]}
                radius={previewCircle.radius_m}
                pathOptions={{
                  color: "#0f766e",
                  fillColor: "#2dd4bf",
                  fillOpacity: 0.25,
                  weight: 2,
                  dashArray: "5 5",
                }}
              />
            )}

          {Array.isArray(previewPolygonVertices) && previewPolygonVertices.length >= 2 && (
            <Polygon
              positions={previewPolygonVertices.map((v) => [v.latitude, v.longitude])}
              pathOptions={{
                color: "#0f766e",
                fillColor: "#2dd4bf",
                fillOpacity: 0.25,
                weight: 2,
                dashArray: "5 5",
              }}
            />
          )}

          {Array.isArray(previewPolygonVertices) &&
            previewPolygonVertices.map((v, idx) => (
              <Circle
                key={`vertex-${idx}-${v.latitude}-${v.longitude}`}
                center={[v.latitude, v.longitude]}
                radius={12}
                pathOptions={{
                  color: "#0f766e",
                  fillColor: "#0f766e",
                  fillOpacity: 0.9,
                  weight: 1,
                }}
              />
            ))}

          {position &&
            Number.isFinite(position.latitude) &&
            Number.isFinite(position.longitude) && (
              <>
                {mode === "live" &&
                  typeof position.accuracy_m === "number" &&
                  position.accuracy_m > 0 && (
                    <Circle
                      center={[position.latitude, position.longitude]}
                      radius={position.accuracy_m}
                      pathOptions={{
                        color: "#0284c7",
                        fillColor: "#38bdf8",
                        fillOpacity: 0.14,
                        weight: 1.5,
                        dashArray: "4 4",
                      }}
                    />
                  )}

                <Marker
                  position={[position.latitude, position.longitude]}
                  icon={TOURIST_ICON}
                >
                  <Popup>
                    <div className="space-y-1 text-xs">
                      <p className="font-semibold text-slate-900">
                        {mode === "simulation"
                          ? "Simulated Tourist Position"
                          : "Current Browser GPS Position"}
                      </p>
                      <p className="font-mono text-slate-700">
                        {position.latitude.toFixed(5)}, {position.longitude.toFixed(5)}
                      </p>
                      {typeof position.accuracy_m === "number" && (
                        <p className="text-slate-600">
                          Reported accuracy: &plusmn;{Math.round(position.accuracy_m)} m
                        </p>
                      )}
                    </div>
                  </Popup>
                </Marker>
              </>
            )}

          {searchRadiusOverlay &&
            Number.isFinite(searchRadiusOverlay.latitude) &&
            Number.isFinite(searchRadiusOverlay.longitude) &&
            Number.isFinite(searchRadiusOverlay.radius_m) &&
            searchRadiusOverlay.radius_m > 0 && (
              <Circle
                center={[searchRadiusOverlay.latitude, searchRadiusOverlay.longitude]}
                radius={searchRadiusOverlay.radius_m}
                pathOptions={{
                  color: "#0e7490",
                  fillColor: "#06b6d4",
                  fillOpacity: 0.06,
                  weight: 1.5,
                  dashArray: "6 6",
                }}
              />
            )}

          {Array.isArray(facilities) &&
            facilities.map((facility) => {
              if (
                !Number.isFinite(facility?.latitude) ||
                !Number.isFinite(facility?.longitude)
              ) {
                return null;
              }
              const isHospital = facility.category === "hospital";
              return (
                <Marker
                  key={`facility-${facility.osm_type}-${facility.osm_id}`}
                  position={[facility.latitude, facility.longitude]}
                  icon={isHospital ? HOSPITAL_ICON : POLICE_ICON}
                >
                  <Popup>
                    <div className="min-w-[200px] space-y-1 text-xs">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${
                            isHospital
                              ? "bg-red-100 text-red-900"
                              : "bg-blue-100 text-blue-900"
                          }`}
                        >
                          {isHospital ? "Hospital" : "Police Station"}
                        </span>
                        <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-700">
                          Approx. {formatDistanceM(facility.distance_m)}
                        </span>
                      </div>
                      <p className="font-semibold text-slate-900">{facility.name}</p>
                      {facility.address && (
                        <p className="text-slate-600">{facility.address}</p>
                      )}
                      {facility.phone && (
                        <p className="text-slate-700">Phone: {facility.phone}</p>
                      )}
                      {facility.opening_hours && (
                        <p className="text-slate-600">Hours: {facility.opening_hours}</p>
                      )}
                      {facility.emergency_tag && (
                        <p className="text-slate-600">Emergency: {facility.emergency_tag}</p>
                      )}
                      {facility.osm_url && (
                        <a
                          href={facility.osm_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-block font-medium text-sky-700 underline hover:text-sky-900"
                        >
                          View on OpenStreetMap
                        </a>
                      )}
                    </div>
                  </Popup>
                </Marker>
              );
            })}
        </MapContainer>

        {!position && !previewCircle && (!previewPolygonVertices || previewPolygonVertices.length === 0) && (
          <div className="pointer-events-none absolute bottom-3 left-3 right-12 z-[400] max-w-md rounded-lg border border-slate-300 bg-white/95 px-3 py-2 text-xs text-slate-700 shadow">
            Location not yet captured. Neutral map view shown (not your actual location).
          </div>
        )}

        {onRecenter && position && (
          <button
            type="button"
            onClick={onRecenter}
            className="absolute right-3 top-3 z-[400] rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 shadow hover:bg-slate-50"
          >
            Recenter
          </button>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs text-slate-700">
        <span className="font-semibold text-slate-900">Legend:</span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-3 w-3 rounded-full border-2 border-sky-600 bg-sky-200/60" />
          GPS Accuracy Circle
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-3 w-3 rounded-sm border-2 border-rose-700 bg-rose-400/40" />
          Demo Restricted Zone
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-3 w-3 rounded-sm border-2 border-amber-700 bg-amber-400/40" />
          Demo Caution Zone
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-3 w-3 rounded-sm border-2 border-indigo-700 bg-indigo-400/40" />
          Demo Advisory Zone
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-3 w-3 rounded-sm border-2 border-teal-700 bg-teal-400/40" />
          Other Demo Zone
        </span>
        {Array.isArray(facilities) && facilities.length > 0 && (
          <>
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-red-600 text-[10px] font-bold text-white">
                +
              </span>
              Hospital (OSM)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-blue-700 text-[10px] font-bold text-white">
                P
              </span>
              Police (OSM)
            </span>
          </>
        )}
      </div>
    </div>
  );
}

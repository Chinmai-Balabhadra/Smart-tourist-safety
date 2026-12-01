from dataclasses import dataclass, field
from datetime import datetime, timezone
import csv
import io
import json
import logging
import math
from typing import Any, Dict, List, Optional, Tuple

from sqlalchemy import select, text
from sqlalchemy.orm import Session

from app.models.geofence import Geofence


logger = logging.getLogger(__name__)
MIN_POLYGON_AREA_SQ_M = 10.0


@dataclass
class NormalizedHazardRecord:
    """Normalized geospatial hazard/permit record ready for idempotent PostGIS ingestion."""

    source_dataset: str
    source_record_id: str
    name: str
    description: str
    zone_category: str  # advisory | caution | restricted | permit_required | other
    severity: str  # low | moderate | high
    geofence_type: str  # circle | polygon
    source_name: str
    source_url: Optional[str] = None
    hazard_type: Optional[str] = None
    destination_label: Optional[str] = None
    center_lat: Optional[float] = None
    center_lon: Optional[float] = None
    radius_m: Optional[float] = None
    polygon_lon_lat: Optional[List[Tuple[float, float]]] = None
    source_severity: Optional[str] = None
    source_urgency: Optional[str] = None
    source_certainty: Optional[str] = None
    source_status: Optional[str] = "Actual"
    restriction_type: Optional[str] = None
    applicability: Optional[str] = None
    instructions: Optional[str] = None
    source_references: Optional[str] = None
    data_timestamp: Optional[datetime] = None
    effective_at: Optional[datetime] = None
    expires_at: Optional[datetime] = None
    is_derived: bool = False
    is_historical: bool = False
    is_active: bool = True


@dataclass
class IngestionReport:
    source_dataset: str
    fetched_count: int = 0
    inserted_count: int = 0
    updated_count: int = 0
    expired_count: int = 0
    rejected_count: int = 0
    rejected_reasons: List[str] = field(default_factory=list)
    dry_run: bool = False


def validate_wgs84_coord(lat: float, lon: float) -> bool:
    return (
        isinstance(lat, (int, float))
        and isinstance(lon, (int, float))
        and math.isfinite(lat)
        and math.isfinite(lon)
        and -90.0 <= float(lat) <= 90.0
        and -180.0 <= float(lon) <= 180.0
    )


def _close_ring(coords: List[Tuple[float, float]]) -> Optional[List[Tuple[float, float]]]:
    if len(coords) < 3:
        return None
    cleaned: List[Tuple[float, float]] = []
    for lon, lat in coords:
        if not validate_wgs84_coord(lat, lon):
            return None
        cleaned.append((float(lon), float(lat)))
    distinct = {(round(lon, 6), round(lat, 6)) for lon, lat in cleaned}
    if len(distinct) < 3:
        return None
    if cleaned[0] != cleaned[-1]:
        cleaned.append(cleaned[0])
    return cleaned


def _ring_to_wkt(ring: List[Tuple[float, float]]) -> str:
    ring_str = ", ".join(f"{lon:.6f} {lat:.6f}" for lon, lat in ring)
    return f"SRID=4326;POLYGON(({ring_str}))"


def parse_geojson_features(
    geojson_payload: Dict[str, Any],
    *,
    source_dataset: str,
    source_name: str,
    source_url: str,
    default_category: str = "advisory",
    default_severity: str = "moderate",
    hazard_type: str = "geospatial_hazard",
    is_derived: bool = False,
    is_historical: bool = False,
    restriction_type: Optional[str] = None,
    applicability: Optional[str] = None,
    simplify_tolerance: float = 0.002,
) -> Tuple[List[NormalizedHazardRecord], List[str]]:
    """Parse GeoJSON FeatureCollection into validated NormalizedHazardRecord items."""
    features = geojson_payload.get("features") if isinstance(geojson_payload, dict) else None
    if not isinstance(features, list):
        return [], ["GeoJSON payload missing 'features' list."]

    records: List[NormalizedHazardRecord] = []
    rejected: List[str] = []

    for idx, feat in enumerate(features):
        if not isinstance(feat, dict):
            rejected.append(f"Feature #{idx}: not an object.")
            continue
        geom = feat.get("geometry")
        props = feat.get("properties") if isinstance(feat.get("properties"), dict) else {}
        if not isinstance(geom, dict):
            rejected.append(f"Feature #{idx}: missing geometry.")
            continue

        gtype = geom.get("type")
        coords = geom.get("coordinates")
        base_id = str(props.get("id") or feat.get("id") or f"feat-{idx}").strip()
        name = str(props.get("name") or props.get("title") or f"Safety Zone {base_id}").strip()[:150]
        desc = str(props.get("description") or "").strip()
        cat = str(props.get("zone_category") or default_category).strip().lower()
        if cat not in ("advisory", "caution", "restricted", "permit_required", "other"):
            cat = default_category
        sev = str(props.get("severity") or default_severity).strip().lower()
        if sev not in ("low", "moderate", "high"):
            sev = default_severity

        if gtype == "Point" and isinstance(coords, list) and len(coords) >= 2:
            lon, lat = coords[0], coords[1]
            if not validate_wgs84_coord(lat, lon):
                rejected.append(f"Feature {base_id}: invalid Point coordinates.")
                continue
            radius_m = float(props.get("radius_m") or 500.0)
            radius_m = max(50.0, min(50000.0, radius_m))
            records.append(
                NormalizedHazardRecord(
                    source_dataset=source_dataset,
                    source_record_id=base_id,
                    name=name,
                    description=desc,
                    zone_category=cat,
                    severity=sev,
                    geofence_type="circle",
                    source_name=source_name,
                    source_url=source_url,
                    hazard_type=str(props.get("hazard_type") or hazard_type),
                    destination_label=props.get("destination_label"),
                    center_lat=float(lat),
                    center_lon=float(lon),
                    radius_m=radius_m,
                    restriction_type=props.get("restriction_type") or restriction_type,
                    applicability=props.get("applicability") or applicability,
                    instructions=props.get("instructions"),
                    is_derived=bool(props.get("is_derived", is_derived)),
                    is_historical=bool(props.get("is_historical", is_historical)),
                )
            )
        elif gtype == "Polygon" and isinstance(coords, list) and len(coords) >= 1:
            outer = _close_ring([(pt[0], pt[1]) for pt in coords[0] if isinstance(pt, list) and len(pt) >= 2])
            if outer is None:
                rejected.append(f"Feature {base_id}: invalid Polygon ring.")
                continue
            records.append(
                NormalizedHazardRecord(
                    source_dataset=source_dataset,
                    source_record_id=base_id,
                    name=name,
                    description=desc,
                    zone_category=cat,
                    severity=sev,
                    geofence_type="polygon",
                    source_name=source_name,
                    source_url=source_url,
                    hazard_type=str(props.get("hazard_type") or hazard_type),
                    destination_label=props.get("destination_label"),
                    polygon_lon_lat=outer,
                    restriction_type=props.get("restriction_type") or restriction_type,
                    applicability=props.get("applicability") or applicability,
                    instructions=props.get("instructions"),
                    is_derived=bool(props.get("is_derived", is_derived)),
                    is_historical=bool(props.get("is_historical", is_historical)),
                )
            )
        elif gtype == "MultiPolygon" and isinstance(coords, list):
            for p_idx, poly_coords in enumerate(coords):
                if not isinstance(poly_coords, list) or not poly_coords:
                    continue
                outer = _close_ring(
                    [(pt[0], pt[1]) for pt in poly_coords[0] if isinstance(pt, list) and len(pt) >= 2]
                )
                if outer is None:
                    rejected.append(f"Feature {base_id} part {p_idx}: invalid ring.")
                    continue
                part_id = base_id if len(coords) == 1 else f"{base_id}#part{p_idx + 1}"
                records.append(
                    NormalizedHazardRecord(
                        source_dataset=source_dataset,
                        source_record_id=part_id,
                        name=name,
                        description=desc,
                        zone_category=cat,
                        severity=sev,
                        geofence_type="polygon",
                        source_name=source_name,
                        source_url=source_url,
                        hazard_type=str(props.get("hazard_type") or hazard_type),
                        destination_label=props.get("destination_label"),
                        polygon_lon_lat=outer,
                        restriction_type=props.get("restriction_type") or restriction_type,
                        applicability=props.get("applicability") or applicability,
                        instructions=props.get("instructions"),
                        is_derived=bool(props.get("is_derived", is_derived)),
                        is_historical=bool(props.get("is_historical", is_historical)),
                    )
                )
        else:
            rejected.append(f"Feature {base_id}: unsupported geometry type '{gtype}'.")

    return records, rejected


def parse_csv_blackspots(
    csv_text: str,
    *,
    source_dataset: str = "morth_blackspots",
    source_name: str = "Ministry of Road Transport and Highways (MoRTH)",
    source_url: str = "https://data.gov.in/",
    buffer_radius_m: float = 500.0,
) -> Tuple[List[NormalizedHazardRecord], List[str]]:
    """Parse CSV rows with lat/lon into explicitly labeled derived analytical caution buffers."""
    reader = csv.DictReader(io.StringIO(csv_text))
    records: List[NormalizedHazardRecord] = []
    rejected: List[str] = []
    safe_radius = max(100.0, min(5000.0, float(buffer_radius_m)))

    for idx, row in enumerate(reader):
        raw_lat = row.get("latitude") or row.get("lat") or row.get("Latitude")
        raw_lon = row.get("longitude") or row.get("lon") or row.get("Longitude")
        try:
            lat = float(raw_lat)
            lon = float(raw_lon)
        except (TypeError, ValueError):
            rejected.append(f"Row {idx + 1}: missing or non-numeric coordinates.")
            continue
        if not validate_wgs84_coord(lat, lon):
            rejected.append(f"Row {idx + 1}: coordinates out of WGS84 range.")
            continue

        rec_id = str(row.get("id") or row.get("blackspot_id") or f"row-{idx + 1}").strip()
        place = str(row.get("name") or row.get("location") or row.get("place") or f"Blackspot {rec_id}").strip()
        state = str(row.get("state") or "").strip()
        records.append(
            NormalizedHazardRecord(
                source_dataset=source_dataset,
                source_record_id=rec_id,
                name=f"Caution Buffer: {place}"[:150],
                description=(
                    f"Derived {int(safe_radius)} m analytical caution buffer around historical "
                    f"MoRTH accident blackspot record ({place}{f', {state}' if state else ''}). "
                    "Not an official government hazard polygon."
                ),
                zone_category="caution",
                severity="moderate",
                geofence_type="circle",
                source_name=source_name,
                source_url=source_url,
                hazard_type="accident_blackspot_buffer",
                destination_label=state or None,
                center_lat=lat,
                center_lon=lon,
                radius_m=safe_radius,
                is_derived=True,
                is_historical=True,
            )
        )

    return records, rejected


def upsert_hazard_records(
    db: Session,
    records: List[NormalizedHazardRecord],
    *,
    source_dataset: str,
    dry_run: bool = False,
    simplify_tolerance: float = 0.002,
) -> IngestionReport:
    """Idempotently validate via PostGIS and upsert NormalizedHazardRecord items."""
    report = IngestionReport(
        source_dataset=source_dataset,
        fetched_count=len(records),
        dry_run=dry_run,
    )
    now = datetime.now(timezone.utc)

    for rec in records:
        if rec.geofence_type == "circle":
            if rec.center_lat is None or rec.center_lon is None or not validate_wgs84_coord(rec.center_lat, rec.center_lon):
                report.rejected_count += 1
                report.rejected_reasons.append(f"{rec.source_record_id}: invalid circle center.")
                continue
            if rec.radius_m is None or rec.radius_m <= 0 or rec.radius_m > 50000:
                report.rejected_count += 1
                report.rejected_reasons.append(f"{rec.source_record_id}: invalid radius_m={rec.radius_m}.")
                continue
            center_wkt = f"SRID=4326;POINT({rec.center_lon:.8f} {rec.center_lat:.8f})"
            polygon_wkt = None
        else:
            if not rec.polygon_lon_lat:
                report.rejected_count += 1
                report.rejected_reasons.append(f"{rec.source_record_id}: missing polygon vertices.")
                continue
            raw_wkt = _ring_to_wkt(rec.polygon_lon_lat)
            # Validate, repair minor self-intersections, and simplify via PostGIS
            row = db.execute(
                text(
                    "SELECT ST_AsEWKT(g_simp), ST_IsValid(g_simp), ST_Area(g_simp::geography) "
                    "FROM ("
                    "  SELECT ST_SimplifyPreserveTopology("
                    "    ST_CollectionExtract(ST_MakeValid(ST_GeomFromEWKT(:wkt)), 3), :tol"
                    "  ) AS g_simp"
                    ") q"
                ),
                {"wkt": raw_wkt, "tol": simplify_tolerance},
            ).first()
            if row is None or not row[0] or not bool(row[1]) or float(row[2] or 0.0) < MIN_POLYGON_AREA_SQ_M:
                report.rejected_count += 1
                report.rejected_reasons.append(f"{rec.source_record_id}: invalid or degenerate polygon.")
                continue
            # Ensure single POLYGON (take largest polygon if MultiPolygon after MakeValid)
            poly_check = db.execute(
                text(
                    "SELECT ST_GeometryType(g), ST_AsEWKT("
                    "  CASE WHEN ST_GeometryType(g) = 'ST_MultiPolygon' "
                    "  THEN (SELECT geom FROM ST_Dump(g) ORDER BY ST_Area(geom::geography) DESC LIMIT 1) "
                    "  ELSE g END"
                    ") FROM (SELECT ST_GeomFromEWKT(:wkt) AS g) t"
                ),
                {"wkt": row[0]},
            ).first()
            if poly_check is None or not poly_check[1]:
                report.rejected_count += 1
                report.rejected_reasons.append(f"{rec.source_record_id}: unable to extract single polygon.")
                continue
            polygon_wkt = poly_check[1]
            center_wkt = None

        if dry_run:
            report.inserted_count += 1
            continue

        existing = db.scalar(
            select(Geofence).where(
                Geofence.source_dataset == rec.source_dataset,
                Geofence.source_record_id == rec.source_record_id,
            )
        )
        if existing is None:
            gf = Geofence(
                name=rec.name[:150],
                description=rec.description,
                zone_category=rec.zone_category,
                severity=rec.severity,
                geofence_type=rec.geofence_type,
                center_geom=center_wkt,
                radius_m=rec.radius_m if rec.geofence_type == "circle" else None,
                polygon_geom=polygon_wkt,
                destination_label=rec.destination_label[:120] if rec.destination_label else None,
                is_demo=False,
                is_active=rec.is_active,
                source_name=rec.source_name,
                source_url=rec.source_url,
                source_dataset=rec.source_dataset,
                source_record_id=rec.source_record_id,
                hazard_type=rec.hazard_type,
                source_severity=rec.source_severity,
                source_urgency=rec.source_urgency,
                source_certainty=rec.source_certainty,
                source_status=rec.source_status,
                restriction_type=rec.restriction_type,
                applicability=rec.applicability,
                instructions=rec.instructions,
                source_references=rec.source_references,
                data_timestamp=rec.data_timestamp,
                effective_at=rec.effective_at,
                expires_at=rec.expires_at,
                last_synced_at=now,
                is_derived=rec.is_derived,
                is_historical=rec.is_historical,
            )
            db.add(gf)
            report.inserted_count += 1
        else:
            existing.name = rec.name[:150]
            existing.description = rec.description
            existing.zone_category = rec.zone_category
            existing.severity = rec.severity
            existing.geofence_type = rec.geofence_type
            existing.center_geom = center_wkt
            existing.radius_m = rec.radius_m if rec.geofence_type == "circle" else None
            existing.polygon_geom = polygon_wkt
            existing.destination_label = rec.destination_label[:120] if rec.destination_label else None
            existing.is_demo = False
            existing.is_active = rec.is_active
            existing.source_name = rec.source_name
            existing.source_url = rec.source_url
            existing.hazard_type = rec.hazard_type
            existing.source_severity = rec.source_severity
            existing.source_urgency = rec.source_urgency
            existing.source_certainty = rec.source_certainty
            existing.source_status = rec.source_status
            existing.restriction_type = rec.restriction_type
            existing.applicability = rec.applicability
            existing.instructions = rec.instructions
            existing.source_references = rec.source_references
            existing.data_timestamp = rec.data_timestamp
            existing.effective_at = rec.effective_at
            existing.expires_at = rec.expires_at
            existing.last_synced_at = now
            existing.is_derived = rec.is_derived
            existing.is_historical = rec.is_historical
            report.updated_count += 1

    if not dry_run:
        db.commit()

    return report

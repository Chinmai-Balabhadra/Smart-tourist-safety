from datetime import datetime, timezone
import logging
from threading import Lock
from typing import Any, Dict, List, Optional, Tuple
import xml.etree.ElementTree as ET

import httpx
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.models.geofence import Geofence
from app.models.hazard_sync_run import HazardSyncRun
from app.services.hazard_ingestion_service import (
    NormalizedHazardRecord,
    _close_ring,
    upsert_hazard_records,
    validate_wgs84_coord,
)


logger = logging.getLogger(__name__)
SACHET_DATASET_ID = "ndma_sachet_cap"
SACHET_SOURCE_NAME = "NDMA Sachet (National Disaster Alert Portal)"
SACHET_SOURCE_URL = "https://sachet.ndma.gov.in/"
CAP_NS = {"cap": "urn:oasis:names:tc:emergency:cap:1.2"}


def _safe_parse_xml(xml_text: str) -> ET.Element:
    """Parse XML safely while rejecting DOCTYPE/ENTITY declarations to prevent XXE."""
    lowered = xml_text[:2000].lower()
    if "<!doctype" in lowered or "<!entity" in lowered:
        raise ValueError("Unsafe XML DOCTYPE or ENTITY declaration rejected.")
    return ET.fromstring(xml_text)


def _parse_iso_dt(value: Optional[str]) -> Optional[datetime]:
    if not value or not value.strip():
        return None
    raw = value.strip()
    if raw.endswith("Z"):
        raw = raw[:-1] + "+00:00"
    try:
        dt = datetime.fromisoformat(raw)
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt.astimezone(timezone.utc)
    except ValueError:
        return None


def _map_cap_classification(
    *,
    severity: str,
    urgency: str,
) -> Tuple[str, str]:
    """Map CAP severity/urgency to application zone_category and severity.

    Weather/disaster alerts are NEVER classified as 'restricted' (legal restriction).
    """
    sev_l = (severity or "").strip().lower()
    urg_l = (urgency or "").strip().lower()
    if sev_l in ("extreme", "severe"):
        return "caution", "high"
    if sev_l == "moderate":
        if urg_l in ("immediate", "expected"):
            return "caution", "moderate"
        return "advisory", "moderate"
    return "advisory", "low"


def _parse_cap_polygon_text(poly_text: str) -> Optional[List[Tuple[float, float]]]:
    """Parse CAP space-separated 'lat,lon lat,lon ...' string into (lon, lat) ring."""
    if not poly_text or not poly_text.strip():
        return None
    pts: List[Tuple[float, float]] = []
    for token in poly_text.strip().split():
        parts = token.split(",")
        if len(parts) < 2:
            continue
        try:
            lat = float(parts[0])
            lon = float(parts[1])
        except ValueError:
            continue
        if not validate_wgs84_coord(lat, lon):
            continue
        pts.append((lon, lat))
    return _close_ring(pts)


def _parse_cap_circle_text(circle_text: str) -> Optional[Tuple[float, float, float]]:
    """Parse CAP 'lat,lon radius_km' into (lat, lon, radius_m)."""
    if not circle_text or not circle_text.strip():
        return None
    parts = circle_text.strip().split()
    if len(parts) != 2:
        return None
    coords = parts[0].split(",")
    if len(coords) != 2:
        return None
    try:
        lat = float(coords[0])
        lon = float(coords[1])
        radius_km = float(parts[1])
    except ValueError:
        return None
    if not validate_wgs84_coord(lat, lon) or radius_km <= 0:
        return None
    radius_m = min(50000.0, max(100.0, radius_km * 1000.0))
    return lat, lon, radius_m


def _child_text(parent: ET.Element, tag: str) -> str:
    el = parent.find(f"cap:{tag}", CAP_NS)
    if el is None:
        el = parent.find(tag)
    return (el.text or "").strip() if el is not None and el.text else ""


def _children(parent: ET.Element, tag: str) -> List[ET.Element]:
    els = parent.findall(f"cap:{tag}", CAP_NS)
    return els if els else parent.findall(tag)


def parse_rss_items(rss_xml: str, max_items: int = 20) -> List[Dict[str, str]]:
    root = _safe_parse_xml(rss_xml)
    items: List[Dict[str, str]] = []
    for item_el in root.findall(".//item")[:max_items]:
        link = (item_el.findtext("link") or "").strip()
        guid = (item_el.findtext("guid") or "").strip()
        title = (item_el.findtext("title") or "").strip()
        author = (item_el.findtext("author") or "").strip()
        if link:
            items.append({"link": link, "guid": guid, "title": title, "author": author})
    return items


def parse_cap_xml(
    cap_xml: str,
    *,
    source_link: str,
    polygon_fetcher: Optional[Any] = None,
    now_utc: Optional[datetime] = None,
) -> Dict[str, Any]:
    """Parse a CAP v1.2 XML message into normalized records, cancellations, or skip reasons."""
    now = now_utc or datetime.now(timezone.utc)
    root = _safe_parse_xml(cap_xml)

    identifier = _child_text(root, "identifier")
    sender = _child_text(root, "sender")
    sent_dt = _parse_iso_dt(_child_text(root, "sent"))
    alert_status = _child_text(root, "status")
    msg_type = _child_text(root, "msgType")
    scope = _child_text(root, "scope")
    references = _child_text(root, "references")

    if not identifier:
        return {"action": "reject", "reason": "Missing CAP identifier."}
    if alert_status.lower() != "actual":
        return {"action": "skip", "reason": f"Excluded non-actual CAP status '{alert_status}'."}
    if scope.lower() != "public":
        return {"action": "skip", "reason": f"Excluded non-public CAP scope '{scope}'."}

    if msg_type.lower() == "cancel":
        return {
            "action": "cancel",
            "identifier": identifier,
            "references": references,
        }

    info_blocks = _children(root, "info")
    if not info_blocks:
        return {"action": "reject", "reason": f"{identifier}: no <info> blocks."}

    # Prefer English info block to avoid multilingual duplicates
    selected_info = info_blocks[0]
    for blk in info_blocks:
        lang = _child_text(blk, "language").lower()
        if lang.startswith("en"):
            selected_info = blk
            break

    event = _child_text(selected_info, "event") or "Official Weather Advisory"
    urgency = _child_text(selected_info, "urgency") or "Unknown"
    severity = _child_text(selected_info, "severity") or "Unknown"
    certainty = _child_text(selected_info, "certainty") or "Unknown"
    effective_dt = _parse_iso_dt(_child_text(selected_info, "effective")) or sent_dt
    expires_dt = _parse_iso_dt(_child_text(selected_info, "expires"))
    headline = _child_text(selected_info, "headline")
    description = _child_text(selected_info, "description")
    instruction = _child_text(selected_info, "instruction")
    web_url = _child_text(selected_info, "web") or source_link or SACHET_SOURCE_URL

    if expires_dt is not None and expires_dt <= now:
        return {"action": "expired", "identifier": identifier, "reason": "Alert already expired."}

    # Check for external Polygon URL parameter used by NDMA Sachet
    external_poly_url = ""
    for param in _children(selected_info, "parameter"):
        if _child_text(param, "valueName").lower() == "polygon url":
            candidate_url = _child_text(param, "value")
            if candidate_url.startswith("https://sachet.ndma.gov.in/"):
                external_poly_url = candidate_url
            break

    zone_category, mapped_severity = _map_cap_classification(severity=severity, urgency=urgency)
    areas = _children(selected_info, "area")
    records: List[NormalizedHazardRecord] = []

    for area_idx, area_el in enumerate(areas):
        area_desc = _child_text(area_el, "areaDesc")
        poly_els = _children(area_el, "polygon")
        circle_els = _children(area_el, "circle")

        parsed_ring: Optional[List[Tuple[float, float]]] = None
        if poly_els and poly_els[0].text:
            parsed_ring = _parse_cap_polygon_text(poly_els[0].text)

        if parsed_ring is None and external_poly_url and polygon_fetcher is not None and area_idx == 0:
            fetched_poly_xml = polygon_fetcher(external_poly_url)
            if fetched_poly_xml:
                try:
                    poly_root = _safe_parse_xml(fetched_poly_xml)
                    poly_node = poly_root.find(".//polygon")
                    if poly_node is not None and poly_node.text:
                        parsed_ring = _parse_cap_polygon_text(poly_node.text)
                except (ET.ParseError, ValueError):
                    parsed_ring = None

        rec_id = identifier if len(areas) == 1 else f"{identifier}#area{area_idx + 1}"
        title = f"{event}: {area_desc}" if area_desc else (headline or event)
        desc_parts = [p for p in (headline, description) if p]
        if area_desc:
            desc_parts.append(f"Affected Area: {area_desc}")
        full_desc = " — ".join(desc_parts) if desc_parts else event

        if parsed_ring is not None:
            records.append(
                NormalizedHazardRecord(
                    source_dataset=SACHET_DATASET_ID,
                    source_record_id=rec_id,
                    name=title[:150],
                    description=full_desc,
                    zone_category=zone_category,
                    severity=mapped_severity,
                    geofence_type="polygon",
                    source_name=f"{SACHET_SOURCE_NAME} ({sender})" if sender else SACHET_SOURCE_NAME,
                    source_url=web_url,
                    hazard_type=event,
                    destination_label=area_desc[:120] if area_desc else None,
                    polygon_lon_lat=parsed_ring,
                    source_severity=severity,
                    source_urgency=urgency,
                    source_certainty=certainty,
                    source_status=alert_status,
                    instructions=instruction or None,
                    source_references=references or None,
                    data_timestamp=sent_dt,
                    effective_at=effective_dt,
                    expires_at=expires_dt,
                    is_derived=False,
                    is_historical=False,
                    is_active=True,
                )
            )
            continue

        if circle_els and circle_els[0].text:
            parsed_circle = _parse_cap_circle_text(circle_els[0].text)
            if parsed_circle is not None:
                c_lat, c_lon, c_rad = parsed_circle
                records.append(
                    NormalizedHazardRecord(
                        source_dataset=SACHET_DATASET_ID,
                        source_record_id=rec_id,
                        name=title[:150],
                        description=full_desc,
                        zone_category=zone_category,
                        severity=mapped_severity,
                        geofence_type="circle",
                        source_name=f"{SACHET_SOURCE_NAME} ({sender})" if sender else SACHET_SOURCE_NAME,
                        source_url=web_url,
                        hazard_type=event,
                        destination_label=area_desc[:120] if area_desc else None,
                        center_lat=c_lat,
                        center_lon=c_lon,
                        radius_m=c_rad,
                        source_severity=severity,
                        source_urgency=urgency,
                        source_certainty=certainty,
                        source_status=alert_status,
                        instructions=instruction or None,
                        source_references=references or None,
                        data_timestamp=sent_dt,
                        effective_at=effective_dt,
                        expires_at=expires_dt,
                        is_derived=False,
                        is_historical=False,
                        is_active=True,
                    )
                )
                continue

    if not records:
        return {"action": "skip", "reason": f"{identifier}: no spatial polygon/circle geometry."}

    return {"action": "upsert", "records": records, "references": references}


class SachetCapSyncService:
    """Bounded, lock-protected NDMA Sachet CAP v1.2 synchronizer."""

    def __init__(self) -> None:
        self._lock = Lock()
        self._last_sync_mono: float = 0.0
        self._auto_sync_active: bool = False
        self._next_scheduled_sync_at: Optional[datetime] = None

    def set_scheduler_state(
        self,
        *,
        active: bool,
        next_scheduled_sync_at: Optional[datetime] = None,
    ) -> None:
        self._auto_sync_active = active
        self._next_scheduled_sync_at = next_scheduled_sync_at

    def get_scheduler_state(self) -> Dict[str, Any]:
        return {
            "auto_sync_active": self._auto_sync_active,
            "next_scheduled_sync_at": self._next_scheduled_sync_at,
        }

    def run_scheduled_sync_once(self) -> HazardSyncRun:
        from app.db.session import SessionLocal

        db = SessionLocal()
        try:
            return self.sync_live_alerts(db, force=False)
        finally:
            db.close()

    def deactivate_expired_alerts(self, db: Session, now_utc: Optional[datetime] = None) -> int:
        now = now_utc or datetime.now(timezone.utc)
        rows = (
            db.query(Geofence)
            .filter(
                Geofence.is_demo.is_(False),
                Geofence.is_active.is_(True),
                Geofence.expires_at.is_not(None),
                Geofence.expires_at <= now,
            )
            .all()
        )
        for row in rows:
            row.is_active = False
            row.source_status = "Expired"
        if rows:
            db.commit()
        return len(rows)

    def sync_live_alerts(self, db: Session, *, force: bool = False) -> HazardSyncRun:
        settings = get_settings()
        if not self._lock.acquire(blocking=False):
            return HazardSyncRun(
                source_dataset=SACHET_DATASET_ID,
                status="skipped",
                detail="Synchronization already in progress.",
                synced_at=datetime.now(timezone.utc),
            )

        try:
            now_utc = datetime.now(timezone.utc)
            expired_count = self.deactivate_expired_alerts(db, now_utc=now_utc)

            if not settings.sachet_sync_enabled and not force:
                run = HazardSyncRun(
                    source_dataset=SACHET_DATASET_ID,
                    status="disabled",
                    expired_count=expired_count,
                    detail="NDMA Sachet sync is disabled by configuration.",
                )
                db.add(run)
                db.commit()
                db.refresh(run)
                return run

            timeout = httpx.Timeout(settings.sachet_request_timeout_seconds, connect=5.0)
            headers = {"User-Agent": settings.nominatim_user_agent, "Accept": "application/xml, text/xml"}
            all_records: List[NormalizedHazardRecord] = []
            rejected_count = 0
            fetched_count = 0

            with httpx.Client(timeout=timeout, headers=headers, follow_redirects=True) as client:
                rss_resp = client.get(settings.sachet_rss_url)
                rss_resp.raise_for_status()
                rss_items = parse_rss_items(rss_resp.text, max_items=settings.sachet_max_alerts_per_sync)

                def _fetch_poly(poly_url: str) -> Optional[str]:
                    try:
                        p_resp = client.get(poly_url)
                        if p_resp.status_code == 200:
                            return p_resp.text
                    except httpx.HTTPError:
                        return None
                    return None

                for item in rss_items:
                    link = item["link"]
                    if not link.startswith("https://sachet.ndma.gov.in/"):
                        continue
                    try:
                        cap_resp = client.get(link)
                        if cap_resp.status_code != 200:
                            continue
                        fetched_count += 1
                        parsed = parse_cap_xml(
                            cap_resp.text,
                            source_link=link,
                            polygon_fetcher=_fetch_poly,
                            now_utc=now_utc,
                        )
                    except (httpx.HTTPError, ET.ParseError, ValueError) as exc:
                        logger.warning("Failed parsing Sachet CAP item %s (%s)", link, type(exc).__name__)
                        rejected_count += 1
                        continue

                    action = parsed.get("action")
                    if action == "upsert":
                        all_records.extend(parsed["records"])
                    elif action == "cancel":
                        refs = parsed.get("references") or ""
                        for token in refs.split():
                            for part in token.split(","):
                                if part.startswith("IN-"):
                                    matching = (
                                        db.query(Geofence)
                                        .filter(
                                            Geofence.source_dataset == SACHET_DATASET_ID,
                                            Geofence.source_record_id.like(f"{part}%"),
                                        )
                                        .all()
                                    )
                                    for m in matching:
                                        m.is_active = False
                                        m.source_status = "Cancelled"
                        db.commit()
                    elif action == "reject":
                        rejected_count += 1

            ing_report = upsert_hazard_records(
                db,
                all_records,
                source_dataset=SACHET_DATASET_ID,
                dry_run=False,
                simplify_tolerance=0.002,
            )
            run = HazardSyncRun(
                source_dataset=SACHET_DATASET_ID,
                status="ok",
                fetched_count=fetched_count,
                inserted_count=ing_report.inserted_count,
                updated_count=ing_report.updated_count,
                expired_count=expired_count,
                rejected_count=rejected_count + ing_report.rejected_count,
                detail=f"Synced {len(all_records)} spatial CAP alerts from NDMA Sachet.",
            )
            db.add(run)
            db.commit()
            db.refresh(run)
            return run
        except (httpx.HTTPError, ET.ParseError, ValueError) as exc:
            logger.warning("NDMA Sachet sync failed (%s)", type(exc).__name__)
            run = HazardSyncRun(
                source_dataset=SACHET_DATASET_ID,
                status="unavailable",
                detail="NDMA Sachet CAP feed is temporarily unavailable; existing valid records retained.",
            )
            db.add(run)
            db.commit()
            db.refresh(run)
            return run
        finally:
            self._lock.release()


sachet_cap_service = SachetCapSyncService()

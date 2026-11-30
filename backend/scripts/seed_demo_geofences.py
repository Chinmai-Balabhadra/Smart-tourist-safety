"""Idempotent seed script creating synthetic demonstration geofences across 3 Indian destinations."""

from pathlib import Path
import sys
from typing import Dict, List

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.db.session import SessionLocal  # noqa: E402
from app.models.geofence import Geofence  # noqa: E402
from app.schemas.geofence import LatLonPoint  # noqa: E402
from app.services.geofence_service import (  # noqa: E402
    to_postgis_point_wkt,
    to_postgis_polygon_wkt,
    validate_polygon_wkt_in_postgis,
)


SEED_DEMO_GEOFENCES: List[Dict] = [
    # 1. Manali (Himachal Pradesh)
    {
        "name": "[DEMO] Manali Mall Road Advisory Circle",
        "description": (
            "Synthetic demonstration circular zone around Mall Road, Manali. "
            "Illustrative crowd/traffic advisory data only — not an official emergency feed."
        ),
        "zone_category": "caution",
        "severity": "moderate",
        "geofence_type": "circle",
        "center": (32.2432, 77.1892),
        "radius_m": 350.0,
        "destination_label": "Manali (Demo)",
    },
    {
        "name": "[DEMO] Beas Riverbank Caution Zone (Manali)",
        "description": (
            "Synthetic demonstration polygon zone along the Beas riverbank near Manali. "
            "Illustrative boundary test only — not a verified disaster perimeter."
        ),
        "zone_category": "restricted",
        "severity": "high",
        "geofence_type": "polygon",
        "vertices": [
            (32.2412, 77.1912),
            (32.2478, 77.1915),
            (32.2478, 77.1968),
            (32.2412, 77.1965),
        ],
        "destination_label": "Manali (Demo)",
    },
    # 2. New Delhi
    {
        "name": "[DEMO] Connaught Place Inner Circle Zone",
        "description": (
            "Synthetic demonstration circular zone centered on Connaught Place, New Delhi. "
            "For academic geofence testing only."
        ),
        "zone_category": "demonstration",
        "severity": "low",
        "geofence_type": "circle",
        "center": (28.6315, 77.2167),
        "radius_m": 400.0,
        "destination_label": "New Delhi (Demo)",
    },
    {
        "name": "[DEMO] India Gate Promenade Advisory Zone",
        "description": (
            "Synthetic demonstration polygon zone covering the central India Gate promenade area. "
            "Illustrative scenario data only."
        ),
        "zone_category": "advisory",
        "severity": "moderate",
        "geofence_type": "polygon",
        "vertices": [
            (28.6105, 77.2265),
            (28.6155, 77.2265),
            (28.6155, 77.2335),
            (28.6105, 77.2335),
        ],
        "destination_label": "New Delhi (Demo)",
    },
    # 3. Phagwara (Punjab)
    {
        "name": "[DEMO] Phagwara Town Transit Demo Circle",
        "description": (
            "Synthetic demonstration circular zone near Phagwara town center. "
            "For academic proof-of-concept evaluation only."
        ),
        "zone_category": "caution",
        "severity": "moderate",
        "geofence_type": "circle",
        "center": (31.2240, 75.7708),
        "radius_m": 450.0,
        "destination_label": "Phagwara (Demo)",
    },
    {
        "name": "[DEMO] University Gate Corridor Zone (Phagwara)",
        "description": (
            "Synthetic demonstration polygon zone near Law Gate / university corridor in Phagwara. "
            "Illustrative zone boundary only."
        ),
        "zone_category": "restricted",
        "severity": "high",
        "geofence_type": "polygon",
        "vertices": [
            (31.2515, 75.6995),
            (31.2575, 75.6995),
            (31.2575, 75.7085),
            (31.2515, 75.7085),
        ],
        "destination_label": "Phagwara (Demo)",
    },
]


def seed_demo_geofences(db) -> Dict[str, int]:
    """Insert synthetic demonstration geofences idempotently without duplicates."""
    inserted = 0
    skipped = 0

    for item in SEED_DEMO_GEOFENCES:
        existing = (
            db.query(Geofence)
            .filter(Geofence.name == item["name"], Geofence.is_demo.is_(True))
            .first()
        )
        if existing is not None:
            skipped += 1
            continue

        center_wkt = None
        polygon_wkt = None
        radius_m = None

        if item["geofence_type"] == "circle":
            lat, lon = item["center"]
            center_wkt = to_postgis_point_wkt(lat, lon)
            radius_m = item["radius_m"]
        else:
            pts = [LatLonPoint(latitude=lat, longitude=lon) for lat, lon in item["vertices"]]
            polygon_wkt = to_postgis_polygon_wkt(pts)
            validate_polygon_wkt_in_postgis(db, polygon_wkt)

        gf = Geofence(
            name=item["name"],
            description=item["description"],
            zone_category=item["zone_category"],
            severity=item["severity"],
            geofence_type=item["geofence_type"],
            center_geom=center_wkt,
            radius_m=radius_m,
            polygon_geom=polygon_wkt,
            destination_label=item["destination_label"],
            is_demo=True,
            is_active=True,
            created_by=None,
        )
        db.add(gf)
        inserted += 1

    db.commit()
    return {"inserted": inserted, "skipped": skipped, "total_seed_definitions": len(SEED_DEMO_GEOFENCES)}


def main() -> int:
    db = SessionLocal()
    try:
        summary = seed_demo_geofences(db)
        print(
            f"Demonstration geofences seed complete: "
            f"inserted={summary['inserted']}, skipped={summary['skipped']}, "
            f"total_definitions={summary['total_seed_definitions']}."
        )
        return 0
    finally:
        db.close()


if __name__ == "__main__":
    raise SystemExit(main())

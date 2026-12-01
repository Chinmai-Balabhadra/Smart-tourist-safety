"""Idempotent CLI script for Module 11 real-world hazard & permit dataset ingestion.

Usage examples:
  python -m scripts.ingest_hazard_datasets --sync-sachet
  python -m scripts.ingest_hazard_datasets --geojson data/mha_ilp_zones.geojson --dataset mha_ilp --source-name "Ministry of Home Affairs" --source-url "https://www.mha.gov.in/" --category permit_required --dry-run
  python -m scripts.ingest_hazard_datasets --csv data/morth_blackspots.csv --dataset morth_blackspots
"""

import argparse
import json
from pathlib import Path
import sys

# Ensure backend/ is importable when executed directly
BACKEND_DIR = Path(__file__).resolve().parent.parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.db.session import SessionLocal
from app.services.hazard_ingestion_service import (
    parse_csv_blackspots,
    parse_geojson_features,
    upsert_hazard_records,
)
from app.services.sachet_cap_service import sachet_cap_service


def main() -> None:
    parser = argparse.ArgumentParser(description="Ingest Module 11 real-world hazard datasets into PostGIS.")
    parser.add_argument("--sync-sachet", action="store_true", help="Sync live NDMA Sachet CAP v1.2 feed.")
    parser.add_argument("--geojson", type=str, help="Path to GeoJSON FeatureCollection file.")
    parser.add_argument("--csv", type=str, help="Path to CSV file with latitude/longitude columns.")
    parser.add_argument("--dataset", type=str, default="custom_hazard", help="Unique source_dataset key.")
    parser.add_argument("--source-name", type=str, default="Official Government Source")
    parser.add_argument("--source-url", type=str, default="https://www.india.gov.in/")
    parser.add_argument(
        "--category",
        type=str,
        default="advisory",
        choices=["advisory", "caution", "restricted", "permit_required", "other"],
    )
    parser.add_argument("--severity", type=str, default="moderate", choices=["low", "moderate", "high"])
    parser.add_argument("--hazard-type", type=str, default="geospatial_hazard")
    parser.add_argument("--derived", action="store_true", help="Mark geometry as derived analytical/admin boundary.")
    parser.add_argument("--historical", action="store_true", help="Mark record as historical susceptibility.")
    parser.add_argument("--dry-run", action="store_true", help="Validate only without writing to database.")
    args = parser.parse_args()

    db = SessionLocal()
    try:
        if args.sync_sachet:
            run = sachet_cap_service.sync_live_alerts(db, force=True)
            print(
                f"[Sachet Sync] status={run.status} fetched={run.fetched_count} "
                f"inserted={run.inserted_count} updated={run.updated_count} "
                f"expired={run.expired_count} rejected={run.rejected_count} detail={run.detail}"
            )

        if args.geojson:
            payload = json.loads(Path(args.geojson).read_text(encoding="utf-8"))
            records, rejected = parse_geojson_features(
                payload,
                source_dataset=args.dataset,
                source_name=args.source_name,
                source_url=args.source_url,
                default_category=args.category,
                default_severity=args.severity,
                hazard_type=args.hazard_type,
                is_derived=args.derived,
                is_historical=args.historical,
            )
            rep = upsert_hazard_records(
                db, records, source_dataset=args.dataset, dry_run=args.dry_run
            )
            print(
                f"[GeoJSON Ingest] dataset={rep.source_dataset} dry_run={rep.dry_run} "
                f"fetched={rep.fetched_count} inserted={rep.inserted_count} "
                f"updated={rep.updated_count} rejected={rep.rejected_count + len(rejected)}"
            )

        if args.csv:
            csv_text = Path(args.csv).read_text(encoding="utf-8")
            records, rejected = parse_csv_blackspots(
                csv_text,
                source_dataset=args.dataset,
                source_name=args.source_name,
                source_url=args.source_url,
            )
            rep = upsert_hazard_records(
                db, records, source_dataset=args.dataset, dry_run=args.dry_run
            )
            print(
                f"[CSV Ingest] dataset={rep.source_dataset} dry_run={rep.dry_run} "
                f"fetched={rep.fetched_count} inserted={rep.inserted_count} "
                f"updated={rep.updated_count} rejected={rep.rejected_count + len(rejected)}"
            )
    finally:
        db.close()


if __name__ == "__main__":
    main()

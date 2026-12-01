from datetime import datetime, timedelta, timezone
from types import SimpleNamespace

from app.services.hazard_ingestion_service import (
    parse_csv_blackspots,
    parse_geojson_features,
)
from app.services.risk_assessment_service import evaluate_geofence_rules
from app.services.sachet_cap_service import parse_cap_xml, parse_rss_items


def test_parse_cap_xml_prefers_english_and_converts_lat_lon():
    future_iso = (datetime.now(timezone.utc) + timedelta(hours=3)).isoformat()
    cap_xml = f"""
    <cap:alert xmlns:cap="urn:oasis:names:tc:emergency:cap:1.2">
      <cap:identifier>IN-TEST-001</cap:identifier>
      <cap:sender>IMD-Shimla</cap:sender>
      <cap:sent>2026-12-01T18:00:00+05:30</cap:sent>
      <cap:status>Actual</cap:status>
      <cap:msgType>Alert</cap:msgType>
      <cap:scope>Public</cap:scope>
      <cap:info>
        <cap:language>hi-IN</cap:language>
        <cap:event>भारी वर्षा</cap:event>
        <cap:urgency>Expected</cap:urgency>
        <cap:severity>Severe</cap:severity>
        <cap:certainty>Likely</cap:certainty>
        <cap:expires>{future_iso}</cap:expires>
        <cap:area>
          <cap:areaDesc>Shimla</cap:areaDesc>
          <cap:polygon>31.10,77.15 31.12,77.15 31.12,77.18 31.10,77.15</cap:polygon>
        </cap:area>
      </cap:info>
      <cap:info>
        <cap:language>en-IN</cap:language>
        <cap:event>Heavy Rainfall</cap:event>
        <cap:urgency>Expected</cap:urgency>
        <cap:severity>Severe</cap:severity>
        <cap:certainty>Likely</cap:certainty>
        <cap:expires>{future_iso}</cap:expires>
        <cap:headline>Heavy rain expected in Shimla district</cap:headline>
        <cap:instruction>Avoid steep slopes.</cap:instruction>
        <cap:area>
          <cap:areaDesc>Shimla</cap:areaDesc>
          <cap:polygon>31.10,77.15 31.12,77.15 31.12,77.18 31.10,77.15</cap:polygon>
        </cap:area>
      </cap:info>
    </cap:alert>
    """
    res = parse_cap_xml(cap_xml, source_link="https://sachet.ndma.gov.in/")
    assert res["action"] == "upsert"
    assert len(res["records"]) == 1
    rec = res["records"][0]
    assert rec.hazard_type == "Heavy Rainfall"
    # Severe weather must be 'caution', NEVER 'restricted'
    assert rec.zone_category == "caution"
    assert rec.severity == "high"
    # CAP lat,lon converted to (lon, lat)
    assert rec.polygon_lon_lat[0] == (77.15, 31.10)


def test_parse_cap_xml_excludes_test_expired_and_handles_cancel():
    past_iso = (datetime.now(timezone.utc) - timedelta(hours=1)).isoformat()
    test_xml = """
    <cap:alert xmlns:cap="urn:oasis:names:tc:emergency:cap:1.2">
      <cap:identifier>TEST-1</cap:identifier>
      <cap:status>Test</cap:status>
      <cap:msgType>Alert</cap:msgType>
      <cap:scope>Public</cap:scope>
    </cap:alert>
    """
    assert parse_cap_xml(test_xml, source_link="https://sachet.ndma.gov.in/")["action"] == "skip"

    expired_xml = f"""
    <cap:alert xmlns:cap="urn:oasis:names:tc:emergency:cap:1.2">
      <cap:identifier>EXP-1</cap:identifier>
      <cap:status>Actual</cap:status>
      <cap:msgType>Alert</cap:msgType>
      <cap:scope>Public</cap:scope>
      <cap:info>
        <cap:language>en-IN</cap:language>
        <cap:event>Heatwave</cap:event>
        <cap:expires>{past_iso}</cap:expires>
      </cap:info>
    </cap:alert>
    """
    assert parse_cap_xml(expired_xml, source_link="https://sachet.ndma.gov.in/")["action"] == "expired"

    cancel_xml = """
    <cap:alert xmlns:cap="urn:oasis:names:tc:emergency:cap:1.2">
      <cap:identifier>CAN-1</cap:identifier>
      <cap:status>Actual</cap:status>
      <cap:msgType>Cancel</cap:msgType>
      <cap:scope>Public</cap:scope>
      <cap:references>IMD,IN-123,2026-12-01T10:00:00+05:30</cap:references>
    </cap:alert>
    """
    c_res = parse_cap_xml(cancel_xml, source_link="https://sachet.ndma.gov.in/")
    assert c_res["action"] == "cancel"
    assert "IN-123" in c_res["references"]


def test_parse_cap_circle_km_to_metres():
    future_iso = (datetime.now(timezone.utc) + timedelta(hours=2)).isoformat()
    circle_xml = f"""
    <cap:alert xmlns:cap="urn:oasis:names:tc:emergency:cap:1.2">
      <cap:identifier>CIR-1</cap:identifier>
      <cap:status>Actual</cap:status>
      <cap:msgType>Alert</cap:msgType>
      <cap:scope>Public</cap:scope>
      <cap:info>
        <cap:language>en-IN</cap:language>
        <cap:event>Lightning</cap:event>
        <cap:urgency>Immediate</cap:urgency>
        <cap:severity>Moderate</cap:severity>
        <cap:expires>{future_iso}</cap:expires>
        <cap:area>
          <cap:areaDesc>Kochi Coast</cap:areaDesc>
          <cap:circle>9.9312,76.2673 12.5</cap:circle>
        </cap:area>
      </cap:info>
    </cap:alert>
    """
    res = parse_cap_xml(circle_xml, source_link="https://sachet.ndma.gov.in/")
    assert res["action"] == "upsert"
    rec = res["records"][0]
    assert rec.geofence_type == "circle"
    assert rec.radius_m == 12500.0


def test_parse_geojson_multipolygon_and_csv_derived_buffer():
    gj = {
        "type": "FeatureCollection",
        "features": [
            {
                "id": "ilp-1",
                "properties": {"name": "Arunachal Pradesh (ILP)", "zone_category": "permit_required"},
                "geometry": {
                    "type": "MultiPolygon",
                    "coordinates": [
                        [[[93.0, 27.0], [93.5, 27.0], [93.5, 27.5], [93.0, 27.0]]],
                        [[[94.0, 28.0], [94.5, 28.0], [94.5, 28.5], [94.0, 28.0]]],
                    ],
                },
            },
            {
                "id": "bad-1",
                "properties": {"name": "Invalid"},
                "geometry": {"type": "Point", "coordinates": [200.0, 99.0]},
            },
        ],
    }
    recs, rej = parse_geojson_features(
        gj,
        source_dataset="mha_ilp",
        source_name="MHA",
        source_url="https://www.mha.gov.in/",
        is_derived=True,
    )
    assert len(recs) == 2
    assert recs[0].source_record_id == "ilp-1#part1"
    assert recs[1].source_record_id == "ilp-1#part2"
    assert len(rej) == 1

    csv_text = "id,name,state,latitude,longitude\n1,NH44 Curve,Telangana,17.45,78.40\n2,Bad,TS,999,10\n"
    csv_recs, csv_rej = parse_csv_blackspots(csv_text)
    assert len(csv_recs) == 1
    assert csv_recs[0].is_derived is True
    assert csv_recs[0].is_historical is True
    assert "Derived" in csv_recs[0].description
    assert len(csv_rej) == 1


def test_risk_engine_differentiates_permit_and_historical_zones():
    permit_gf = SimpleNamespace(
        name="Nagaland (ILP)",
        zone_category="permit_required",
        severity="low",
        is_demo=False,
        is_historical=False,
        restriction_type="ILP",
        applicability="Indian citizens require ILP",
        source_name="MHA",
        hazard_type="permit_required",
    )
    hist_gf = SimpleNamespace(
        name="Manali Landslide Susceptibility",
        zone_category="caution",
        severity="high",
        is_demo=False,
        is_historical=True,
        restriction_type=None,
        applicability=None,
        source_name="GSI",
        hazard_type="landslide_susceptibility",
    )
    level, rules, _ = evaluate_geofence_rules([permit_gf, hist_gf])
    assert level == "Moderate"
    codes = {r.code for r in rules}
    assert "GF_PERMIT_REQUIRED" in codes
    assert "GF_HISTORICAL_HAZARD" in codes

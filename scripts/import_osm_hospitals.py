#!/usr/bin/env python3
"""Create a small, import-ready OSM hospital CSV from a Geofabrik PBF.

Requires Python 3.10+ and PyOsmium (`python -m pip install osmium` in a venv).
This program is local-only: it never connects to Supabase or uploads data.
"""

from __future__ import annotations

import argparse
import csv
import json
import math
import shutil
import sys
import tempfile
import uuid
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path
from typing import Iterable, Sequence


CSV_COLUMNS = [
    "snapshot_id",
    "expected_record_count",
    "source_snapshot_at",
    "osm_type",
    "osm_id",
    "name",
    "name_ar",
    "name_en",
    "address",
    "phone",
    "latitude",
    "longitude",
    "tags",
]

TAG_ALLOWLIST = {
    "amenity",
    "healthcare",
    "operator",
    "website",
    "contact:website",
    "addr:full",
    "addr:housenumber",
    "addr:street",
    "addr:place",
    "addr:suburb",
    "addr:city",
    "addr:state",
    "addr:postcode",
    "addr:country",
    "source",
}

MIN_FREE_BYTES = 2 * 1024**3


def clean(value: object, limit: int) -> str | None:
    if value is None:
        return None
    text = " ".join(str(value).split())
    return text[:limit] if text else None


def valid_coordinate(latitude: object, longitude: object) -> bool:
    return (
        isinstance(latitude, (int, float))
        and isinstance(longitude, (int, float))
        and math.isfinite(latitude)
        and math.isfinite(longitude)
        and -90 <= latitude <= 90
        and -180 <= longitude <= 180
    )


def ring_coordinates(ring: Iterable[object]) -> list[tuple[float, float]]:
    points: list[tuple[float, float]] = []
    for node in ring:
        location = getattr(node, "location", None)
        if location is None or not location.valid():
            continue
        lon = float(location.lon)
        lat = float(location.lat)
        if valid_coordinate(lat, lon):
            points.append((lon, lat))
    return points


def line_intersections(ring: Sequence[tuple[float, float]], y: float) -> list[float]:
    intersections: list[float] = []
    if len(ring) < 3:
        return intersections
    for (x1, y1), (x2, y2) in zip(ring, ring[1:] + ring[:1]):
        # Half-open crossing avoids counting a vertex twice.
        if (y1 <= y < y2) or (y2 <= y < y1):
            intersections.append(x1 + (y - y1) * (x2 - x1) / (y2 - y1))
    return sorted(intersections)


def interior_point(rings: Sequence[Sequence[tuple[float, float]]]) -> tuple[float, float, float] | None:
    """Find a point inside a polygon with an even/odd scanline across holes."""
    usable = [ring for ring in rings if len(ring) >= 4]
    if not usable:
        return None
    all_latitudes = sorted({lat for ring in usable for _, lat in ring})
    if len(all_latitudes) < 2:
        return None
    candidates = [(all_latitudes[i] + all_latitudes[i + 1]) / 2 for i in range(len(all_latitudes) - 1)]
    candidates.sort(key=lambda y: abs(y - (all_latitudes[0] + all_latitudes[-1]) / 2))
    best: tuple[float, float, float] | None = None
    for y in candidates:
        xs = sorted(x for ring in usable for x in line_intersections(ring, y))
        for left, right in zip(xs[::2], xs[1::2]):
            width = right - left
            if width > 0 and (best is None or width > best[0]):
                best = (width, (left + right) / 2, y)
    if best is None:
        return None
    return best


def area_rings(area: object) -> list[list[list[tuple[float, float]]]]:
    """Return polygon parts, retaining holes as rings after each outer ring."""
    parts: list[list[list[tuple[float, float]]]] = []
    for outer in area.outer_rings():
        outer_points = ring_coordinates(outer)
        if len(outer_points) < 4:
            continue
        polygon = [outer_points]
        for inner in area.inner_rings(outer):
            inner_points = ring_coordinates(inner)
            if len(inner_points) >= 4:
                polygon.append(inner_points)
        parts.append(polygon)
    return parts


def area_representative(area: object) -> tuple[float, float] | None:
    candidates = [interior_point(polygon) for polygon in area_rings(area)]
    valid = [point for point in candidates if point is not None]
    if not valid:
        return None
    # The widest interior slice is a useful, deterministic point-on-surface
    # approximation for a hospital campus, including multipolygons and holes.
    _, longitude, latitude = max(valid, key=lambda point: point[0])
    return longitude, latitude


def display_address(tags: dict[str, str]) -> str | None:
    full = clean(tags.get("addr:full"), 300)
    if full:
        return full
    keys = (
        "addr:housenumber",
        "addr:street",
        "addr:place",
        "addr:suburb",
        "addr:city",
        "addr:state",
        "addr:postcode",
        "addr:country",
    )
    values = list(dict.fromkeys(text for key in keys if (text := clean(tags.get(key), 100))))
    return ", ".join(values) if values else None


def make_record(osm_type: str, osm_id: int, tags: dict[str, str], latitude: float, longitude: float) -> dict[str, object]:
    limited_tags = {key: value for key, value in tags.items() if key in TAG_ALLOWLIST and clean(value, 500)}
    return {
        "osm_type": osm_type,
        "osm_id": osm_id,
        "name": clean(tags.get("name"), 300),
        "name_ar": clean(tags.get("name:ar"), 300),
        "name_en": clean(tags.get("name:en"), 300),
        "address": display_address(tags),
        "phone": clean(tags.get("contact:phone") or tags.get("phone"), 80),
        "latitude": latitude,
        "longitude": longitude,
        "tags": limited_tags,
    }


def parse_snapshot(value: str) -> str:
    try:
        parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError as error:
        raise argparse.ArgumentTypeError("Use an ISO timestamp such as 2026-10-18T00:00:00Z") from error
    if parsed.tzinfo is None:
        raise argparse.ArgumentTypeError("The snapshot timestamp must include a timezone, preferably Z")
    return parsed.astimezone(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")


def run(input_path: Path, csv_path: Path, requested_snapshot_at: str | None) -> tuple[int, str, Path, Path]:
    try:
        import osmium  # type: ignore[import-not-found]
        import osmium.replication
    except ImportError as error:
        raise RuntimeError("PyOsmium is required. Install it in a dedicated Python virtual environment; no packages are installed by this script.") from error

    if not input_path.is_file():
        raise RuntimeError(f"Input PBF does not exist: {input_path}")
    replication_header = osmium.replication.get_replication_header(str(input_path))
    header_timestamp = replication_header.timestamp
    header_snapshot_at = None
    if header_timestamp is not None:
        if header_timestamp.tzinfo is None:
            header_timestamp = header_timestamp.replace(tzinfo=timezone.utc)
        header_snapshot_at = header_timestamp.astimezone(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")
    if header_snapshot_at and requested_snapshot_at and header_snapshot_at != requested_snapshot_at:
        raise RuntimeError("The supplied snapshot timestamp does not match the PBF replication timestamp.")
    snapshot_at = header_snapshot_at or requested_snapshot_at
    if not snapshot_at:
        raise RuntimeError("The PBF has no replication timestamp. Supply the exact Geofabrik snapshot time with --snapshot-at.")
    output_dir = csv_path.parent.resolve()
    output_dir.mkdir(parents=True, exist_ok=True)
    apply_sql_path = csv_path.with_name(csv_path.stem + "_apply_snapshot.sql")
    report_path = csv_path.with_name(csv_path.stem + "_report.json")
    for output in (csv_path, apply_sql_path, report_path):
        if output.exists():
            raise RuntimeError(f"Refusing to overwrite existing output: {output}")
    free_bytes = shutil.disk_usage(output_dir).free
    if free_bytes < MIN_FREE_BYTES:
        raise RuntimeError("At least 2 GiB of free disk space is required for the temporary node-location index and outputs.")

    snapshot_id = str(uuid.uuid4())
    records: dict[tuple[str, int], dict[str, object]] = {}
    skipped_invalid = 0
    skipped_open_ways = 0
    skipped_non_area_relations = 0
    hospital_filter = osmium.filter.TagFilter(("amenity", "hospital"), ("healthcare", "hospital"))

    with tempfile.TemporaryDirectory(prefix="bloodlink-osm-", dir=output_dir) as temp_dir:
        location_index = Path(temp_dir) / "node-locations.cache"
        processor = osmium.FileProcessor(str(input_path)).with_locations(f"sparse_file_array,{location_index}")
        processor = processor.with_areas(hospital_filter)

        for obj in processor:
            tags = dict(obj.tags)
            if tags.get("amenity") != "hospital" and tags.get("healthcare") != "hospital":
                continue

            if obj.is_area():
                osm_type = "way" if obj.from_way() else "relation"
                osm_id = int(obj.orig_id())
                point = area_representative(obj)
                if point is None:
                    skipped_invalid += 1
                    continue
                longitude, latitude = point
            elif obj.is_node():
                osm_type = "node"
                osm_id = int(obj.id)
                if not obj.location.valid():
                    skipped_invalid += 1
                    continue
                longitude, latitude = float(obj.location.lon), float(obj.location.lat)
            elif obj.is_way():
                # Closed hospital ways are handled as Area objects above.
                # An open line has no safely inferable facility point, so skip it.
                if obj.is_closed():
                    continue
                skipped_open_ways += 1
                continue
            else:
                # Non-area relation types (for example `type=site`) do not
                # define a geometry that can be safely reduced to a point.
                if obj.is_relation():
                    skipped_non_area_relations += 1
                continue

            if not valid_coordinate(latitude, longitude):
                skipped_invalid += 1
                continue
            key = (osm_type, osm_id)
            record = make_record(osm_type, osm_id, tags, latitude, longitude)
            previous = records.get(key)
            # Area geometry supersedes any earlier geometry from the same OSM ID.
            if previous is None or obj.is_area():
                records[key] = record
        if "obj" in locals():
            del obj
        del processor

        if not records:
            raise RuntimeError("No valid amenity=hospital or healthcare=hospital objects were extracted; output files were not replaced.")

        ordered = sorted(records.values(), key=lambda row: (str(row["osm_type"]), int(row["osm_id"])))
        stage_csv = csv_path.with_suffix(csv_path.suffix + ".tmp")
        with stage_csv.open("w", encoding="utf-8", newline="") as handle:
            writer = csv.DictWriter(handle, fieldnames=CSV_COLUMNS, extrasaction="ignore")
            writer.writeheader()
            for record in ordered:
                writer.writerow({
                    "snapshot_id": snapshot_id,
                    "expected_record_count": len(ordered),
                    "source_snapshot_at": snapshot_at,
                    **record,
                    "tags": json.dumps(record["tags"], ensure_ascii=False, separators=(",", ":")),
                })
        stage_csv.replace(csv_path)

    apply_sql_path.write_text(
        "-- Run only after importing the matching CSV into public.osm_hospital_import_staging.\n"
        "-- This applies only the dedicated OpenStreetMap hospital dataset.\n"
        f"select private.apply_osm_hospital_snapshot('{snapshot_id}'::uuid);\n",
        encoding="utf-8",
    )

    counts = Counter(str(row["osm_type"]) for row in records.values())
    report_path.write_text(json.dumps({
        "source": "OpenStreetMap via Geofabrik Egypt extract",
        "attribution": "© OpenStreetMap contributors",
        "license": "ODbL-1.0",
        "license_url": "https://www.openstreetmap.org/copyright",
        "source_snapshot_at": snapshot_at,
        "snapshot_id": snapshot_id,
        "record_count": len(records),
        "counts_by_osm_type": dict(counts),
        "unnamed_record_count": sum(1 for row in records.values() if not (row["name"] or row["name_ar"] or row["name_en"])),
        "records_missing_address": sum(1 for row in records.values() if not row["address"]),
        "records_missing_phone": sum(1 for row in records.values() if not row["phone"]),
        "skipped_invalid_geometry_or_coordinates": skipped_invalid,
        "skipped_open_ways_without_safe_point": skipped_open_ways,
        "skipped_non_area_relations_without_safe_point": skipped_non_area_relations,
        "sample_coordinates": [
            {"osm_type": row["osm_type"], "osm_id": row["osm_id"], "latitude": row["latitude"], "longitude": row["longitude"]}
            for row in ordered[:5]
        ],
        "csv_bytes": csv_path.stat().st_size,
    }, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return len(records), snapshot_id, apply_sql_path, report_path


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--input", required=True, type=Path, help="Geofabrik Egypt .osm.pbf file")
    parser.add_argument("--csv", required=True, type=Path, help="Output CSV for public.osm_hospital_import_staging")
    parser.add_argument("--snapshot-at", type=parse_snapshot, help="Exact Geofabrik snapshot timestamp in ISO-8601 UTC, required only if the PBF has no timestamp")
    args = parser.parse_args()
    try:
        count, snapshot_id, apply_sql, report = run(args.input, args.csv, args.snapshot_at)
    except (OSError, RuntimeError, ValueError) as error:
        print(f"Import preparation failed: {error}", file=sys.stderr)
        return 1
    print(f"Prepared {count} unique hospital records. No database connection was made.")
    print(f"Snapshot ID: {snapshot_id}")
    print(f"CSV: {args.csv.resolve()}")
    print(f"Report: {report.resolve()}")
    print(f"Apply SQL (manual later): {apply_sql.resolve()}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

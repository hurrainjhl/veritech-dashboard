"""Deterministic geospatial analysis for forensic location evidence.

This module deliberately does not authenticate GPS metadata. It validates coordinate
structure, records metadata consistency indicators, and calculates distances/tracks
only from explicitly supplied coordinates and timestamps.
"""
from __future__ import annotations

from datetime import datetime, timezone
from math import asin, cos, radians, sin, sqrt
from typing import Any, Dict, Iterable, List, Optional


EARTH_RADIUS_METRES = 6_371_008.8


def _number(value: Any) -> Optional[float]:
    try:
        if value is None or isinstance(value, bool):
            return None
        result = float(value)
        return result if result == result and abs(result) != float("inf") else None
    except (TypeError, ValueError, OverflowError):
        return None


def parse_timestamp(value: Any) -> Optional[datetime]:
    """Parse ISO-8601 or common EXIF timestamps; naive values remain timezone-naive."""
    if not isinstance(value, str) or not value.strip():
        return None
    raw = value.strip()
    try:
        parsed = datetime.fromisoformat(raw.replace("Z", "+00:00"))
    except ValueError:
        parsed = None
        for fmt in ("%Y:%m:%d %H:%M:%S", "%Y-%m-%d %H:%M:%S"):
            try:
                parsed = datetime.strptime(raw, fmt)
                break
            except ValueError:
                continue
    return parsed


def validate_gps_record(gps: Dict[str, Any], timestamps: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
    """Validate coordinate ranges and report metadata consistency indicators."""
    lat = _number(gps.get("latitude"))
    lon = _number(gps.get("longitude"))
    valid = lat is not None and lon is not None and -90 <= lat <= 90 and -180 <= lon <= 180
    issues: List[str] = []
    if lat is None or lon is None:
        issues.append("missing_or_non_numeric_coordinates")
    elif not valid:
        issues.append("coordinates_out_of_range")

    gps_time = gps.get("datestamp")
    time_component = gps.get("timestamp")
    exif_time = (timestamps or {}).get("datetime_original") or (timestamps or {}).get("datetime")
    parsed_exif = parse_timestamp(exif_time)
    parsed_gps = None
    if isinstance(gps_time, str) and gps_time.strip():
        try:
            time_text = str(time_component or "00:00:00")
            if isinstance(time_component, (list, tuple)) and len(time_component) == 3:
                time_text = ":".join(str(int(float(part))) for part in time_component)
            parsed_gps = parse_timestamp(f"{gps_time} {time_text}")
        except (TypeError, ValueError):
            parsed_gps = None
    if parsed_exif and parsed_gps:
        # EXIF local time may have no timezone while GPS time is UTC. Compare only
        # when both carry compatible timezone information; otherwise report ambiguity.
        if parsed_exif.tzinfo == parsed_gps.tzinfo:
            delta = abs((parsed_exif - parsed_gps).total_seconds())
            if delta > 24 * 60 * 60:
                issues.append("gps_and_exif_timestamps_differ_by_over_24_hours")
        else:
            issues.append("timestamp_timezone_comparison_ambiguous")

    return {
        "coordinates_valid": bool(valid),
        "latitude": lat if valid else None,
        "longitude": lon if valid else None,
        "metadata_integrity_assessment": "not_authenticated",
        "consistency_indicators": issues,
        "limitations": [
            "EXIF metadata can be edited or spoofed.",
            "Valid coordinate ranges do not establish GPS authenticity.",
            "Timestamp comparisons may be inconclusive when timezone data is absent.",
        ],
    }


def haversine_distance_metres(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """Calculate great-circle distance between two WGS84 latitude/longitude pairs."""
    values = (lat1, lon1, lat2, lon2)
    if not all(_number(v) is not None for v in values):
        raise ValueError("Coordinates must be finite numbers.")
    if not (-90 <= lat1 <= 90 and -90 <= lat2 <= 90 and -180 <= lon1 <= 180 and -180 <= lon2 <= 180):
        raise ValueError("Coordinates are outside valid latitude/longitude ranges.")
    d_lat = radians(lat2 - lat1)
    d_lon = radians(lon2 - lon1)
    a = sin(d_lat / 2) ** 2 + cos(radians(lat1)) * cos(radians(lat2)) * sin(d_lon / 2) ** 2
    return 2 * EARTH_RADIUS_METRES * asin(sqrt(min(1.0, a)))


def analyze_location_track(records: Iterable[Dict[str, Any]]) -> Dict[str, Any]:
    """Compare explicit GPS records; outputs candidate proximity and movement indicators."""
    normalized = []
    for record in records:
        gps = record.get("gps") if isinstance(record.get("gps"), dict) else record
        validation = validate_gps_record(gps, record.get("timestamps"))
        timestamp = (
            record.get("timestamp")
            or gps.get("timestamp_iso")
            or (record.get("timestamps") or {}).get("datetime_original")
            or gps.get("datestamp")
        )
        parsed = parse_timestamp(timestamp)
        if validation["coordinates_valid"]:
            normalized.append({
                "source_evidence": record.get("source_evidence") or record.get("source_file"),
                "latitude": validation["latitude"],
                "longitude": validation["longitude"],
                "timestamp": parsed,
                "timestamp_raw": timestamp,
                "validation": validation,
            })
    def _sort_key(item):
        stamp = item["timestamp"]
        if stamp is None:
            return (1, 0.0)
        # Convert aware and naive values to a comparable numeric key. Naive
        # timestamps are treated as local/unknown, not silently labelled UTC.
        return (0, stamp.timestamp() if stamp.tzinfo else stamp.replace(tzinfo=timezone.utc).timestamp())
    normalized.sort(key=_sort_key)
    segments = []
    for previous, current in zip(normalized, normalized[1:]):
        distance = haversine_distance_metres(
            previous["latitude"], previous["longitude"],
            current["latitude"], current["longitude"],
        )
        elapsed = None
        speed_kmh = None
        if previous["timestamp"] and current["timestamp"]:
            try:
                elapsed = (current["timestamp"] - previous["timestamp"]).total_seconds()
                if elapsed > 0:
                    speed_kmh = (distance / 1000) / (elapsed / 3600)
            except TypeError:
                elapsed = None
        segments.append({
            "from_evidence": previous["source_evidence"],
            "to_evidence": current["source_evidence"],
            "distance_metres": round(distance, 2),
            "elapsed_seconds": elapsed,
            "average_speed_kmh": round(speed_kmh, 2) if speed_kmh is not None else None,
            "speed_review_indicator": bool(speed_kmh is not None and speed_kmh > 300),
            "interpretation": "candidate_movement_segment_not_proof_of_travel",
        })
    return {
        "valid_location_records": len(normalized),
        "movement_segments": segments,
        "track_assessment": "insufficient_records" if len(normalized) < 2 else "calculated_from_supplied_records",
        "limitations": [
            "A track requires multiple independently sourced GPS records with usable timestamps.",
            "Calculated movement does not prove a person carried the device.",
            "High calculated speed is a review indicator, not proof of manipulation.",
            "No IP geolocation or GPS authenticity determination is performed.",
        ],
    }

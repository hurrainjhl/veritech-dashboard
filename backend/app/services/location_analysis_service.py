"""Deterministic geospatial analysis for evidence-backed location observations.

This module deliberately does not claim to authenticate GPS metadata. It validates
coordinate ranges, checks internal metadata consistency, and identifies candidate
spatial/temporal relationships for investigator review.
"""
from __future__ import annotations

import hashlib
import math
import re
from datetime import datetime, timezone
from typing import Any, Dict, Iterable, List, Optional, Tuple


def _number(value: Any) -> Optional[float]:
    if isinstance(value, bool) or value is None:
        return None
    try:
        result = float(value)
    except (TypeError, ValueError, OverflowError):
        return None
    return result if math.isfinite(result) else None


def _rational_number(value: Any) -> Optional[float]:
    try:
        if hasattr(value, "numerator") and hasattr(value, "denominator"):
            denominator = float(value.denominator)
            return float(value.numerator) / denominator if denominator else None
        if isinstance(value, (tuple, list)) and len(value) == 2:
            denominator = float(value[1])
            return float(value[0]) / denominator if denominator else None
        return _number(value)
    except (TypeError, ValueError, ZeroDivisionError, OverflowError):
        return None


def _parse_timestamp(value: Any) -> Optional[datetime]:
    if isinstance(value, datetime):
        return value
    if not isinstance(value, str) or not value.strip():
        return None
    text = value.strip()
    candidates = [text, text.replace("Z", "+00:00")]
    for candidate in candidates:
        try:
            return datetime.fromisoformat(candidate)
        except ValueError:
            pass
    for fmt in ("%Y:%m:%d %H:%M:%S", "%Y-%m-%d %H:%M:%S", "%Y:%m:%d"):
        try:
            return datetime.strptime(text, fmt)
        except ValueError:
            continue
    return None


def _raw_exif_coordinate(values: Any, hemisphere: Any) -> Optional[float]:
    if not isinstance(values, (list, tuple)) or len(values) < 3 or hemisphere not in ("N", "S", "E", "W"):
        return None
    parts = [_rational_number(item) for item in values[:3]]
    if any(item is None for item in parts):
        return None
    degrees, minutes, seconds = parts
    if minutes < 0 or minutes >= 60 or seconds < 0 or seconds >= 60 or degrees < 0:
        return None
    result = degrees + minutes / 60 + seconds / 3600
    return -result if hemisphere in ("S", "W") else result


def _gps_timestamp(observation: Dict[str, Any]) -> Optional[datetime]:
    # EXIF GPS time is UTC and takes precedence over camera-local DateTimeOriginal.
    date_value = observation.get("datestamp") or observation.get("gps_datestamp")
    time_value = observation.get("gps_timestamp")
    if time_value is None:
        candidate = observation.get("timestamp")
        if isinstance(candidate, (tuple, list)):
            time_value = candidate
    if isinstance(date_value, str) and isinstance(time_value, (tuple, list)) and len(time_value) >= 3:
        parts = [_rational_number(item) for item in time_value[:3]]
        if all(item is not None for item in parts):
            try:
                date_part = datetime.strptime(date_value.strip(), "%Y:%m:%d")
                hour, minute, second = parts
                whole_seconds = int(second)
                microseconds = int(round((second - whole_seconds) * 1_000_000))
                return date_part.replace(
                    hour=int(hour), minute=int(minute),
                    second=whole_seconds, microsecond=microseconds,
                    tzinfo=timezone.utc,
                )
            except (ValueError, TypeError, OverflowError):
                pass

    parsed = _parse_timestamp(observation.get("timestamp"))
    if parsed is not None:
        return parsed
    return None


def _time_delta_seconds(left: Optional[datetime], right: Optional[datetime]) -> Optional[float]:
    if left is None or right is None:
        return None
    # Do not compare a timezone-aware timestamp with a timezone-naive timestamp.
    if (left.tzinfo is None) != (right.tzinfo is None):
        return None
    if left.tzinfo is not None:
        left = left.astimezone(timezone.utc)
        right = right.astimezone(timezone.utc)
    return abs((left - right).total_seconds())


def haversine_distance_meters(
    latitude_a: float, longitude_a: float,
    latitude_b: float, longitude_b: float,
) -> float:
    """Return great-circle distance using a mean Earth radius."""
    radius_m = 6_371_008.8
    phi_a, phi_b = math.radians(latitude_a), math.radians(latitude_b)
    delta_phi = math.radians(latitude_b - latitude_a)
    delta_lambda = math.radians(longitude_b - longitude_a)
    value = (
        math.sin(delta_phi / 2) ** 2
        + math.cos(phi_a) * math.cos(phi_b) * math.sin(delta_lambda / 2) ** 2
    )
    return 2 * radius_m * math.asin(min(1.0, math.sqrt(value)))


class LocationAnalysisService:
    """Validate GPS observations and produce conservative correlation candidates."""

    def analyze_observations(
        self,
        observations: Iterable[Dict[str, Any]],
        proximity_radius_meters: float = 100.0,
        proximity_time_window_seconds: int = 900,
        maximum_review_speed_kmh: float = 300.0,
    ) -> Dict[str, Any]:
        observation_rows = list(observations or [])
        valid: List[Dict[str, Any]] = []
        invalid: List[Dict[str, Any]] = []
        consistency_flags: List[Dict[str, Any]] = []

        for index, raw in enumerate(observation_rows):
            if not isinstance(raw, dict):
                invalid.append({"index": index, "reason": "observation_not_an_object"})
                continue
            latitude = _number(raw.get("latitude"))
            longitude = _number(raw.get("longitude"))
            if latitude is None or longitude is None:
                invalid.append({
                    "index": index,
                    "source_file": raw.get("source_file"),
                    "reason": "missing_or_non_numeric_coordinates",
                })
                continue
            if not -90 <= latitude <= 90 or not -180 <= longitude <= 180:
                invalid.append({
                    "index": index,
                    "source_file": raw.get("source_file"),
                    "latitude": latitude,
                    "longitude": longitude,
                    "reason": "coordinates_out_of_range",
                })
                continue

            timestamp = _gps_timestamp(raw)
            accuracy = _number(raw.get("accuracy_meters"))
            if accuracy is not None and accuracy < 0:
                accuracy = None
            source_file = str(raw.get("source_file") or "unknown")
            evidence_id = str(raw.get("evidence_id") or "")
            observation_id = str(
                raw.get("observation_id")
                or hashlib.sha256(
                    f"{evidence_id}|{source_file}|{index}|{latitude:.8f}|{longitude:.8f}".encode()
                ).hexdigest()[:32]
            )
            normalized = {
                "observation_id": observation_id,
                "latitude": latitude,
                "longitude": longitude,
                "timestamp": timestamp.isoformat() if timestamp else None,
                "timestamp_timezone": (
                    "aware" if timestamp and timestamp.tzinfo is not None
                    else "unspecified" if timestamp else None
                ),
                "device_id": str(raw.get("device_id")) if raw.get("device_id") else None,
                "accuracy_meters": accuracy,
                "source_file": source_file,
                "evidence_id": evidence_id or None,
                "evidence_quote": raw.get("evidence_quote"),
                "location_string": raw.get("location_string"),
            }

            raw_gps = raw.get("raw_gps")
            if isinstance(raw_gps, dict):
                raw_lat = _raw_exif_coordinate(raw_gps.get("GPSLatitude"), raw_gps.get("GPSLatitudeRef"))
                raw_lon = _raw_exif_coordinate(raw_gps.get("GPSLongitude"), raw_gps.get("GPSLongitudeRef"))
                if raw_lat is not None and raw_lon is not None:
                    raw_difference = haversine_distance_meters(latitude, longitude, raw_lat, raw_lon)
                    if raw_difference > 5:
                        consistency_flags.append({
                            "type": "raw_exif_coordinate_mismatch",
                            "observation_id": observation_id,
                            "source_file": source_file,
                            "difference_meters": round(raw_difference, 2),
                            "interpretation": "Normalized GPS coordinates disagree with the raw EXIF GPS coordinate values; inspect the original metadata and parser conversion.",
                        })

            location_string = raw.get("location_string")
            if isinstance(location_string, str):
                values = re.findall(r"[-+]?(?:\d+\.?\d*|\.\d+)", location_string)
                if len(values) >= 2:
                    string_lat, string_lon = _number(values[0]), _number(values[1])
                    if string_lat is not None and string_lon is not None:
                        if -90 <= string_lat <= 90 and -180 <= string_lon <= 180:
                            mismatch = haversine_distance_meters(
                                latitude, longitude, string_lat, string_lon
                            )
                            if mismatch > 25:
                                consistency_flags.append({
                                    "type": "coordinate_string_mismatch",
                                    "observation_id": observation_id,
                                    "source_file": source_file,
                                    "difference_meters": round(mismatch, 2),
                                    "interpretation": "Coordinate fields disagree with the formatted location string; review the original metadata.",
                                })
            valid.append(normalized)

        proximity_candidates: List[Dict[str, Any]] = []
        for left_index, left in enumerate(valid):
            if not left.get("device_id") or not left.get("timestamp"):
                continue
            left_time = _parse_timestamp(left["timestamp"])
            for right in valid[left_index + 1:]:
                if (
                    not right.get("device_id")
                    or right.get("device_id") == left.get("device_id")
                    or not right.get("timestamp")
                ):
                    continue
                right_time = _parse_timestamp(right["timestamp"])
                time_gap = _time_delta_seconds(left_time, right_time)
                if time_gap is None or time_gap > proximity_time_window_seconds:
                    continue
                distance = haversine_distance_meters(
                    left["latitude"], left["longitude"],
                    right["latitude"], right["longitude"],
                )
                uncertainty = (left.get("accuracy_meters") or 0) + (right.get("accuracy_meters") or 0)
                if distance <= proximity_radius_meters + uncertainty:
                    proximity_candidates.append({
                        "type": "potential_device_proximity",
                        "observation_ids": [left["observation_id"], right["observation_id"]],
                        "device_ids": [left["device_id"], right["device_id"]],
                        "distance_meters": round(distance, 2),
                        "time_difference_seconds": round(time_gap, 2),
                        "source_files": [left["source_file"], right["source_file"]],
                        "interpretation": "Two device observations fall within the configured spatial and temporal window; this does not establish that their owners were together.",
                    })

        by_device: Dict[str, List[Dict[str, Any]]] = {}
        for item in valid:
            if item.get("device_id") and item.get("timestamp"):
                by_device.setdefault(item["device_id"], []).append(item)

        movement_segments: List[Dict[str, Any]] = []
        speed_review_flags: List[Dict[str, Any]] = []
        for device_id, points in by_device.items():
            points.sort(
                key=lambda item: (
                    _parse_timestamp(item["timestamp"]).astimezone(timezone.utc).timestamp()
                    if _parse_timestamp(item["timestamp"]) is not None
                    and _parse_timestamp(item["timestamp"]).tzinfo is not None
                    else _parse_timestamp(item["timestamp"]).timestamp()
                    if _parse_timestamp(item["timestamp"]) is not None
                    else float("inf")
                )
            )
            for start, end in zip(points, points[1:]):
                start_time = _parse_timestamp(start["timestamp"])
                end_time = _parse_timestamp(end["timestamp"])
                if start_time is None or end_time is None:
                    continue
                if (start_time.tzinfo is None) != (end_time.tzinfo is None):
                    continue
                if start_time.tzinfo is not None:
                    start_time = start_time.astimezone(timezone.utc)
                    end_time = end_time.astimezone(timezone.utc)
                elapsed = (end_time - start_time).total_seconds()
                if elapsed <= 0:
                    continue
                distance = haversine_distance_meters(
                    start["latitude"], start["longitude"],
                    end["latitude"], end["longitude"],
                )
                speed = (distance / 1000) / (elapsed / 3600)
                segment = {
                    "device_id": device_id,
                    "from_observation_id": start["observation_id"],
                    "to_observation_id": end["observation_id"],
                    "distance_meters": round(distance, 2),
                    "elapsed_seconds": round(elapsed, 2),
                    "average_speed_kmh": round(speed, 2),
                    "source_files": [start["source_file"], end["source_file"]],
                }
                movement_segments.append(segment)
                if speed > maximum_review_speed_kmh:
                    speed_review_flags.append({
                        **segment,
                        "type": "movement_speed_requires_review",
                        "configured_review_threshold_kmh": maximum_review_speed_kmh,
                        "interpretation": "The implied speed exceeds the configured review threshold; check timestamps, device attribution, coordinate accuracy and time zones.",
                    })

        return {
            "analysis_method": "deterministic_geospatial_rules",
            "observations_received": len(observation_rows),
            "valid_observations": len(valid),
            "invalid_observations": invalid,
            "observations": valid,
            "metadata_consistency_flags": consistency_flags,
            "proximity_candidates": proximity_candidates,
            "movement_segments": movement_segments,
            "speed_review_flags": speed_review_flags,
            "rules_applied": {
                "proximity_radius_meters": proximity_radius_meters,
                "proximity_time_window_seconds": proximity_time_window_seconds,
                "maximum_review_speed_kmh": maximum_review_speed_kmh,
            },
            "authenticity_assessment": "not_verifiable_from_metadata_alone",
            "limitations": [
                "GPS metadata can be edited or spoofed; coordinate range and consistency checks do not authenticate it.",
                "Proximity candidates require explicit device identifiers and comparable timestamps; they do not prove people were together.",
                "Movement analysis requires multiple timestamped observations tied to the same explicit device identifier.",
                "Timezone-naive timestamps are compared only with other timezone-naive timestamps; no timezone is inferred.",
                "No IP geolocation is performed because no trusted local IP-geolocation dataset is configured.",
            ],
        }


location_analysis_service = LocationAnalysisService()

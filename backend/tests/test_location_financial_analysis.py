import unittest

from app.services.location_analysis import (
    analyze_location_track,
    haversine_distance_metres,
    validate_gps_record,
)
from app.services.financial_analysis import analyze_transactions


class LocationAnalysisTests(unittest.TestCase):
    def test_valid_and_invalid_coordinates(self):
        valid = validate_gps_record({"latitude": 33.6844, "longitude": 73.0479})
        invalid = validate_gps_record({"latitude": 123, "longitude": 500})
        self.assertTrue(valid["coordinates_valid"])
        self.assertFalse(invalid["coordinates_valid"])
        self.assertEqual(valid["metadata_integrity_assessment"], "not_authenticated")

    def test_haversine_distance(self):
        distance = haversine_distance_metres(0, 0, 0, 1)
        self.assertAlmostEqual(distance, 111195, delta=500)

    def test_track_requires_multiple_records_and_calculates_segment(self):
        result = analyze_location_track([
            {"gps": {"latitude": 0, "longitude": 0}, "timestamp": "2026-01-01T00:00:00Z", "source_file": "a.jpg"},
            {"gps": {"latitude": 0, "longitude": 1}, "timestamp": "2026-01-01T01:00:00Z", "source_file": "b.jpg"},
        ])
        self.assertEqual(result["valid_location_records"], 2)
        self.assertEqual(len(result["movement_segments"]), 1)
        self.assertGreater(result["movement_segments"][0]["distance_metres"], 100000)
        self.assertEqual(
            result["movement_segments"][0]["interpretation"],
            "candidate_movement_segment_not_proof_of_travel",
        )


class FinancialAnalysisTests(unittest.TestCase):
    def test_repeated_amount_and_frequency_patterns(self):
        rows = [
            {"date": "2026-01-01T09:00:00", "amount": "100", "currency": "USD", "account_identifier": "A"},
            {"date": "2026-01-01T10:00:00", "amount": "100", "currency": "USD", "account_identifier": "A"},
            {"date": "2026-01-01T11:00:00", "amount": "100", "currency": "USD", "account_identifier": "A"},
        ]
        result = analyze_transactions(rows)
        types = {item["type"] for item in result["pattern_findings"]}
        self.assertIn("repeated_amount_pattern", types)
        self.assertIn("high_transaction_frequency", types)
        self.assertEqual(result["transactions_analyzed"], 3)

    def test_invalid_amount_is_not_used_in_statistics(self):
        result = analyze_transactions([{"amount": "not-money"}])
        self.assertEqual(result["transactions_normalized"][0]["amount_numeric"], None)
        self.assertIsNone(result["amount_statistics"])


if __name__ == "__main__":
    unittest.main()

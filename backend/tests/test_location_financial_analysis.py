import unittest

from app.services.location_analysis_service import location_analysis_service, haversine_distance_meters
from app.services.financial_analysis_service import financial_analysis_service


class LocationAnalysisServiceTests(unittest.TestCase):
    def test_coordinate_validation_and_out_of_range(self):
        result = location_analysis_service.analyze_observations([
            {"latitude": 33.6844, "longitude": 73.0479, "source_file": "valid.jpg"},
            {"latitude": 120, "longitude": 300, "source_file": "invalid.jpg"},
        ])
        self.assertEqual(result["valid_observations"], 1)
        self.assertEqual(len(result["invalid_observations"]), 1)
        self.assertEqual(result["authenticity_assessment"], "not_verifiable_from_metadata_alone")

    def test_haversine_distance(self):
        self.assertAlmostEqual(
            haversine_distance_meters(0, 0, 0, 1),
            111195,
            delta=500,
        )

    def test_proximity_requires_distinct_devices_and_time(self):
        result = location_analysis_service.analyze_observations([
            {"latitude": 33.6844, "longitude": 73.0479, "timestamp": "2026-01-01T00:00:00Z", "device_id": "device-a", "source_file": "a.jpg"},
            {"latitude": 33.6845, "longitude": 73.0480, "timestamp": "2026-01-01T00:05:00Z", "device_id": "device-b", "source_file": "b.jpg"},
        ])
        self.assertEqual(len(result["proximity_candidates"]), 1)
        self.assertIn("does not establish", result["proximity_candidates"][0]["interpretation"])

    def test_movement_segment_same_device(self):
        result = location_analysis_service.analyze_observations([
            {"latitude": 0, "longitude": 0, "timestamp": "2026-01-01T00:00:00Z", "device_id": "device-a", "source_file": "a.jpg"},
            {"latitude": 0, "longitude": 1, "timestamp": "2026-01-01T01:00:00Z", "device_id": "device-a", "source_file": "b.jpg"},
        ])
        self.assertEqual(len(result["movement_segments"]), 1)
        self.assertGreater(result["movement_segments"][0]["average_speed_kmh"], 100)


class FinancialAnalysisServiceTests(unittest.TestCase):
    def test_repeated_amount_and_high_frequency(self):
        rows = [
            {"timestamp": f"2026-01-01T{hour}:00:00", "amount": "100", "currency": "USD", "sender_account": "A", "receiver_account": "B", "source_file": f"{hour}.csv"}
            for hour in ("01", "02", "03", "04", "05")
        ]
        result = financial_analysis_service.analyze_transactions(rows)
        patterns = {item["pattern"] for item in result["alerts"]}
        self.assertIn("high_transaction_frequency", patterns)
        self.assertIn("repeated_similar_amount_activity", patterns)
        self.assertIsNone(result["fraud_probability"])

    def test_cycle_detection(self):
        rows = [
            {"timestamp": "2026-01-01T00:00:00Z", "amount": "10", "sender_account": "A", "receiver_account": "B"},
            {"timestamp": "2026-01-01T01:00:00Z", "amount": "10", "sender_account": "B", "receiver_account": "C"},
            {"timestamp": "2026-01-01T02:00:00Z", "amount": "10", "sender_account": "C", "receiver_account": "A"},
        ]
        result = financial_analysis_service.analyze_transactions(rows)
        self.assertIn("circular_transfer_path", {item["pattern"] for item in result["alerts"]})

    def test_invalid_amount_is_reported_not_guessed(self):
        result = financial_analysis_service.analyze_transactions([{"amount": "not a valid amount"}])
        self.assertEqual(result["transactions_normalized"], 1)
        self.assertIsNone(result["transactions"][0]["amount"])
        self.assertEqual(result["normalization_warnings"][0]["reason"], "amount_not_parseable")


if __name__ == "__main__":
    unittest.main()

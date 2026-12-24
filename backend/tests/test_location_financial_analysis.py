import unittest

from app.services.location_analysis_service import location_analysis_service, haversine_distance_meters
from app.services.financial_analysis_service import financial_analysis_service
from app.services.parsers.transaction_extractor import extract_transaction_rows, extract_json_transactions


class LocationAnalysisServiceTests(unittest.TestCase):
    def test_coordinate_validation_and_out_of_range(self):
        result = location_analysis_service.analyze_observations([
            {"latitude": 33.6844, "longitude": 73.0479, "source_file": "valid.jpg"},
            {"latitude": 120, "longitude": 300, "source_file": "invalid.jpg"},
        ])
        self.assertEqual(result["valid_observations"], 1)
        self.assertEqual(len(result["invalid_observations"]), 1)
        self.assertEqual(result["authenticity_assessment"], "not_verifiable_from_metadata_alone")

    def test_generator_input_is_counted_and_gps_utc_is_parsed(self):
        observations = (
            row for row in [{
                "latitude": 33.6844,
                "longitude": 73.0479,
                "datestamp": "2026:01:01",
                "gps_timestamp": [(12, 1), (30, 1), (0, 1)],
                "source_file": "gps.jpg",
            }]
        )
        result = location_analysis_service.analyze_observations(observations)
        self.assertEqual(result["observations_received"], 1)
        self.assertEqual(result["valid_observations"], 1)
        self.assertTrue(result["observations"][0]["timestamp"].endswith("+00:00"))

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

    def test_generator_input_is_counted(self):
        transactions = (
            row for row in [
                {"timestamp": "2026-01-01T00:00:00Z", "amount": "12.50", "sender_account": "A"}
            ]
        )
        result = financial_analysis_service.analyze_transactions(transactions)
        self.assertEqual(result["transactions_received"], 1)
        self.assertEqual(result["transactions_normalized"], 1)

    def test_csv_and_json_structured_transaction_extraction(self):
        csv_rows = [
            {"Transaction Date": "2026-01-01", "Amount": "₨ 1,500", "Currency": "PKR", "From Account": "A", "To Account": "B", "Description": "Transfer"},
        ]
        csv_transactions = extract_transaction_rows(csv_rows)
        self.assertEqual(len(csv_transactions), 1)
        self.assertEqual(csv_transactions[0]["sender_account"], "A")
        json_transactions = extract_json_transactions({
            "transactions": [
                {"date": "2026-01-01", "amount": "100 USD", "sender_account": "X", "receiver_account": "Y"},
                {"date": "2026-01-02", "amount": "200 USD", "sender_account": "X", "receiver_account": "Z"},
            ]
        })
        self.assertEqual(len(json_transactions), 2)
        self.assertIn('"amount": "100 USD"', json_transactions[0]["evidence_quote"])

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

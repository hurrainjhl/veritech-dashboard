import unittest
from fractions import Fraction
import tempfile
from pathlib import Path
from unittest.mock import Mock

from app.services.location_analysis_service import location_analysis_service, haversine_distance_meters
from app.services.financial_analysis_service import financial_analysis_service
from app.services.parsers.transaction_extractor import extract_transaction_rows, extract_json_transactions
from app.services.parsers.office_parser import OfficeParser
from app.services.parsers.image_parser import ImageParser
from app.services.parsers.text_parser import TextParser
from app.services.agents.location_agent import LocationAgent
from app.services.agents.financial_agent import FinancialAgent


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

    def test_image_parser_extracts_exif_gps_and_raw_timestamp_fields(self):
        parser = ImageParser()
        gps = parser._extract_gps({
            "GPSInfo": {
                1: "N",
                2: (Fraction(33, 1), Fraction(41, 1), Fraction(0, 1)),
                3: "E",
                4: (Fraction(73, 1), Fraction(2, 1), Fraction(0, 1)),
                7: (Fraction(12, 1), Fraction(30, 1), Fraction(0, 1)),
                29: "2026:01:01",
            }
        })
        self.assertIsNotNone(gps)
        self.assertAlmostEqual(gps["latitude"], 33 + 41 / 60, places=5)
        self.assertAlmostEqual(gps["longitude"], 73 + 2 / 60, places=5)
        self.assertEqual(gps["datestamp"], "2026:01:01")
        self.assertEqual(
            gps["timestamp"],
            (Fraction(12, 1), Fraction(30, 1), Fraction(0, 1)),
        )
        self.assertIn("GPSLatitude", gps["raw"])

    def test_image_parser_resolves_modern_pillow_gps_ifd_pointer(self):
        class FakeExif(dict):
            def get_ifd(self, tag_id):
                if tag_id == 34853:
                    return {
                        1: "N",
                        2: (Fraction(33), Fraction(41), Fraction(0)),
                        3: "E",
                        4: (Fraction(73), Fraction(2), Fraction(0)),
                        7: (Fraction(12), Fraction(30), Fraction(0)),
                        29: "2026:01:01",
                    }
                if tag_id == 34665:
                    return {42033: "CAMERA-SERIAL-123"}
                return {}

        class FakeImage:
            def _getexif(self):
                # Exercise Pillow implementations exposing only getexif().
                return None

            def getexif(self):
                return FakeExif()

        parser = ImageParser()
        exif = parser._extract_exif(FakeImage())
        gps = parser._extract_gps(exif)
        self.assertIsInstance(exif["GPSInfo"], dict)
        self.assertEqual(exif["BodySerialNumber"], "CAMERA-SERIAL-123")
        self.assertIsNotNone(gps)
        self.assertAlmostEqual(gps["latitude"], 33 + 41 / 60, places=5)

    def test_location_agent_consumes_image_parser_gps_schema(self):
        agent = LocationAgent()
        agent._generate_json = Mock(return_value={"locations": []})
        response = agent.analyze({
            "success": True,
            "gps": {
                "latitude": 33.6844,
                "longitude": 73.0479,
                "timestamp": ((12, 1), (30, 1), (0, 1)),
                "datestamp": "2026:01:01",
                "raw": {
                    "GPSLatitude": ((33, 1), (41, 1), (0, 1)),
                    "GPSLatitudeRef": "N",
                    "GPSLongitude": ((73, 1), (2, 1), (0, 1)),
                    "GPSLongitudeRef": "E",
                },
                "location_string": "33.684400, 73.047900",
            },
            "exif": {},
            "timestamps": {},
            "metadata": {"file_name": "gps.jpg"},
        }, "image")
        self.assertTrue(response["success"])
        self.assertTrue(response["findings"]["has_gps"])
        self.assertEqual(response["findings"]["geospatial_analysis"]["valid_observations"], 1)
        agent._generate_json.assert_called_once()

    def test_raw_exif_coordinates_are_compared_to_normalized_coordinates(self):
        result = location_analysis_service.analyze_observations([{
            "latitude": 33.6844,
            "longitude": 73.0479,
            "raw_gps": {
                "GPSLatitude": [(33, 1), (41, 1), (0, 1)],
                "GPSLatitudeRef": "N",
                "GPSLongitude": [(73, 1), (2, 1), (0, 1)],
                "GPSLongitudeRef": "E",
            },
            "source_file": "mismatch.jpg",
        }])
        self.assertEqual(result["valid_observations"], 1)
        self.assertIn(
            "raw_exif_coordinate_mismatch",
            {flag["type"] for flag in result["metadata_consistency_flags"]},
        )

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

    def test_text_parser_reads_csv_and_json_transaction_records(self):
        with tempfile.TemporaryDirectory() as directory:
            csv_path = Path(directory) / "transactions.csv"
            csv_path.write_text(
                "Date,Amount,Currency,From Account,To Account\n"
                "2026-01-01,1500,PKR,A-001,B-001\n",
                encoding="utf-8",
            )
            json_path = Path(directory) / "transactions.json"
            json_path.write_text(
                '{"transactions":[{"date":"2026-01-02","amount":"2500","currency":"PKR","sender_account":"A-002","receiver_account":"B-002"}]}',
                encoding="utf-8",
            )
            csv_result = TextParser().parse(str(csv_path))
            json_result = TextParser().parse(str(json_path))
        self.assertTrue(csv_result["success"])
        self.assertTrue(json_result["success"])
        self.assertEqual(len(csv_result["transactions"]), 1)
        self.assertEqual(csv_result["transactions"][0]["source_row"], 2)
        self.assertEqual(len(json_result["transactions"]), 1)
        self.assertEqual(json_result["transactions"][0]["sender_account"], "A-002")

    def test_cycle_detection(self):
        rows = [
            {"timestamp": "2026-01-01T00:00:00Z", "amount": "10", "sender_account": "A", "receiver_account": "B"},
            {"timestamp": "2026-01-01T01:00:00Z", "amount": "10", "sender_account": "B", "receiver_account": "C"},
            {"timestamp": "2026-01-01T02:00:00Z", "amount": "10", "sender_account": "C", "receiver_account": "A"},
        ]
        result = financial_analysis_service.analyze_transactions(rows)
        self.assertIn("circular_transfer_path", {item["pattern"] for item in result["alerts"]})

    def test_locale_amounts_and_debit_credit_direction(self):
        result = financial_analysis_service.analyze_transactions([
            {"amount": "1.234,56", "currency": "EUR", "sender_account": "A"},
            {"amount": "1,234.56", "currency": "USD", "sender_account": "A"},
            {"amount": "1500", "currency": "PKR", "amount_direction": "debit", "sender_account": "A"},
            {"amount": "1500", "currency": "PKR", "amount_direction": "credit", "sender_account": "A"},
        ])
        self.assertEqual(result["transactions"][0]["amount"], "1234.56")
        self.assertEqual(result["transactions"][1]["amount"], "1234.56")
        self.assertEqual(result["transactions"][2]["amount"], "-1500")
        self.assertEqual(result["transactions"][3]["amount"], "1500")

    def test_debit_credit_table_columns(self):
        rows = [
            {"Date": "2026-01-01", "Debit": "1,500.00", "Credit": "", "Account": "A"},
            {"Date": "2026-01-02", "Debit": "", "Credit": "2,000.00", "Account": "A"},
        ]
        transactions = extract_transaction_rows(rows)
        self.assertEqual(len(transactions), 2)
        self.assertEqual([row["amount_direction"] for row in transactions], ["debit", "credit"])

    def test_excel_parser_extracts_structured_transactions(self):
        try:
            import openpyxl
        except ImportError:
            self.skipTest("openpyxl is not installed")
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "transactions.xlsx"
            workbook = openpyxl.Workbook()
            sheet = workbook.active
            sheet.append(["Date", "Debit", "Credit", "Currency", "Account", "Description"])
            sheet.append([None])
            sheet.append(["2026-01-01", "1500.00", None, "PKR", "A-001", "ATM withdrawal"])
            sheet.append(["2026-01-02", None, "2500.00", "PKR", "A-001", "Cash deposit"])
            workbook.save(path)
            parsed = OfficeParser().parse(str(path))
        self.assertTrue(parsed["success"])
        self.assertEqual(len(parsed["transactions"]), 2)
        self.assertEqual(
            [row["amount_direction"] for row in parsed["transactions"]],
            ["debit", "credit"],
        )
        self.assertEqual(parsed["transactions"][0]["source_sheet"], "Sheet")
        self.assertEqual(
            [row["source_row"] for row in parsed["transactions"]],
            [3, 4],
        )

    def test_financial_agent_prefers_structured_rows_without_duplicate_llm_call(self):
        agent = FinancialAgent()
        agent._generate_json = Mock(side_effect=AssertionError("LLM should not run when structured rows exist"))
        parsed = {
            "success": True,
            "transactions": [{
                "amount": "125.00",
                "currency": "PKR",
                "sender_account": "A",
                "evidence_quote": '{"amount": "125.00"}',
                "source_row": 2,
            }]
        }
        response = agent.analyze(parsed, "text")
        self.assertTrue(response["success"])
        self.assertEqual(response["findings"]["transactions_found"], 1)
        self.assertEqual(response["findings"]["extraction_source"], "structured_parser")
        agent._generate_json.assert_not_called()

    def test_invalid_amount_is_reported_not_guessed(self):
        result = financial_analysis_service.analyze_transactions([{"amount": "not a valid amount"}])
        self.assertEqual(result["transactions_normalized"], 1)
        self.assertIsNone(result["transactions"][0]["amount"])
        self.assertEqual(result["normalization_warnings"][0]["reason"], "amount_not_parseable")


if __name__ == "__main__":
    unittest.main()

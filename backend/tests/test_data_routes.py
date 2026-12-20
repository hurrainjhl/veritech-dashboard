import unittest
from unittest.mock import patch

from app.api.routes.data import (
    get_case_gps_data,
    get_case_network_data,
    get_case_timeline,
)


class _CaseResult:
    @staticmethod
    def scalar_one_or_none():
        return object()


class _Database:
    @staticmethod
    async def execute(_query):
        return _CaseResult()


class _User:
    id = "user-1"


class VisualizationDataRouteTests(unittest.IsolatedAsyncioTestCase):
    async def test_timeline_only_returns_persisted_evidence_events(self):
        records = [
            {
                "evidence_id": "evidence-1",
                "original_file": "notes.txt",
                "agent_analysis": {
                    "timeline": {
                        "findings": {
                            "timeline_events": [
                                {
                                    "timestamp": "2025-03-01T10:00:00Z",
                                    "event_type": "Message",
                                    "content": "A message was sent.",
                                    "evidence_quote": "Sent at 10:00",
                                },
                                {"timestamp": "not a date", "content": "Invalid event"},
                            ]
                        }
                    }
                },
            }
        ]
        with patch("app.api.routes.data._read_case_parsed_data", return_value=records):
            response = await get_case_timeline("case-1", _Database(), _User())

        self.assertEqual(response.status, "available")
        self.assertEqual(response.total_events, 1)
        self.assertEqual(response.events[0].source, "notes.txt")

    async def test_timeline_does_not_invent_events_when_case_has_no_data(self):
        with patch("app.api.routes.data._read_case_parsed_data", return_value=[]):
            response = await get_case_timeline("case-1", _Database(), _User())

        self.assertEqual(response.status, "no_evidence")
        self.assertEqual(response.events, [])

    async def test_gps_only_returns_coordinates_from_parser_output(self):
        records = [
            {
                "evidence_id": "evidence-2",
                "parsed_files": [
                    {
                        "source_file": "photo.jpg",
                        "parsed_data": {
                            "gps": {"latitude": 47.6, "longitude": -122.3},
                            "timestamps": {"datetime_original": "2024-01-02T03:04:05"},
                        },
                    },
                    {
                        "source_file": "invalid.jpg",
                        "parsed_data": {"gps": {"latitude": 120, "longitude": 0}},
                    },
                ],
            }
        ]
        with patch("app.api.routes.data._read_case_parsed_data", return_value=records):
            response = await get_case_gps_data("case-1", _Database(), _User())

        self.assertEqual(response.status, "available")
        self.assertEqual(response.total_points, 1)
        self.assertEqual(response.points[0].label, "photo.jpg")

    async def test_network_route_states_unsupported_analysis_explicitly(self):
        response = await get_case_network_data("case-1", _Database(), _User())

        self.assertEqual(response.status, "not_implemented")
        self.assertEqual(response.nodes, [])
        self.assertEqual(response.connections, [])
        self.assertIn("not implemented", response.message)


if __name__ == "__main__":
    unittest.main()

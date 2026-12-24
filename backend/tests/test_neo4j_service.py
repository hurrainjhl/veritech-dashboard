import unittest
from unittest.mock import MagicMock, patch

from app.services.neo4j_service import Neo4jService, Neo4jWriteError


class Neo4jServiceTests(unittest.TestCase):
    def test_graph_failure_returns_explicit_empty_unavailable_result(self):
        service = Neo4jService()
        with patch.object(service, "get_driver", side_effect=RuntimeError("offline")):
            response = service.get_react_flow_graph("case-1")

        self.assertEqual(response.status, "unavailable")
        self.assertEqual(response.nodes, [])
        self.assertEqual(response.edges, [])

    def test_entity_failure_does_not_return_sample_entities(self):
        service = Neo4jService()
        with patch.object(service, "get_driver", side_effect=RuntimeError("offline")):
            response = service.get_entities("case-1")

        self.assertEqual(response.status, "unavailable")
        self.assertEqual(response.entities, [])

    def _mock_write_driver(self, record):
        driver = MagicMock()
        session = driver.session.return_value.__enter__.return_value
        session.run.return_value.single.return_value = record
        return driver, session

    def test_create_case_root_confirms_successful_write(self):
        service = Neo4jService()
        driver, session = self._mock_write_driver({"case": "case-1"})

        with patch.object(service, "get_driver", return_value=driver):
            self.assertTrue(service.create_case_root("case-1", "Test case"))

        driver.session.assert_called_once()
        self.assertEqual(session.run.call_count, 1)

    def test_add_entity_confirms_successful_write(self):
        service = Neo4jService()
        driver, _ = self._mock_write_driver({"entity": "entity-1"})

        with patch.object(service, "get_driver", return_value=driver):
            self.assertTrue(
                service.add_entity("case-1", "entity-1", "Test entity", "Person")
            )

    def test_add_relationship_confirms_successful_write(self):
        service = Neo4jService()
        driver, _ = self._mock_write_driver({"relationship": "RELATED_TO"})

        with patch.object(service, "get_driver", return_value=driver):
            self.assertTrue(
                service.add_relationship(
                    "case-1", "source-1", "target-1", "RELATED_TO"
                )
            )

    def test_relationship_with_missing_endpoint_raises_write_error(self):
        service = Neo4jService()
        driver, _ = self._mock_write_driver(None)

        with patch.object(service, "get_driver", return_value=driver):
            with self.assertRaisesRegex(Neo4jWriteError, "returned no record"):
                service.add_relationship(
                    "case-1", "missing-source", "missing-target", "RELATED_TO"
                )

    def test_database_exception_is_propagated_as_write_error(self):
        service = Neo4jService()
        with patch.object(service, "get_driver", side_effect=RuntimeError("offline")):
            with self.assertRaisesRegex(Neo4jWriteError, "offline"):
                service.create_case_root("case-1", "Test case")


if __name__ == "__main__":
    unittest.main()

import unittest
from unittest.mock import patch

from app.services.neo4j_service import Neo4jService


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


if __name__ == "__main__":
    unittest.main()

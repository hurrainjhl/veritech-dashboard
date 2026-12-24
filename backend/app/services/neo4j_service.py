import math
import logging
from datetime import datetime, date, time
from typing import List, Dict, Any, Optional
from neo4j import GraphDatabase, Driver
from app.core.config import settings
from app.models.schemas import (
    ReactFlowNode,
    ReactFlowNodeData,
    ReactFlowNodePosition,
    ReactFlowEdge,
    GraphResponse,
    EntityItem,
    EntitiesResponse,
    TimelineEvent,
    TimelineResponse,
    GPSCoordinate,
    GPSResponse,
    NetworkConnection,
    NetworkDataResponse,
)

logger = logging.getLogger(__name__)


class Neo4jWriteError(RuntimeError):
    """Raised when a Neo4j graph write fails or creates no requested record."""


def sanitize_neo4j_value(val: Any) -> Any:
    """
    Recursively converts Neo4j data types (neo4j.time.DateTime, Point, etc.)
    and Python datetime objects into standard JSON-serializable primitives.
    Prevents PydanticSerializationError on FastAPI responses.
    """
    if val is None:
        return None
    # Neo4j temporal types & Python datetime/date/time
    if hasattr(val, "iso_format"):
        return val.iso_format()
    if hasattr(val, "to_native"):
        native = val.to_native()
        return native.isoformat() if hasattr(native, "isoformat") else str(native)
    if isinstance(val, (datetime, date, time)):
        return val.isoformat()
    # Spatial points
    if hasattr(val, "latitude") and hasattr(val, "longitude"):
        return {"latitude": val.latitude, "longitude": val.longitude}
    if hasattr(val, "x") and hasattr(val, "y"):
        res = {"x": val.x, "y": val.y}
        if hasattr(val, "z"):
            res["z"] = val.z
        return res
    # Dictionaries
    if isinstance(val, dict):
        return {str(k): sanitize_neo4j_value(v) for k, v in val.items()}
    # Lists, tuples, sets
    if isinstance(val, (list, tuple, set)):
        return [sanitize_neo4j_value(item) for item in val]
    # Standard primitives
    if isinstance(val, (int, float, bool, str)):
        return val
    return str(val)


class Neo4jService:
    """
    Service for Neo4j Knowledge Graph operations and React Flow formatted exports.
    """

    def __init__(self):
        self._driver: Optional[Driver] = None

    def get_driver(self) -> Driver:
        if self._driver is None:
            self._driver = GraphDatabase.driver(
                settings.NEO4J_URI,
                auth=(settings.NEO4J_USER, settings.NEO4J_PASSWORD),
                max_connection_lifetime=3600,
            )
        return self._driver

    def close(self):
        if self._driver:
            self._driver.close()
            self._driver = None

    def check_connection(self) -> bool:
        try:
            with self.get_driver().session(database=settings.NEO4J_DATABASE) as session:
                result = session.run("RETURN 1 AS connected")
                record = result.single()
                return bool(record and record["connected"] == 1)
        except Exception as e:
            print(f"[Neo4j] Connection check failed: {e}")
            return False

    # ==========================================================================
    # Knowledge Graph Construction (Called by Celery Worker)
    # ==========================================================================
    def _execute_write(self, operation: str, query: str, **parameters):
        """Execute a graph write and verify that Neo4j returned the created record."""
        try:
            with self.get_driver().session(database=settings.NEO4J_DATABASE) as session:
                record = session.run(query, **parameters).single()
                if record is None:
                    raise Neo4jWriteError(
                        f"Neo4j {operation} returned no record; verify the case and graph endpoints."
                    )
                return record
        except Neo4jWriteError:
            raise
        except Exception as exc:
            raise Neo4jWriteError(f"Neo4j {operation} failed: {exc}") from exc

    def create_case_root(self, case_id: str, case_name: str) -> bool:
        """Creates or merges the root Case node; raises Neo4jWriteError on failure."""
        query = """
        MERGE (c:Case {id: $case_id})
        ON CREATE SET c.name = $case_name, c.created_at = datetime()
        ON MATCH SET c.name = $case_name
        RETURN c
        """
        self._execute_write(
            "create case root", query, case_id=case_id, case_name=case_name
        )
        return True

    def add_entity(
        self,
        case_id: str,
        entity_id: str,
        entity_name: str,
        entity_type: str,
        properties: Optional[Dict[str, Any]] = None,
    ):
        """
        Creates or merges an entity node (Person, Device, Account, Location, IP, etc.)
        and links it to the Case node.
        """
        props = properties or {}
        clean_label = "".join(ch for ch in entity_type.capitalize() if ch.isalnum()) or "Entity"

        query = f"""
        MERGE (c:Case {{id: $case_id}})
        MERGE (e:{clean_label} {{id: $entity_id, case_id: $case_id}})
        ON CREATE SET e.name = $name, e.type = $entity_type, e.created_at = datetime()
        SET e += $properties
        MERGE (c)-[:CONTAINS_ENTITY]->(e)
        RETURN e
        """
        self._execute_write(
            f"add entity {entity_name!r}",
            query,
            case_id=case_id,
            entity_id=entity_id,
            name=entity_name,
            entity_type=entity_type.lower(),
            properties=props,
        )
        return True

    def add_relationship(
        self,
        case_id: str,
        source_id: str,
        target_id: str,
        relationship_type: str,
        properties: Optional[Dict[str, Any]] = None,
    ):
        """
        Creates a directed relationship between two entities within a case.
        """
        props = properties or {}
        clean_rel = "".join(ch for ch in relationship_type.upper() if ch.isalnum() or ch == "_") or "RELATED_TO"

        query = f"""
        MATCH (s {{id: $source_id, case_id: $case_id}})
        MATCH (t {{id: $target_id, case_id: $case_id}})
        MERGE (s)-[r:{clean_rel}]->(t)
        SET r += $properties
        RETURN r
        """
        self._execute_write(
            f"add relationship {clean_rel} ({source_id} -> {target_id})",
            query,
            case_id=case_id,
            source_id=source_id,
            target_id=target_id,
            properties=props,
        )
        return True

    # ==========================================================================
    # React Flow Graph Query (For Frontend Visualizations)
    # ==========================================================================
    def get_react_flow_graph(self, case_id: str) -> GraphResponse:
        """
        Queries Neo4j and returns nodes & edges tailored specifically for React Flow.
        Sanitizes all properties (e.g. Neo4j DateTime -> ISO string) to prevent
        Pydantic/FastAPI serialization 500 errors.
        Calculates automatic radial coordinates (x, y) for clean frontend rendering.
        """
        # Node query with robust fallbacks for null values
        query_nodes = """
        MATCH (n)
        WHERE n.case_id = $case_id AND NOT n:Case
        RETURN 
            coalesce(toString(n.id), toString(n.name), elementId(n)) AS id, 
            labels(n) AS labels, 
            coalesce(toString(n.name), toString(n.id), "Unnamed") AS name, 
            coalesce(toString(n.type), head(labels(n)), "default") AS type, 
            properties(n) AS props
        """

        # Edge query with elementId and non-null source/target fallbacks
        query_edges = """
        MATCH (s)-[r]->(t)
        WHERE s.case_id = $case_id AND t.case_id = $case_id AND type(r) <> 'CONTAINS_ENTITY'
        RETURN 
            elementId(r) AS rel_id, 
            coalesce(toString(s.id), toString(s.name), elementId(s)) AS source, 
            coalesce(toString(t.id), toString(t.name), elementId(t)) AS target, 
            coalesce(type(r), "RELATED_TO") AS label, 
            properties(r) AS props
        """

        nodes: List[ReactFlowNode] = []
        edges: List[ReactFlowEdge] = []

        try:
            with self.get_driver().session(database=settings.NEO4J_DATABASE) as session:
                # 1. Fetch and process Nodes
                node_records = list(session.run(query_nodes, case_id=case_id))
                total_nodes = len(node_records)

                # Arrange nodes in a radial layout around (400, 300)
                radius = max(180, total_nodes * 40)
                for i, rec in enumerate(node_records):
                    node_id = str(rec.get("id")) if rec.get("id") is not None else f"node_{i}"
                    node_name = str(rec.get("name", "Unknown Entity")) if rec.get("name") is not None else "Unknown Entity"
                    node_type = str(rec.get("type", "unknown") or "unknown").lower()
                    
                    # Sanitize Neo4j properties dictionary
                    raw_props = dict(rec.get("props") or {})
                    props = sanitize_neo4j_value(raw_props)

                    # Compute layout coordinate
                    if total_nodes == 1:
                        pos_x, pos_y = 400.0, 300.0
                    else:
                        angle = (2 * math.pi * i) / total_nodes
                        pos_x = round(400.0 + radius * math.cos(angle), 1)
                        pos_y = round(300.0 + radius * math.sin(angle), 1)

                    nodes.append(
                        ReactFlowNode(
                            id=node_id,
                            type=node_type,
                            data=ReactFlowNodeData(
                                label=node_name,
                                entity_type=node_type,
                                properties=props if isinstance(props, dict) else {},
                            ),
                            position={"x": pos_x, "y": pos_y},
                        )
                    )

                # 2. Fetch and process Edges
                edge_records = list(session.run(query_edges, case_id=case_id))
                for j, rec in enumerate(edge_records):
                    rel_id = str(rec.get("rel_id")) if rec.get("rel_id") is not None else f"rel_{j}"
                    source = str(rec.get("source")) if rec.get("source") is not None else ""
                    target = str(rec.get("target")) if rec.get("target") is not None else ""
                    label = str(rec.get("label", "RELATED_TO") or "RELATED_TO")
                    
                    raw_edge_props = dict(rec.get("props") or {})
                    edge_props = sanitize_neo4j_value(raw_edge_props)

                    if source and target:
                        edge_id = f"e_{source}_{target}_{rel_id}"
                        is_animated = label in ["TRANSFERRED", "CONTACTED", "CONNECTED", "ACCESSED"]
                        edges.append(
                            ReactFlowEdge(
                                id=edge_id,
                                source=source,
                                target=target,
                                label=label,
                                animated=is_animated,
                                data=edge_props if isinstance(edge_props, dict) else {},
                            )
                        )

        except Exception as e:
            logger.warning("Could not retrieve graph data for case %s: %s", case_id, e)
            return GraphResponse(
                case_id=case_id,
                status="unavailable",
                message="Neo4j graph data is unavailable.",
            )

        if not nodes:
            return GraphResponse(
                case_id=case_id,
                status="no_evidence",
                message="No graph entities have been extracted for this case.",
            )

        return GraphResponse(
            case_id=case_id,
            nodes=nodes,
            edges=edges,
            total_nodes=len(nodes),
            total_edges=len(edges),
            status="available",
        )

    # ==========================================================================
    # Entity Extraction Query
    # ==========================================================================
    def get_entities(self, case_id: str) -> EntitiesResponse:
        """Fetches all distinct entities extracted for a given case."""
        query = """
        MATCH (e)
        WHERE e.case_id = $case_id AND NOT e:Case
        RETURN 
            coalesce(e.id, e.name, elementId(e)) AS id, 
            coalesce(e.name, e.id, "Unnamed") AS name, 
            coalesce(e.type, head(labels(e)), "Entity") AS type, 
            properties(e) AS props
        """
        entities: List[EntityItem] = []
        retrieval_error = False
        try:
            with self.get_driver().session(database=settings.NEO4J_DATABASE) as session:
                records = session.run(query, case_id=case_id)
                for rec in records:
                    ent_id = str(rec.get("id")) if rec.get("id") is not None else "ent"
                    ent_name = str(rec.get("name")) if rec.get("name") is not None else ent_id
                    ent_type = str(rec.get("type", "Entity") or "Entity").capitalize()
                    clean_props = sanitize_neo4j_value(dict(rec.get("props") or {}))
                    props_dict = clean_props if isinstance(clean_props, dict) else {}
                    source_file = props_dict.get("source_file") if isinstance(props_dict.get("source_file"), str) else None

                    entities.append(
                        EntityItem(
                            id=ent_id,
                            name=ent_name,
                            type=ent_type,
                            source_file=source_file,
                            properties=props_dict,
                        )
                    )
        except Exception as e:
            logger.warning("Could not retrieve entities for case %s: %s", case_id, e)
            retrieval_error = True

        return EntitiesResponse(
            case_id=case_id,
            total_entities=len(entities),
            entities=entities,
            status=(
                "unavailable"
                if retrieval_error
                else "available"
                if entities
                else "no_evidence"
            ),
            message=(
                "Neo4j entity data is unavailable."
                if retrieval_error
                else None
                if entities
                else "No graph entities have been extracted for this case."
            ),
        )

    # ==========================================================================
    # Cross-Case Intelligence (Finding Matching Identifiers across different cases)
    # ==========================================================================
    def find_cross_case_matches(self) -> List[Dict[str, Any]]:
        """
        Finds identical entities (e.g. same phone, email, wallet address)
        appearing in two or more different cases.
        """
        query = """
        MATCH (e)
        WHERE NOT e:Case AND e.case_id IS NOT NULL
        WITH coalesce(e.name, e.id) AS entity_name, coalesce(e.type, head(labels(e)), "Entity") AS entity_type, collect(DISTINCT e.case_id) AS case_ids
        WHERE size(case_ids) > 1
        RETURN entity_name, entity_type, case_ids
        """
        matches = []
        try:
            with self.get_driver().session(database=settings.NEO4J_DATABASE) as session:
                records = session.run(query)
                for rec in records:
                    matches.append({
                        "entity_value": str(rec["entity_name"]),
                        "entity_type": str(rec["entity_type"] or "Entity"),
                        "matched_case_ids": [str(c) for c in rec["case_ids"]],
                        "description": f"Identical {rec['entity_type']} '{rec['entity_name']}' identified across cases {', '.join(rec['case_ids'])}.",
                    })
        except Exception as e:
            print(f"[Neo4j] Error detecting cross-case intelligence: {e}")

        return matches

neo4j_service = Neo4jService()

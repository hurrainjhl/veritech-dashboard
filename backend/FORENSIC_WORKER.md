# VERITECH Forensic Worker — Windows API + Linux EWF worker

The Windows FastAPI process may continue to run from the project's backend virtual environment. E01/EWF extraction uses native libraries that are more reliable in the dedicated Linux worker image.

## Why this worker exists

- Windows upload/API code identifies the EWF signature and stores the evidence.
- The worker checks its own parser dependencies before extraction.
- The Linux image installs libewf, The Sleuth Kit, `pyewf` and `pytsk3`.
- The worker reads the same evidence bytes through the shared `backend/storage` mount.
- PostgreSQL, Redis and Neo4j are reached through the existing Compose network.
- The existing root `docker-compose.yml` is not changed; the worker is an optional Compose overlay.

## Start the worker

1. Start Docker Desktop and make sure the existing `veritech-postgres`, `veritech-redis` and `veritech-neo4j` containers are healthy. The worker overlay deliberately has no `depends_on` entries, so starting it will not start or recreate those existing database containers.
2. Stop any Windows Celery worker with Ctrl+C. Do not run two workers against the same queue during this recovery.
3. From the backend directory, merge the optional worker overlay with the existing backend Compose project. This intentionally leaves the user's existing `backend/docker-compose.yml` untouched:

```powershell
cd E:\\veritech-dashboard\\backend

docker compose -f docker-compose.yml -f docker-compose.worker.yml up -d --build forensic-worker
```

The worker image uses Python 3.12 because the pinned scikit-learn 1.10 series requires Python 3.12 or newer. The first build installs the backend requirements and native EWF/filesystem libraries. It can take several minutes and requires Docker disk space.

If a previous build failed while resolving `scikit-learn` on Python 3.11, rebuild after pulling the updated Dockerfile. No worker container is created by a failed image build.

## Verify the runtime

```powershell
cd E:\\veritech-dashboard\\backend

docker exec veritech-forensic-worker python -c "import pyewf, pytsk3; print('pyewf OK'); print('pytsk3 OK')"

docker compose -f docker-compose.yml -f docker-compose.worker.yml logs -f forensic-worker
```

The log should show a Redis connection and `celery@... ready.` The worker runs with concurrency 1 to avoid multiple large disk-image extractions competing for memory and disk.

## Shared evidence storage

The overlay mounts:

- Windows: `E:\\veritech-dashboard\\backend\\storage`
- Worker: `/app/storage`

The task handler resolves the evidence path from the persisted evidence row first, then checks the same case-scoped stored filename under the configured evidence storage root. It does not search arbitrary directories or substitute another file.

If `EVIDENCE_STORAGE_DIR` has been customized away from the repository's default `backend/storage/evidence`, update the volume mapping and container environment together before starting the worker.

## Recovery behavior

- Redis messages that do not match a persisted evidence ID and case ID are treated as stale and ignored without creating orphan agent rows.
- The worker uses the persisted evidence SHA-256 and file path, not the stale values embedded in a queued message.
- Missing stored evidence is recorded as a processing failure for the matching evidence row.
- Agent states are made explicit: the failed ingestion agent is marked failed and agents that never ran are marked skipped. Previously completed case-level agents are preserved.
- New Celery result keys use the `veritech_v2_` namespace to isolate malformed failure metadata written by earlier worker versions. The Redis task queue itself is unchanged.
- E01 uploads are queued by the API based on content identification. The worker checks for `pyewf` and `pytsk3` in its own runtime; if either is missing, the evidence is marked unsupported with a diagnostic rather than entering extraction.

## Stop the worker

```powershell
cd E:\\veritech-dashboard\\backend

docker compose -f docker-compose.yml -f docker-compose.worker.yml stop forensic-worker
```

Do not use `docker compose down -v`, remove containers, or delete volumes as part of routine worker maintenance. Evidence files and case records must be preserved.


## Optional Ollama access from the Docker worker

The worker overlay uses `http://host.docker.internal:11434` because `localhost` inside the container refers to the container itself. This is allowed only by the worker overlay's explicit `OLLAMA_ALLOW_DOCKER_HOST=true` setting, and only for the exact Docker Desktop host alias on port 11434. The default application setting remains disabled, and arbitrary non-loopback hosts remain rejected.

The Ollama service on Windows must be reachable from Docker Desktop for model inference to work. Before changing its bind address, verify it is already listening with:

```powershell
Test-NetConnection -ComputerName localhost -Port 11434
ollama list
```

If Ollama is not reachable from the container after the worker update, configure host access deliberately and restrict inbound access with Windows Firewall to the Docker/WSL virtual network. Do not expose the Ollama port to the public internet or an untrusted LAN. Parser and deterministic agent work remain available when Ollama is unavailable.

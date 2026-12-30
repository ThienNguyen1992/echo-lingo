# EchoLingo

AI English speaking partner for Vietnamese learners: talk with an AI partner by voice on
everyday topics, get pronunciation feedback and follow your progress.

The project is a microservices monorepo: a Next.js web client, a NestJS API gateway, three NestJS
services, two Python (FastAPI) services, and PostgreSQL, Redis, RabbitMQ and MinIO, all started
with one Docker Compose command.

## Prerequisites

| Need                                   | Why                                                       |
| -------------------------------------- | --------------------------------------------------------- |
| Docker Desktop (or Docker Engine + Compose v2) with **≥ 8 GB memory** | runs every component         |
| **≥ 15 GB** free disk                  | images, databases and (later) speech models               |
| Ports **3000** and **4000** free       | web client and API gateway                                |
| Node.js 24 LTS with npm (see `.nvmrc`) | `npm run doctor` and local development outside Docker     |
| Python 3.12 and [uv](https://docs.astral.sh/uv/) | only for running Python checks outside Docker   |

On Windows use Docker Desktop with the WSL2 backend; memory is set in Docker Desktop →
Settings → Resources (or in `%UserProfile%\.wslconfig`).

## Start and stop

```powershell
npm ci                            # installs the doctor's and tooling's dependencies
npm run doctor                    # checks Docker, memory, disk and ports 3000/4000
Copy-Item .env.example .env       # then replace every change-me-… value (letters, digits, - and _)
docker compose up -d --wait       # builds images on the first run and waits until all are healthy
```

Open http://localhost:3000 (web) and http://localhost:3000/status (health of every component,
refreshed every 5 s). The same report as JSON: `curl.exe http://localhost:4000/api/health`
(`healthy`, `degraded` or `down`, one entry per component with its dependency checks).

| Command                                         | What it does                                              |
| ----------------------------------------------- | --------------------------------------------------------- |
| `docker compose up -d --wait`                   | start everything in development mode (hot reload)         |
| `docker compose -f compose.yml up -d --wait`    | start with production images (no source mounts)           |
| `docker compose ps`                             | state and health of every container                       |
| `docker compose logs -f api-gateway`            | follow one component's logs                               |
| `docker compose down`                           | stop and remove containers; data volumes are kept         |
| `docker compose down -v`                        | also delete databases, queues, recordings and model cache |
| `npm run smoke:compose`                         | check every container is healthy and only 3000/4000 are open |
| `npm run smoke:config`                          | check that a bad setting stops a service with exit code 1  |

`compose.override.yml` is applied automatically by `docker compose up`: it mounts each app's
`src/` folder and runs it with a watcher (`nest start --watch`, `next dev`, `uvicorn --reload`).
After changing a shared package under `packages/`, rebuild with `docker compose up -d --build --wait`.

**Changed a database password in `.env` after the first start?** The roles are created only on
the first start of an empty `pg-data` volume, so `user-svc`/`conversation-svc` turn unhealthy with
`password authentication failed` in `/api/health`. Either wipe the volume
(`docker compose down -v`, deletes all data) or set the new passwords from `.env` in place:

```powershell
docker compose exec postgres psql -U postgres -c "ALTER ROLE user_svc PASSWORD '<USER_DB_PASSWORD>'"
docker compose exec postgres psql -U postgres -c "ALTER ROLE conversation_svc PASSWORD '<CONVERSATION_DB_PASSWORD>'"
```

## Configuration

All settings are environment variables, listed with a comment in [`.env.example`](.env.example).
Every service checks its own settings when it starts: a missing required key or a wrong value
(not a URL, wrong protocol, not a number…) stops it at once with exit code 1 and one log line
naming each bad key — never its value. An empty value (`KEY=`) counts as not set.

```powershell
docker compose run --rm --no-deps -e USER_DB_URL= user-svc
# {"level":"fatal","service":"user-svc","msg":"Invalid configuration for user-svc (see .env.example): USER_DB_URL is required but not set",…}
```

In Docker, compose builds the service URLs from the infrastructure passwords; outside Docker
(`npm run dev:local`) each service reads the `localhost` URLs of its block in `.env`.

## Tracing a request and reading errors

Every response carries an `x-request-id` header (yours if you send a valid one — 8–64 letters,
digits or `-` — otherwise a new UUID). The gateway forwards it to the services and every
component logs one JSON object per line with that `requestId`, so one filter shows the whole
path of a request:

```powershell
curl.exe -s -D - -H "x-request-id: demo-trace-0001" http://localhost:4000/api/health
docker compose logs --no-log-prefix | Select-String "demo-trace-0001"
```

Errors always have the same body, `{ "code", "message", "requestId", "details"? }`, e.g.
`NOT_FOUND`, `VALIDATION_FAILED`, `RATE_LIMITED` (429 with `retry-after`, default 100
requests/minute per client), `UPSTREAM_UNAVAILABLE` (503) or `UPSTREAM_TIMEOUT` (504). Quote the
`requestId` when reporting a problem.

## Components and ports

| Component           | Tech            | Port | Reachable from your computer |
| ------------------- | --------------- | ---- | ---------------------------- |
| `web`               | Next.js         | 3000 | yes                          |
| `api-gateway`       | NestJS          | 4000 | yes (the only backend entry) |
| `user-svc`          | NestJS          | 4001 | no — internal network only   |
| `conversation-svc`  | NestJS          | 4002 | no                           |
| `media-svc`         | NestJS          | 4003 | no                           |
| `speech-svc`        | FastAPI         | 8001 | no                           |
| `pronunciation-svc` | FastAPI         | 8002 | no                           |
| `postgres`          | PG 16, pgvector | 5432 | no                           |
| `redis`             | Redis 7         | 6379 | no                           |
| `rabbitmq`          | RabbitMQ 4      | 5672 | no                           |
| `minio`             | MinIO (S3 API)  | 9000 | no                           |

To look inside an internal component, go through Docker, e.g.
`docker compose exec postgres psql -U postgres` or
`docker compose exec rabbitmq rabbitmqctl list_exchanges`.

## Repository layout

| Path                    | What                                                                  |
| ----------------------- | --------------------------------------------------------------------- |
| `apps/`                 | deployable components (table above)                                   |
| `packages/contracts`    | shared zod schemas and types (`@echo-lingo/contracts`)                |
| `packages/nest-common`  | shared NestJS module: health, config (`@echo-lingo/nest-common`)      |
| `packages/py-common`    | shared FastAPI helpers for the Python services                        |
| `infra/docker/`         | one Dockerfile for all Node apps, one for both Python services        |
| `infra/postgres/`       | creates one database and one owner role per service                   |
| `infra/rabbitmq/`       | event exchange `english.events` + dead-letter exchange and queue      |
| `infra/minio/`          | bucket `voice-recordings`, objects expire after 30 days               |
| `scripts/`              | `doctor.mjs` (environment check), `smoke-compose.mjs` (stack check)   |
| `compose.yml`           | the whole platform; `compose.override.yml` adds dev hot reload        |

## Local development without Docker

```powershell
npm install                               # Node workspaces (packages are linked locally)
uv sync --all-packages --all-extras       # Python workspace into .venv
npm run build                             # builds packages/* first, then apps/*
```

If `uv sync` fails on Windows with "being used by another process" (antivirus file lock), install
with pip instead:

```powershell
py -3.12 -m venv .venv
.venv\Scripts\python -m pip install -e packages/py-common -e "apps/speech-svc[test]" -e "apps/pronunciation-svc[test]"
```

Run all components together in live watch/reload mode (without Docker):

```powershell
npm run dev:local                         # builds packages/* once, then watches packages/*, web, NestJS & Python
```

On Windows it first runs `npm run infra:up` (Docker Engine in WSL) and keeps one WSL session open
until you stop it, because WSL shuts down without one.

Or run one component (each listens on its port from the table, override with `PORT`):

```powershell
npm start --workspace=user-svc            # NestJS: api-gateway, user-svc, conversation-svc, media-svc
npm run dev --workspace=web               # web client on http://localhost:3000
.venv\Scripts\speech-svc                  # Python: speech-svc, pronunciation-svc
curl.exe http://localhost:4001/health
```

## Quality checks

```powershell
npm run lint          # ESLint + Prettier
npm run typecheck
npm test              # Vitest (contracts) + Jest (NestJS) + node:test (scripts)
npm run test:int      # repositories on a real PostgreSQL, in their own *_test databases
uv run pytest         # Python tests
uvx ruff check .      # Python lint
```

Git hooks (installed by `npm install`) block secrets and non-Conventional-Commits messages, and
GitHub Actions runs five jobs on every push — see [docs/quality-gates.md](docs/quality-gates.md).
The research behind each learning feature, with its limits, is in [docs/pedagogy.md](docs/pedagogy.md) (Vietnamese).

More documents: [architecture and SOLID](docs/architecture.md), [design patterns](docs/patterns.md),
[API](docs/api.md), [cost, quotas and scaling](docs/cost-and-scaling.md), [scope](docs/scope.md), [evaluation and 100-point rubric](docs/evaluation.md) and
[test kit for five users](docs/user-test.md) (Vietnamese),
[measurements](docs/metrics.md), [decisions](docs/adr/).

## Shared contracts

Data shapes shared by services are defined once, as zod schemas in `packages/contracts`
(`@echo-lingo/contracts`): health reports, the error body, the event envelope and event payloads
(`session.ended`, `session.report_ready`, `pronunciation.assessed`), socket events and media
results. Python services use pydantic mirrors (`py_common.contracts`), and both sides are
tested against the same sample files in `packages/contracts/fixtures/` — change a field on one
side only and both test suites fail.

```powershell
npm run contracts:gen   # JSON Schema files (schemas/) + TS types of the Python APIs (generated/)
npm test --workspace=@echo-lingo/contracts
uv run pytest packages/py-common/tests/test_contract_fixtures.py
```

Events are published on the `english.events` topic exchange: `EventPublisher` /
`@EventSubscriber` from `@echo-lingo/nest-common/messaging` (Nest) and
`py_common.messaging.EventPublisher` (Python). A consumer that rejects a message sends it to
`english.events.dead`; consumers must be idempotent (user-svc stores each handled `eventId`, the report
worker checks the stored report first).

## License

AGPL-3.0-or-later.

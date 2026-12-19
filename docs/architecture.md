# Architecture

EchoLingo is seven deployable components plus four infrastructure containers, all started by
`docker compose up -d --wait` (`compose.yml`). The browser talks only to the web client and the
API gateway; every other container is reachable only on the internal Docker network `backend`.

## Components

```mermaid
flowchart LR
  browser([Browser])

  subgraph host["Published to the host"]
    web["web<br/>Next.js · :3000"]
    gw["api-gateway<br/>NestJS · :4000"]
  end

  subgraph backend["Docker network: echo-lingo-backend (internal only)"]
    user["user-svc<br/>NestJS · :4001"]
    conv["conversation-svc<br/>NestJS · :4002"]
    media["media-svc<br/>NestJS · :4003"]
    speech["speech-svc<br/>FastAPI · :8001"]
    pron["pronunciation-svc<br/>FastAPI · :8002"]

    pg[("PostgreSQL 16<br/>user_db · conversation_db")]
    redis[("Redis 7")]
    mq{{"RabbitMQ 4<br/>english.events"}}
    minio[("MinIO<br/>voice-recordings")]
  end

  browser --> web
  browser -->|"/api/*  (CORS: WEB_ORIGIN)"| gw
  gw -->|"/api/auth, /api/users"| user
  gw -->|"/api/topics, /api/sessions, /api/recordings"| conv
  gw -->|/api/media| media
  gw -->|/api/speech/tts| speech
  gw -->|/api/pronunciation| pron
  gw -->|rate-limit counters| redis

  user --> pg
  conv --> pg
  conv --> minio
  media --> redis
  user <-.->|events| mq
  conv <-.->|events| mq
  pron -.->|events| mq
```

| Component | Tech | Port | Public | Owns / uses |
| --- | --- | --- | --- | --- |
| `web` | Next.js (App Router) | 3000 | yes | UI; calls only the gateway (`NEXT_PUBLIC_API_URL`) |
| `api-gateway` | NestJS | 4000 | yes | routing table, proxy, aggregated `/api/health`, rate limit (Redis), CORS, helmet |
| `user-svc` | NestJS | 4001 | no | `user_db` (role `user_svc`), RabbitMQ |
| `conversation-svc` | NestJS | 4002 | no | `conversation_db` (role `conversation_svc`), RabbitMQ, MinIO bucket `voice-recordings` |
| `media-svc` | NestJS | 4003 | no | Redis (search cache, quotas) |
| `speech-svc` | FastAPI | 8001 | no | model cache volume `/models` |
| `pronunciation-svc` | FastAPI | 8002 | no | RabbitMQ, model cache volume `/models` |
| `postgres` | PostgreSQL 16 | 5432 | no | one database + one owner role per service (`infra/postgres/init.sql`) |
| `redis` | Redis 7 | 6379 | no | no persistence |
| `rabbitmq` | RabbitMQ 4 | 5672 | no | exchange `english.events`, DLX `english.events.dlx`, queue `english.events.dead` |
| `minio` | MinIO (S3) | 9000 | no | bucket `voice-recordings`, objects expire after 30 days (`infra/minio/init.sh`) |

## Requests

- **Routing** (`apps/api-gateway/src/routing/routes.ts`): user-svc and conversation-svc keep the
  resource name (`/api/auth/login` → `/auth/login`); media, speech and pronunciation lose the
  whole prefix (`/api/media/videos/search` → `/videos/search`). The gateway always removes a
  client `x-user-id`; unreachable → `503 UPSTREAM_UNAVAILABLE`, slower than 10 s →
  `504 UPSTREAM_TIMEOUT`.
- **Correlation**: every request gets an `x-request-id` (the client's, if valid, otherwise a new
  UUID); it is echoed back, forwarded to services and written on every log line, so
  `docker compose logs --no-log-prefix | Select-String "<id>"` shows one request end to end.
- **Errors**: every component answers errors as `{ code, message, requestId, details? }`
  (`packages/contracts/src/errors.ts`).
- **Health**: each service's `GET /health` reports its dependencies (503 when one is down);
  `GET /api/health` aggregates them in parallel within 3 s per service and is shown at
  `http://localhost:3000/status`.

## Events

Services publish on the topic exchange `english.events` with the routing key as event type
(`session.ended`, `session.report_ready`, `session.report_requested`, `pronunciation.assessed`). Every message is an
`EventEnvelope` (`eventId`, `type`, `version`, `occurredAt`, `requestId?`, `payload`) defined in
`packages/contracts/src/events` and mirrored in `py_common.contracts`. Each consumer has its own
durable queue with `x-dead-letter-exchange = english.events.dlx`: a message it rejects ends in
`english.events.dead`. Consumers are idempotent by `eventId`.

## Configuration

All settings are environment variables listed in [`.env.example`](../.env.example). Each service
validates its own schema at startup (`apps/*/src/config/env.schema.ts`,
`apps/*/src/*/settings.py`) and stops with exit code 1 and one JSON log line naming every bad
key. In Docker, `compose.yml` builds the service URLs from the infrastructure passwords;
outside Docker (`npm run dev:local`) each service reads the `localhost` URLs from `.env`.

| Group | Keys |
| --- | --- |
| General | `NODE_ENV`, `LOG_LEVEL` |
| Infrastructure (Docker) | `POSTGRES_PASSWORD`, `USER_DB_PASSWORD`, `CONVERSATION_DB_PASSWORD`, `RABBITMQ_USER`, `RABBITMQ_PASSWORD`, `MINIO_ROOT_USER`, `MINIO_ROOT_PASSWORD` |
| web | `NEXT_PUBLIC_API_URL` |
| api-gateway | `WEB_ORIGIN`, `GATEWAY_PORT`, `RATE_LIMIT_PER_MINUTE`, `HEALTH_TIMEOUT_MS`, `USER_SVC_URL`, `CONVERSATION_SVC_URL`, `MEDIA_SVC_URL`, `SPEECH_SVC_URL`, `PRONUNCIATION_SVC_URL`, `REDIS_URL` |
| user-svc | `USER_DB_URL`, `RABBITMQ_URL` |
| conversation-svc | `CONVERSATION_DB_URL`, `RABBITMQ_URL`, `MINIO_ENDPOINT`, `MINIO_ACCESS_KEY`, `MINIO_SECRET_KEY`, `MINIO_BUCKET` |
| media-svc | `REDIS_URL` |
| speech-svc, pronunciation-svc | `MODEL_CACHE_DIR` (+ `RABBITMQ_URL` for pronunciation-svc) |

## Code layout

| Path | Role |
| --- | --- |
| `packages/contracts` | zod schemas shared by every TypeScript component; JSON Schema export; fixtures |
| `packages/nest-common` | `CommonModule` (config, request id, JSON logs, errors, health, HTTP client); `/messaging` entry for RabbitMQ |
| `packages/py-common` | the same concerns for the FastAPI services, plus pydantic contract mirrors |
| `infra/` | Dockerfiles (one for Node apps, one for Python), Postgres/RabbitMQ/MinIO provisioning |
| `scripts/` | `doctor`, smoke tests, hook and `.env.example` checks, `dev-local` |

Design patterns used on purpose are listed in [patterns.md](patterns.md); quality gates in
[quality-gates.md](quality-gates.md); decisions in [adr/](adr/).

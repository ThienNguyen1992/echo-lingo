# Architecture

EchoLingo is seven deployable components plus four infrastructure containers, all started by
`docker compose up -d --wait` (`compose.yml`). The browser talks only to the web client and the
API gateway; every other container is reachable only on the internal Docker network `backend`.

## Components

```mermaid
flowchart LR
  browser([Browser])
  ai{{"Language model<br/>Gemini or Ollama"}}
  yt{{"YouTube Data API<br/>Unsplash · Pexels"}}
  google{{"Google sign-in"}}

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

    pg[("PostgreSQL 16<br/>user_db · conversation_db + pgvector")]
    redis[("Redis 7")]
    mq{{"RabbitMQ 4<br/>english.events"}}
    minio[("MinIO<br/>voice-recordings")]
  end

  browser --> web
  browser -->|"/api/*  (CORS: WEB_ORIGIN)"| gw
  browser <==>|"WebSocket: Socket.IO /conversation"| gw
  gw -->|"/api/auth, /api/users, /api/review"| user
  gw -->|"/api/topics, /api/sessions, /api/recordings,<br/>/api/weaknesses, /api/memories, /api/ai"| conv
  gw ==>|"turns, answered as SSE"| conv
  gw -->|"/api/speech/tts, /api/speech/voices"| speech
  gw -->|/api/pronunciation| pron
  gw -->|"rate-limit counters, deleted accounts"| redis

  user --> pg
  conv --> pg
  conv --> minio
  conv -->|profile| user
  conv -->|"speech to text, text to speech, vectors"| speech
  conv -->|search| media
  conv -->|"recordings to score"| pron
  conv -->|"replies, corrections, reports, topics"| ai
  pron -->|model voice| speech
  media --> redis
  media --> yt
  user --> google
  gw <-.->|events| mq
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

## One spoken turn

The most important path of the system. Speech, model and voice are three replaceable stages; why it is not one
speech-to-speech model is in [ADR-0023](adr/0023-speech-pipeline-and-transport.md).

```mermaid
sequenceDiagram
  actor L as Learner
  participant W as web
  participant G as api-gateway
  participant C as conversation-svc
  participant S as speech-svc
  participant A as Language model

  L->>W: hold "Giữ để nói", speak, let go
  W->>G: turn:audio (WebSocket)
  G->>C: POST /sessions/:id/turns/audio
  C->>S: POST /stt
  S-->>C: text, words, confidence
  C-->>W: transcript, accepted (SSE → WebSocket)
  par corrections, at the same time as the reply
    C->>A: find the mistakes of this sentence
    A-->>C: mistakes (JSON)
  and reply
    C->>A: reply, streamed
    loop each finished sentence
      A-->>C: text
      C->>S: POST /tts
      S-->>C: sound
      C-->>W: sentence, then audio
      W->>L: speaks while the rest is still being written
    end
  end
  C-->>W: corrections, done
```

When the model calls a tool (`offer_video`, `suggest_youtube_video`, `show_image`, `save_for_review`), the
service runs it between two pieces of the reply:

```mermaid
sequenceDiagram
  participant C as conversation-svc
  participant A as Language model
  participant M as media-svc
  participant Y as YouTube Data API
  participant W as web

  Note over C,A: the partner offered a video, the learner said yes
  C->>A: reply (with the list of tools)
  A-->>C: call suggest_youtube_video
  C->>M: GET /videos/search (topic, level)
  alt already in the cache
    M-->>C: videos
  else
    M->>Y: search.list, videos.list
    Y-->>M: candidates
    M-->>C: up to 3 videos that may be embedded
  end
  C-->>W: video cards
  C->>A: the result of the tool
  A-->>W: one line about the videos
```

## Requests

- **Routing** (`apps/api-gateway/src/routing/routes.ts`): user-svc and conversation-svc keep the
  resource name (`/api/auth/login` → `/auth/login`); speech and pronunciation lose the whole prefix
  (`/api/pronunciation/pairs` → `/pairs`). Turns and media search answer `404` from outside: they are for
  the gateway's relay and for `conversation-svc`. The gateway always removes a client `x-user-id`; unreachable → `503 UPSTREAM_UNAVAILABLE`, slower than 10 s →
  `504 UPSTREAM_TIMEOUT`. The routes that wait for a model have a longer limit. Every route is in
  [api.md](api.md).
- **Conversation socket**: the page keeps one Socket.IO connection (`/conversation`) to the gateway. The gateway
  passes a turn to `conversation-svc` over HTTP and sends the events of the answer (SSE) to every tab of
  that conversation (ADR-0010).
- **Correlation**: every request gets an `x-request-id` (the client's, if valid, otherwise a new
  UUID); it is echoed back, forwarded to services and written on every log line, so
  `docker compose logs --no-log-prefix | Select-String "<id>"` shows one request end to end.
- **Errors**: every component answers errors as `{ code, message, requestId, details? }`
  (`packages/contracts/src/errors.ts`).
- **Health**: each service's `GET /health` reports its dependencies (503 when one is down);
  `GET /api/health` aggregates them in parallel within 3 s per service and is shown at
  `http://localhost:3000/status`.
- **Model calls**: `conversation-svc` keeps the last 500 calls of the language models in memory (model, purpose, result,
  time, second model or not; never the text or the learner). `GET /api/ai/activity` gives them to a signed-in learner,
  and the status page shows them. A restart empties the list.

## Events

Services publish on the topic exchange `english.events` with the routing key as event type:

| Event | From | Read by |
| --- | --- | --- |
| `session.ended` | `conversation-svc` | itself (report, facts to remember), `user-svc` (progress) |
| `session.report_requested` | `conversation-svc` | itself ("Try again" of a report) |
| `session.report_ready` | `conversation-svc` | `api-gateway` (tells the page), `user-svc` (progress) |
| `session.review_items_ready` | `conversation-svc` | `user-svc` (review cards) |
| `pronunciation.assessed` | `pronunciation-svc` | `user-svc` (progress of each sound) |
| `user.deleted` | `user-svc` | `conversation-svc` (erases its data), `api-gateway` (refuses old tokens) |

The two NestJS publishers write an event in their database first and send it afterwards (outbox), so an event is
not lost while RabbitMQ is down. Every message is an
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

## SOLID in this code

| Principle | Where to see it | What it gives |
| --- | --- | --- |
| **S**: one reason to change | [`turns/steps/`](../apps/conversation-svc/src/turns/steps): a turn is a list of small steps (transcribe, load history, store, correct, reply, speak), run by [`turn-pipeline.ts`](../apps/conversation-svc/src/turns/turn-pipeline.ts) | A new correction rule changes one step, not the turn |
| **O**: open to add, closed to change | [`tools/conversation-tool.ts`](../apps/conversation-svc/src/tools/conversation-tool.ts): each tool of the AI is one class. `save_for_review` was added as [one new class](../apps/conversation-svc/src/tools/save-for-review.tool.ts) and one line in the module; the registry and the turn did not change | New tools and new conversation modes without touching what works |
| **L**: any implementation will do | [`llm/llm-provider.ts`](../apps/conversation-svc/src/llm/llm-provider.ts): Gemini, Ollama and the fake one keep the same promise (a stream of events, `LlmError` when it fails) | `LLM_PROVIDER` changes the model; the tests run with the fake one |
| **I**: small interfaces | [`persistence/outbox.repository.ts`](../apps/conversation-svc/src/persistence/outbox.repository.ts): a tool that only stores an event gets `EventOutbox` with one method, not the repository of the relay | A class cannot use, and need not fake, what it has no business with |
| **D**: depend on abstractions | [`persistence/persistence.module.ts`](../apps/conversation-svc/src/persistence/persistence.module.ts): business code asks for `SessionRepository`; only this module knows it is Prisma | The tests use repositories in memory, without PostgreSQL |

Known limit: Ollama gets the tools (videos, pictures, saving a word) but not the pictures themselves, so with a local model the
learner sees a picture that the partner cannot see, and the partner is told so.

## Code layout

| Path | Role |
| --- | --- |
| `packages/contracts` | zod schemas shared by every TypeScript component; JSON Schema export; fixtures |
| `packages/nest-common` | `CommonModule` (config, request id, JSON logs, errors, health, HTTP client); `/messaging` entry for RabbitMQ |
| `packages/py-common` | the same concerns for the FastAPI services, plus pydantic contract mirrors |
| `infra/` | Dockerfiles (one for Node apps, one for Python), Postgres/RabbitMQ/MinIO provisioning |
| `scripts/` | `doctor`, smoke tests, hook and `.env.example` checks, `dev-local` |

Design patterns used on purpose are listed in [patterns.md](patterns.md); quality gates in
[quality-gates.md](quality-gates.md); decisions in [adr/](adr/); every route and socket event in [api.md](api.md);
cost, quotas and what to change for more users in [cost-and-scaling.md](cost-and-scaling.md).

# ADR-0001: Run all components locally without Docker (`npm run dev:local`)

- **Status**: accepted
- **Date**: 2026-12-04
- **Related**: feature `001-platform-foundation` (convergence task T120), SD-33, research R12

## Context (Bối cảnh)

The specified way to run EchoLingo is Docker Compose (`docker compose up -d --wait`, FR-002),
which needs Docker Desktop with ≥ 8 GB of memory. On the owner's laptop Docker Desktop is heavy,
and daily work on one service does not need the whole stack in containers. The spec and plan
did not ask for a second way to run the platform; it was added on the owner's request during
phase 4.

## Decision (Quyết định)

Keep `npm run dev:local` (`scripts/dev-local.mjs`) as a **development convenience**, not a
supported deployment:

- it loads the root `.env`, builds `packages/*` once, then runs every component with a watcher
  (`tsup --watch`, `nest start --watch`, `next dev`, `uvicorn --factory --reload`);
- each service still validates its own settings (FR-010), so `.env` must hold the `localhost`
  URLs listed in `.env.example`;
- infrastructure (PostgreSQL, Redis, RabbitMQ, MinIO) is whatever runs on the machine; missing
  pieces show up as `down` checks in `/api/health`, never as crashes.

Docker Compose stays the reference: CI (`docker` job), smoke tests and the demo use it.

### Update 2026-12-05: infrastructure without Docker Desktop

The recommended local setup is now **apps on the host + PostgreSQL on the host + the other
infrastructure in Docker Engine inside WSL** (Docker Desktop is postponed to the end):

| Step | Command | What it does |
| --- | --- | --- |
| 1 | `npm run env:local` | adds the keys of `.env.example` missing from `.env` (generates JWT keys and secrets, never overwrites) |
| 2 | `npm run db:migrate:local` | applies the user-svc migrations to the host PostgreSQL (`USER_DB_URL`) |
| 3 | `npm run infra:up` | Redis, RabbitMQ, MinIO via `compose.infra.yml` (ports 6379, 5672, 9000 published); on Windows it runs `wsl -d Ubuntu -- docker compose …` |
| 4 | `npm run dev:local` | every app with a watcher; on Windows it does step 3 itself and keeps WSL awake while it runs |

**Update 2026-12-23 (ADR-0022)**: `npm run infra:up` also starts a PostgreSQL with pgvector on port **5434**. Only
`conversation_db` lives there (`CONVERSATION_DB_URL`); `user_db` stays in the PostgreSQL of the host.

**Update 2026-12-30**: the integration tests have their own databases. They used to run on the databases of the app and
left 236 accounts behind in `user_db`. `npm run test:int` makes `user_db_test` and `conversation_db_test` new on every
run, in the PostgreSQL on port 5434, applies the migrations with the role of each service (so an empty database is tested
too) and runs both suites. The Jest configuration refuses any database whose name does not end in `_test`, except in CI, where
the whole stack is thrown away. The `measure-*`, `smoke-*` and `eval-*` scripts must talk to the running app, so they use its
databases; the learners they sign up are deleted when the script ends, also after a failure or Ctrl+C
(`scripts/test-accounts.mjs`, through the same "Delete my account" call as a learner). The gateway allows 5 deletions a
minute, so a script with more than about 10 learners leaves the rest behind and says how many.

One-time WSL setup: `sudo usermod -aG docker $USER` in Ubuntu, then `wsl --shutdown`.

## Alternatives considered (Phương án khác)

| Option | Pros | Cons | Why not |
| --- | --- | --- | --- |
| Docker only | one way to run, matches CI | heavy on the owner's laptop | slows daily work |
| `compose.override.yml` hot reload only | same containers as CI | still needs Docker Desktop | same cost |
| Per-service commands from the README | no extra script | 7 terminals, packages not rebuilt | error-prone |

## Consequences (Hệ quả)

- Faster local feedback with less memory; Docker-only checks (published ports, provisioning,
  RabbitMQ round trip) are covered by the CI `docker` job instead.
- Two ways to run means `.env` serves both: compose builds URLs from the passwords, local runs
  read the `localhost` URLs — documented in `.env.example` and README.
- If behaviour differs between the two, Docker/CI is right by definition.

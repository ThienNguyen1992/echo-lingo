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

# echo-lingo

AI English speaking partner for Vietnamese learners — a microservices monorepo (NestJS + Python FastAPI).

> Work in progress. The one-command Docker start (`docker compose up`) arrives with feature 001
> phase 3; until then use the local development commands below.

## Repository layout

| Path                      | What                                                              | Default port |
| ------------------------- | ----------------------------------------------------------------- | ------------ |
| `packages/contracts`      | Shared zod schemas and types (`@echo-lingo/contracts`)            | —            |
| `packages/nest-common`    | Shared NestJS module: health, config (`@echo-lingo/nest-common`)  | —            |
| `packages/py-common`      | Shared FastAPI helpers for Python services                        | —            |
| `apps/api-gateway`        | NestJS — public entry point                                       | 4000         |
| `apps/user-svc`           | NestJS — accounts and profiles                                    | 4001         |
| `apps/conversation-svc`   | NestJS — conversations and AI orchestration                       | 4002         |
| `apps/media-svc`          | NestJS — video and image search                                   | 4003         |
| `apps/speech-svc`         | FastAPI — speech-to-text, text-to-speech                          | 8001         |
| `apps/pronunciation-svc`  | FastAPI — pronunciation scoring                                   | 8002         |

## Prerequisites

- Node.js 24 (see `.nvmrc`) with npm
- Python 3.12 and [uv](https://docs.astral.sh/uv/)

## Local development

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

Run a service (each listens on its default port, override with `PORT`):

```powershell
npm start --workspace=user-svc            # NestJS services: api-gateway, user-svc, conversation-svc, media-svc
.venv\Scripts\speech-svc                  # Python services: speech-svc, pronunciation-svc
curl.exe http://localhost:4001/health
```

## Quality checks

```powershell
npm run lint          # ESLint + Prettier
npm run typecheck
npm test              # Vitest (contracts) + Jest (NestJS)
uv run pytest         # Python tests
uvx ruff check .      # Python lint
```

## License

AGPL-3.0-or-later.

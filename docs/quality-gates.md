# Quality gates

Every change passes the same checks twice: on your machine before the commit exists, and on
GitHub after every push and pull request (US6, FR-015/FR-016).

## Before a commit (git hooks)

Installed automatically by `npm install` (the `prepare` script runs husky).

| Hook | Runs | Blocks the commit when |
| --- | --- | --- |
| `pre-commit` | lint-staged on the staged files: `secretlint` on every file; `eslint --fix` + `prettier --write` on JS/TS; `prettier` on JSON/YAML/CSS; `ruff check --fix` + `ruff format` on Python | a secret is found (API key, token, private key, password in a connection string…) or a lint error cannot be fixed |
| `commit-msg` | `commitlint` (Conventional Commits, `commitlint.config.mjs`) | the message is not `type(scope): subject`, e.g. `bad message` |

Fake credentials that a test needs on purpose carry a `secretlint-disable-next-line` comment
with the reason; placeholders in `.env.example` use `change-me-…`. Never bypass the hooks with
`--no-verify`.

The hooks themselves are tested by `scripts/hooks.test.mjs` (part of `npm test`): in a temporary
repository they must reject a staged GitHub token and the message `bad message`.

## After a push (GitHub Actions, `.github/workflows/ci.yml`)

Runs on every push and pull request; a newer push to the same branch cancels the older run.

| Job | What it proves |
| --- | --- |
| `node` | `npm run build`, `lint`, `typecheck`, `npm test` (Vitest, Jest unit + e2e, node:test incl. the hook test) and the Playwright smoke test of the web `/status` page |
| `python` | `ruff check`, `ruff format --check`, `pytest` |
| `contracts` | `npm run contracts:gen` leaves the committed OpenAPI types unchanged; the shared fixtures pass in TypeScript and in Python (pydantic + generated JSON Schema, nothing skipped) |
| `docker` | every image builds; the stack starts healthy with only ports 3000/4000 published (`smoke-compose`); bad settings stop services with exit code 1 (`smoke-config`); an event rejected by a consumer ends in `english.events.dead` (`messaging.int-spec.ts`) |
| `secrets` | gitleaks finds no secret in the whole git history (`.gitleaks.toml`: default rules; `.env.example` and test files allow-listed) |

Target: all five jobs green within 15 minutes (SC-006).

## Runs

- All CI runs: https://github.com/ThienNguyen1992/echo-lingo/actions/workflows/ci.yml
- Runs of the branch that introduced the gates:
  https://github.com/ThienNguyen1992/echo-lingo/actions/workflows/ci.yml?query=branch%3Afeature-01-platform-foundation-phase-08-user-story-6

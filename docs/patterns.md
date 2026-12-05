# Pattern register

Design patterns applied on purpose (constitution Principle IV): each entry says why, where, and
names the pattern in a code comment at that place. Patterns are added only when a real problem
asks for them.

| Pattern | Where | Problem it solves |
| --- | --- | --- |
| [Facade](https://refactoring.guru/design-patterns/facade) | `packages/nest-common/src/common.module.ts` — `CommonModule.forRoot({ service, envSchema, healthIndicators })` | Every Nest service needs the same cross-cutting setup (validated settings, request id in CLS, JSON logger, uniform error filter, `/health` with dependency checks, outbound HTTP client). One import hides seven modules and their wiring; services stay small and a new concern is added in one place. |
| [Facade](https://refactoring.guru/design-patterns/facade) / API Gateway | `apps/api-gateway/src/routing/proxy.module.ts` + `routes.ts` | The browser must see one entry point while the backend is six services. The gateway hides service addresses and paths behind `/api/*`, strips the client's `x-user-id`, forwards `x-request-id` and turns upstream failures into the uniform error body. |
| [Decorator](https://refactoring.guru/design-patterns/decorator) | `packages/nest-common/src/http/` — `FetchHttpClient` wrapped by `TimeoutHttpClient` → `RetryingHttpClient` → `CorrelatingHttpClient` (`createHttpClient`) | Service-to-service calls need a deadline, bounded retries for idempotent requests and the request id — independently testable and combinable. Each behaviour is a class implementing the same `HttpClient` interface around another one; the gateway's health check reuses the chain without retries. |

## How to add one

1. Name the problem first (a change that is hard, duplicated or fragile) — not the pattern.
2. Put a comment `<Pattern> pattern (https://refactoring.guru/design-patterns/<pattern>): …` at
   the class or module that applies it.
3. Add a row here with the file path and the problem.
4. If the choice was between real alternatives, record it as an ADR (`docs/adr/`).

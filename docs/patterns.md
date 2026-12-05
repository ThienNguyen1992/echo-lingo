# Pattern register

Design patterns applied on purpose (constitution Principle IV): each entry says why, where, and
names the pattern in a code comment at that place. Patterns are added only when a real problem
asks for them.

| Pattern | Where | Problem it solves |
| --- | --- | --- |
| [Facade](https://refactoring.guru/design-patterns/facade) | `packages/nest-common/src/common.module.ts` — `CommonModule.forRoot({ service, envSchema, healthIndicators })` | Every Nest service needs the same cross-cutting setup (validated settings, request id in CLS, JSON logger, uniform error filter, `/health` with dependency checks, outbound HTTP client). One import hides seven modules and their wiring; services stay small and a new concern is added in one place. |
| [Facade](https://refactoring.guru/design-patterns/facade) / API Gateway | `apps/api-gateway/src/routing/proxy.module.ts` + `routes.ts` | The browser must see one entry point while the backend is six services. The gateway hides service addresses and paths behind `/api/*`, strips the client's `x-user-id`, forwards `x-request-id` and turns upstream failures into the uniform error body. |
| [Decorator](https://refactoring.guru/design-patterns/decorator) | `packages/nest-common/src/http/` — `FetchHttpClient` wrapped by `TimeoutHttpClient` → `RetryingHttpClient` → `CorrelatingHttpClient` (`createHttpClient`) | Service-to-service calls need a deadline, bounded retries for idempotent requests and the request id — independently testable and combinable. Each behaviour is a class implementing the same `HttpClient` interface around another one; the gateway's health check reuses the chain without retries. |
| [Strategy](https://refactoring.guru/design-patterns/strategy) | `apps/user-svc/src/auth/password-hasher.ts` — `PasswordHasher`, production `Argon2PasswordHasher` | The hashing algorithm and its cost must be swappable (stronger settings later, a cheap one in tests) without touching sign-up, sign-in or the demo seeder. Services depend on the abstract port only; the Nest module picks the implementation. |
| [Strategy](https://refactoring.guru/design-patterns/strategy) | `apps/user-svc/src/auth/google/external-identity-provider.ts` — `ExternalIdentityProvider` | "Sign in with an outside account" is one flow (authorize → callback → verified identity) whatever the provider. The controller and the safe-merge rules (ADR-0009) use the interface; adding another provider is one class, and tests replace Google with a mock issuer. |
| [Adapter](https://refactoring.guru/design-patterns/adapter) | `apps/user-svc/src/auth/google/google-oidc.provider.ts` — `GoogleOidcProvider` | `openid-client` speaks OIDC (discovery, PKCE, token endpoint, library errors); the app needs `ExternalIdentity` and the error codes of contracts/auth-api.md. The adapter translates both ways and keeps library types out of the services. |
| [Repository](https://martinfowler.com/eaaCatalog/repository.html) + [Adapter](https://refactoring.guru/design-patterns/adapter) | `apps/user-svc/src/persistence/*.repository.ts` — `UserRepository`, `ProfileRepository`, `RefreshTokenRepository`, `IdentityRepository` with their `Prisma*` adapters | Services must load and store accounts without knowing Prisma or SQL, so HTTP tests run on in-memory fakes and rules like "rotate only an active token" or "link in one transaction" live in one place. The abstract classes are the Nest DI tokens; the Prisma classes adapt them to `user_db` and are tested on PostgreSQL. |
| [Value Object](https://martinfowler.com/bliki/ValueObject.html) | `apps/user-svc/src/domain/email.ts` — `Email`; `apps/user-svc/src/domain/cefr-level.ts` — `CefrLevel` (shared instances, Flyweight) | An email must be normalised once (trim, lower-case) so `An@Example.com ` and `an@example.com` are the same account everywhere; a CEFR level is ordered (A1 < … < C2). Immutable objects built only through `parse`, compared by value, carry those rules instead of loose strings. |

## How to add one

1. Name the problem first (a change that is hard, duplicated or fragile) — not the pattern.
2. Put a comment `<Pattern> pattern (https://refactoring.guru/design-patterns/<pattern>): …` at
   the class or module that applies it.
3. Add a row here with the file path and the problem.
4. If the choice was between real alternatives, record it as an ADR (`docs/adr/`).

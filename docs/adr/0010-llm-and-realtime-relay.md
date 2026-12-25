# ADR-0010: Gemini behind `LlmProvider`, an SSE + Socket.IO relay, and a transactional outbox

- **Status**: accepted
- **Date**: 2026-12-08
- **Related**: SD-04, SD-08, SD-09, SD-10, SD-17; feature `003-text-conversation` (FR-005, FR-015,
  FR-016, FR-018–FR-020, FR-026, SC-003, SC-009), research R1, R2, R4, R5, R10, tasks T078

## Context (Bối cảnh)

Free talk needs three things that are easy to get wrong together:

- **A model we can swap and fake.** The partner is a language model (Gemini, SD-17). CI and laptops
  without a key must still run the whole stack, and a model outage must not break the screen
  (FR-016, FR-017).
- **Replies that appear while they are written, and can be stopped** (FR-015, SC-003), through one
  public entry point (the gateway), with two tabs of the same conversation staying in step and a
  connection that survives drops (FR-026).
- **An "ended" event that is neither lost nor sent twice** (FR-019, SC-009), even when RabbitMQ is
  down at the moment the learner ends the conversation.

One developer, one `conversation-svc` instance in the demo (SD-33), a laptop-only demo.

## Decision (Quyết định)

**Model behind an interface** — `LlmProvider.streamChat(request, signal)` yields text pieces and a
final `done`; failures are `LlmError{kind}`. `GeminiProvider` (Adapter over `@google/genai`) and
`FakeLlmProvider` (scripted, deterministic) are chosen by `LLM_PROVIDER` at start-up (Factory
Method); `ResilientLlmProvider` (Decorator) adds a 15 s first-piece timeout, 2 retries before the first piece
and a circuit breaker (opossum). `.env.example` ships `LLM_PROVIDER=fake`.

**Realtime relay** — the browser speaks Socket.IO to the gateway's `/conversation` namespace; the
gateway calls `POST /sessions/:id/turns` on conversation-svc, which answers with Server-Sent
Events (`delta`, `done`, `error`), and re-emits each event to the room `session:<id>`.
Stop = the gateway aborts its `fetch`; conversation-svc turns the closed request into an
`AbortSignal` that the pipeline and the provider honour, and stores what was said as a `stopped`
message. The same abort serves End, a socket that goes away mid-reply, and timeouts. Ping 3 s +
timeout 2 s makes a silent drop visible within 5 s; the token is checked on every socket event.

**Transactional outbox** — ending a session changes the row and inserts a `session.ended` envelope
into `outbox_events` in one transaction; `OutboxRelay` publishes pending rows through nest-common's
`EventPublisher` and marks them sent, retrying while the broker is down. Ending twice returns the
same summary and inserts nothing.

## Alternatives considered (Phương án khác)

| Option | Pros | Cons | Why not |
| --- | --- | --- | --- |
| Socket straight to conversation-svc | One hop fewer | A second public entry point; auth and limits twice | Breaks "one entry point" (Principle I) |
| REST + SSE from the browser through the HTTP proxy | No Socket.IO | No rooms (two tabs), proxy buffering, no clean cancel/reconnect | FR-026 and two-tab sync are harder |
| Redis pub/sub between services | Scales out | A new moving part and hop, harder to trace | One instance in the demo; YAGNI |
| Vercel AI SDK / LangChain | Ready-made streaming and tools | Another abstraction over the same SDK, heavy | Our interface is ten lines and fakeable |
| Publish `session.ended` right after commit | Simple | Lost when the broker is down | Violates SC-009 |
| Separate `POST …/cancel` endpoint | Explicit | A turn registry shared between requests | Abort already works and is one mechanism |

## Consequences (Hệ quả)

- **Easier**: tests and CI run without a key or a broker; Stop, End, disconnect and timeout share one
  abort path; a new mode or model is one class.
- **Harder**: three hops (browser → gateway → conversation-svc) to trace — the request id travels
  through all of them; the gateway and conversation-svc each guard "one reply at a time" (R3).
- **Limits**: the in-process active-turn map and the relay assume one conversation-svc instance;
  scaling out needs the lock in Redis and a claim on outbox rows (`SELECT … FOR UPDATE SKIP LOCKED`).
- **We would notice it was wrong if** time to first words (SC-002) cannot be met through the extra
  hop, or the outbox backlog grows while the broker is healthy.

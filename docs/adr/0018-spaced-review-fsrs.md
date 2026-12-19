# ADR-0018: Spaced review in user-svc with session.review_items_ready, FSRS port, browser answer check, reps lock, and soft remove

- **Status:** Accepted
- **Date:** 2026-12-20
- **Related:** Feature 011 (`011-vocab-review-fsrs`), T023, [ADR-0017](0017-two-call-report-and-review-items.md)

## Context (Bối cảnh)

Feature 010 prepared deterministic `reviewItems` (with 16-hex `itemKey` hashes covering grammar/wording/pronunciation mistakes, vocabulary words, and good partner phrases) inside `session_reports` while deferring RabbitMQ emission until a real consumer existed ([ADR-0017](0017-two-call-report-and-review-items.md)). Feature `011-vocab-review-fsrs` turns those items into learner flashcards automatically (FR-001), schedules repetitions at 90% target retention using the FSRS algorithm (FR-005), caps daily new cards at 20 in Vietnam time without capping due cards (FR-006, FR-008), checks typed recall locally without storing typed text (FR-007, FR-009, FR-017), prevents double-rating from stale tabs (FR-011), and ensures removed cards never return (FR-004).

## Decision (Quyết định)

1. **`review` module inside `user-svc` (`review_cards`, `review_logs`):**
   - `user-svc` already owns learner profiles, `processed_events`, and conversation/pronunciation progress consumers (`research.md` R1). Adding `apps/user-svc/src/review/` with migration `0006_review_cards` respects service ownership (Constitution Principle I) without standing up another microservice or database.
   - `conversation-svc` never reads or writes review tables; the API gateway adds `{ prefix: '/api/review', service: 'user-svc', upstreamPath: '/review' }`, and `ReviewController` reads `userId` exclusively from `@CurrentUserId()` (returning `404` for any other learner's card, FR-016).

2. **Dedicated `session.review_items_ready` event through transactional outbox:**
   - When a `ready` report has `reviewItems.length > 0` (including after a successful report retry, never for `short` or `unavailable`), `ReportWorker` enqueues `session.review_items_ready` alongside `session.report_ready` in the same `saveAndEnqueue` database transaction (`research.md` R2, FR-018).
   - `ReviewItemsConsumer` subscribes on durable queue `user-svc.session.review_items_ready` with dead-letter routing (`english.events.dlx`), validates envelopes against `@echo-lingo/contracts`, marks `eventId` in `processed_events`, and inserts cards using unique `(user_id, item_key)` (`skipDuplicates: true`) inside one transaction (`FR-003`). Same items from later sessions never reset card progress or recreate soft-removed cards.

3. **`ts-fsrs` wrapped behind `ReviewScheduler` port:**
   - `ReviewScheduler` defines the Strategy port (`schedule(card, rating, now)`), implemented by `FsrsScheduler` wrapping exact `ts-fsrs@6.0.1` (`request_retention: 0.9`, `enable_fuzz: false`) and `FakeReviewScheduler` for deterministic unit/e2e tests (`research.md` R3, FR-005, SC-004).
   - All 9 fields present on the installed `ts-fsrs@6.0.1` `Card` type (`state`, `due`, `stability`, `difficulty`, `scheduled_days`, `learning_steps`, `reps`, `lapses`, `last_review`) are persisted; `elapsed_days` (removed in `ts-fsrs@6.0.1`) is omitted rather than storing a fabricated value.

4. **Browser-side answer checking (typed text never sent):**
   - `apps/web/src/lib/review/recall.ts` (zero imports, tested standalone) maps card kinds/groups to front cue and expected target (`research.md` R4) and matches normalized text (case-folding, collapsed whitespace, straight quotes, trimmed end punctuation; no fuzzy match, FR-009). Pronunciation cards (`group = 'pronunciation'`) disable typing and link to `/pronunciation?text=...` (FR-010).
   - `POST /api/review/cards/:id/rating` receives only `{ rating, expectedReps, matched? }`; learner-typed text never leaves the browser or enters logs (`FR-017`, `SC-006`).

5. **Optimistic concurrency with `reps` as row version + `FOR UPDATE`:**
   - `ReviewCard.reps` serves as the monotonic row version (`research.md` R7). `PrismaReviewCardRepository.applyRating` locks the active row (`SELECT ... FOR UPDATE`), verifies `row.reps === expectedReps` inside the transaction, and returns `409 CARD_CHANGED` (with non-text current `{ id, state, reps, due }` metadata) if modified concurrently (`FR-011`).

6. **Soft remove via `removed_at`:**
   - `DELETE /api/review/cards/:id` sets `removed_at` once (idempotent `204` for the owner, `404` for strangers) while retaining the `(user_id, item_key)` row so subsequent sessions skip recreating unwanted cards (`research.md` R9, `FR-004`). Every summary, queue, and rating query excludes `removed_at IS NOT NULL`.

## Alternatives considered (Phương án khác)

| Option | Pros | Cons | Why not |
| --- | --- | --- | --- |
| Separate `review-svc` or storing cards in `conversation-svc` | Dedicated service or next to reports | Extra deploy/DB, or leaks learner progress state & daily limits into `conversation-svc` | `user-svc` already owns learner state (`research.md` R1, YAGNI) |
| Pull items via REST on `session.report_ready`, or embed items in `session.report_ready` | Avoids adding an event | Synchronous reverse dependency when `conversation-svc` restarts, or pushes 40 items to gateway WebSocket notices | Clean async domain boundary via `session.review_items_ready` (`research.md` R2) |
| Hand-written FSRS or SM-2 formula | Zero npm dependency | Error-prone scheduling math; violates project requirement to use FSRS | Pinned `ts-fsrs@6.0.1` behind Adapter/Strategy port matches library exactly (`SC-004`, `research.md` R3) |
| Check typed answers on the server | Thin client | Forces typed recall text over HTTP and risks logging or persistence leaks | Client-side pure `recall.ts` satisfies `FR-017` and `SC-006` (`research.md` R5) |
| Hard-delete removed cards | Smaller table | Destroys `(user_id, item_key)` uniqueness so later reports recreate removed items | Soft remove via `removed_at` enforces `FR-004` (`research.md` R9) |

## Consequences (Hệ quả)

- **Determinism & testability:** Disabling `enable_fuzz` and hiding `ts-fsrs` behind `ReviewScheduler` keeps scheduling reproducible in tests (`SC-004`) and allows enabling fuzz later without schema changes.
- **Privacy & home-page isolation:** Typed answers never cross the network or reach logs (`SC-006`), and failures in `/api/review/summary` cause the dashboard card and sidebar badge to hide quietly without blocking home-page loading (`FR-019`, `SC-007`).
- **Pre-feature reports:** Conversations completed before feature 011 do not backfill cards automatically (`spec.md` Assumptions).

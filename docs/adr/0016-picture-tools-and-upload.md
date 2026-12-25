# ADR-0016: Picture tools, two-provider search, internal content proxy, and ephemeral upload memory

- **Status:** Accepted
- **Date:** 2026-12-17
- **Related:** Feature 007 (`007-image-discussion`), [ADR-0015](0015-video-tools.md)

## Context (Bối cảnh)

EchoLingo lets the AI partner show real stock photos in conversation (on request in Free talk / Topic talk, or step-by-step in guided Image talk) and lets learners share a photo of their own for the partner to look at and discuss.

We needed to keep provider API keys off the browser, ensure upstream usage stays within provider limits, avoid repeating photos already shown in a session, prevent a learner from reaching internal media-search routes, and avoid storing private photos or EXIF/GPS metadata on disk, in object storage, or in Postgres.

## Decision (Quyết định)

1. **The `show_image` tool (`ShowImageTool`):**
   - `conversation-svc` registers `ShowImageTool` (extending `ConversationTool`, matching ADR-0015's `SuggestVideosTool` contract).
   - The LLM chooses whether the learner asked for pictures (or another picture) and proposes short English subjects; the server controls cooldowns, card caps (1–3 cards per reply), `"another"` subject reuse from `latestWithStock`, and deduplication against `MessageImageRepository.seenOfSession`.
   - In `ImageTalkMode` (`ConversationModeStrategy`), the server tracks the guided step (`describe` -> `relate` -> `opinion` -> `closing`) and opens the session with `OpeningPictureFinder` so UI step indicator and partner prompt stay aligned.
   - Stock attribution (`unsplash` / `pexels`, photographer credit, links) is emitted over SSE/WebSocket as `reply:images` and saved under `message_images`, while provider usage reporting (`reportUse`) runs fire-and-forget only after Unsplash cards are actually emitted.

2. **Two stock photo services with resilient decorator chain (`media-svc`):**
   - `FallbackImageSearcher` queries `UnsplashImageSearcher` first and falls back to `PexelsImageSearcher` on provider failure or quota exhaustion.
   - Both providers are wrapped with `ResilientImageSearcher` (timeout + circuit breaker via shared `ResilientCall`), `BudgetedImageSearcher` (hourly/daily provider budget tracking), `CachedImageSearcher` (24-hour Redis cache keyed by normalized subject via `MediaStore`), and `LearnerLimitedImageSearcher` (20 upstream searches/hour per learner; cache hits do not consume learner quota).
   - `ImagesService` acts as a facade exposing `/images/search`, `/images/content`, `/images/report`, and `/images/usage`.

3. **Internal proxy and gateway blocking:**
   - External stock-image fetches (`HttpImageFetcher` behind `ImagesService.content`) run strictly inside `media-svc`, validating allowlisted image hosts and byte limits.
   - `conversation-svc` (`HttpImageFinder` -> `PictureLoader`) downloads re-usable image bytes internally so URLs are verified once and the model receives raw inline image data without touching external hosts directly.
   - `api-gateway` explicitly blocks `/api/media/images/search`, `/api/media/images/content`, `/api/media/images/report`, and `/api/media/images/usage` for browser clients (`404` when authenticated, `401` when unauthenticated).

4. **Upload validation and metadata stripping (`sharp`):**
   - `ImageUploadValidator` inspects the uploaded buffer's actual decoded pixels via `sharp` (ignoring file extensions), accepts only JPEG/PNG/WebP within byte limits, resizes to at most 1,568 px on the longest side, and re-encodes without calling `.withMetadata()`.
   - Re-encoding drops EXIF, GPS coordinates, camera tags, and the original buffer before `PictureMemory` or the LLM provider ever sees it.
   - `AcceptUploadStep` handles `POST /sessions/:id/turns/image` early in the turn pipeline; Postgres stores only a bare `{ kind: 'upload' }` row (`kept: false` on the wire) with zero bytes, URLs, or location fields.

5. **Process-local ephemeral `PictureMemory` (single-instance limit):**
   - `PictureMemory` (`InMemoryPictureMemory`) keeps re-encoded photo bytes strictly in `conversation-svc` RAM, bounded by a ≤ 2-hour TTL, total byte cap, per-session cap (3 pictures), and a periodic unref'd sweep timer.
   - **Single-instance limit:** Because `InMemoryPictureMemory` lives inside one `conversation-svc` Node process and nothing is persisted to Postgres, Redis, or MinIO, multi-instance horizontal scaling without sticky session routing (or a shared ephemeral store) would cause follow-up turns routed to another replica to miss cached upload bytes. When bytes have expired or are absent, `PictureLoader` marks pictures incomplete and instructs the partner to acknowledge gracefully without fabricating visual details.

## Alternatives considered (Phương án khác)

- **Store learner uploads in MinIO or Redis:** Rejected for privacy simplicity and zero-retention guarantees (FR-026); storing bytes in Redis or object storage increases persistence surface even with TTLs and requires cross-service cleanup.
- **Let the browser upload straight to `conversation-svc` or search Unsplash/Pexels via `api-gateway`:** Rejected because API keys, rate limits, host allowlists, and `sharp` sanitization belong on trusted backend services behind the gateway.

## Consequences (Hệ quả)

- Zero upstream API keys reach the frontend; repeated subjects cost 0 upstream searches within 24 hours.
- EXIF/GPS tags cannot leak to AI providers or be persisted in Postgres.
- Scaling `conversation-svc` beyond 1 replica later will require either session-sticky routing at the gateway or migrating `PictureMemory` to an encrypted ephemeral store with matching privacy guarantees.

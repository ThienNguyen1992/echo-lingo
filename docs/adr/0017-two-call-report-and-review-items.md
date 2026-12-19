# ADR-0017: Two-call post-session report, deterministic counts, reference-only grounding, and no review-item event

- **Status:** Accepted
- **Date:** 2026-12-19
- **Related:** Feature 010 (`010-session-feedback`), T068, [ADR-0014](0014-correction-analysis.md)

## Context (Bối cảnh)

EchoLingo builds an asynchronous post-session report when a conversation ends (feature `010-session-feedback`). Beyond the Phase 1 summary, mistakes, vocabulary, speaking measures, and transcript, the report must include a teacher-style "to review" table (Pronunciation, Grammar, Vocabulary, Expression), good phrases heard from the partner, short listening and speak-again exercises built from the session, goal evaluation for learner-made topics, bounded retries via a "Try again" button, and a stable hand-off format for feature 011 (spaced review).

We needed to prevent the LLM from fabricating quotes or disagreeing with the mistake list below the table (SC-002, SC-008), keep exercise failures from failing the core report (`research.md` R1), avoid double-counting sessions in `user-svc` on retry (FR-025, FR-031), avoid adding an unconsumed RabbitMQ event before feature 011 exists (FR-023), and never retain learner exercise answers (FR-022).

## Decision (Quyết định)

1. **Two structured model calls (`report-analysis` v2 and `report-practice` v1):**
   - `SessionReportBuilder` (`apps/conversation-svc/src/reports/session-report.builder.ts`) runs `TranscriptAnalyzer` (`report-analysis` v2) first for `summary`, `corrections` (with `category`), `vocabulary`, and `goodPhrases`.
   - `PracticeGenerator` (`report-practice` v1) runs second for `listening`, `speakAgain`, and `goalResults` (skipped for `short` reports with fewer than 3 learner turns).
   - `PracticeGenerator.generate` catches model/schema failures and degrades to `practice: null` and `goalResults: null` so the core report still saves as `ready` (`research.md` R1).

2. **Reference-only turn grounding (`P1`, `L2`) against stored transcripts:**
   - In `PracticeGenerator`, partner and learner turns are numbered with short references (`P1`..`P20`, `L1`..`L40`).
   - The model returns `ref` for listening items and `evidenceRef` for reached goals; `checkListening` and `checkGoals` resolve those references against the stored `messages` and copy `sentence` / `evidence` in code. Unknown refs or non-learner goal evidence are dropped or downgraded to `reached: false` with a Vietnamese hint (SC-002, SC-008).
   - Similarly, `TranscriptAnalyzer.keepRealPhrases` drops any `goodPhrases` entry not found in normalized partner turns or already used by the learner, and `PracticeGenerator.checkSpeakAgain` keeps only `targetPhrases` found in the report's `corrections[].corrected` or `vocabulary[].phrase`.

3. **Code-computed "to review" table from `reviewItems`:**
   - `buildReviewItems` (`apps/conversation-svc/src/reports/review-items.ts`) maps mistakes, vocabulary, and good phrases into `reviewItems`.
   - `reviewTable` and `pointsToPractise` (`apps/conversation-svc/src/reports/review-table.ts`) count only `reviewItems` of `kind === 'mistake'` by `group` (`pronunciation`, `grammar`, `vocabulary`, `expression`), never trusting an LLM-supplied count (FR-004).

4. **No-event rule for `reviewItems` hand-off to feature 011:**
   - Each `ReviewItem` carries a deterministic `itemKey`: the first 16 hex characters of `SHA-256` over `${kind}:${normaliseText(text)}` (`itemKey` in `review-items.ts`).
   - `conversation-svc` stores `reviewItems` inside `session_reports` and **publishes no RabbitMQ event** for them because feature 011's spaced-review queue is out of scope and has no consumer yet. Feature 011 can later import items idempotently by `itemKey`.

5. **Dedicated `session.report_requested` event for retries:**
   - When retries in `ReportWorker` (`apps/conversation-svc/src/reports/report.worker.ts`) are exhausted, the report becomes `unavailable` (with `failure_kind`) and the message still dead-letters to `english.events.dead`.
   - `POST /api/sessions/:id/report/retry` resets `unavailable` → `pending` (at most 3 times, checked via `retry_count`) and enqueues `session.report_requested` (`REPORT_RETRY_QUEUE`) through the transactional outbox instead of re-emitting `session.ended`, preventing `user-svc` from counting the session a second time in daily progress (FR-025, FR-031).

6. **Ephemeral exercise answers (never persisted):**
   - Listening options are checked client-side against `correctIndex` (`apps/web/src/lib/report/exercise.ts`), and typed speak-again answers are matched locally against `targetPhrases`; spoken speak-again answers reuse the existing pronunciation scoring endpoint without storing report-exercise submissions. No database table or column exists for learner exercise answers (FR-022).

## Alternatives considered (Phương án khác)

| Option | Pros | Cons | Why not |
| --- | --- | --- | --- |
| Single large structured call (`report-analysis` + exercises + goals) | One round trip per report | Larger schema increases invalid-JSON retries; one exercise failure loses the core report | Violates the resilience goal; two smaller calls isolate failure (`research.md` R1) |
| Three separate calls (analysis, listening, speak-again/goals) | Smallest individual prompts | Extra round trips and latency per session with minimal gain | Higher latency toward 60 s target (SC-001) |
| Let the LLM emit sentence text and table counts directly | Simpler post-processing | LLM can misquote partner/learner turns or return table counts that disagree with the mistake list | Breaks SC-002 / SC-008 grounding guarantees (`research.md` R2, R4, R6) |
| Publish `review.items_ready` event now for feature 011 | Push-based integration ready early | No consumer exists yet; dead/unconsumed queue would violate project event rules | Deferred until feature 011 exists; `itemKey` + stored `reviewItems` suffice (`research.md` R8) |
| Re-publish `session.ended` on report retry | Reuses existing `REPORT_QUEUE` | `user-svc` consumes `session.ended` for progress and would double-count sessions under a new `eventId` | Corrupts streak/session counts (`research.md` R7) |
| Store listening/speak-again answers in Postgres | Cross-device exercise history | Extra schema and retention surface for throwaway practice checks | Explicitly out of scope and disallowed (clarified 2026-12-19, FR-022) |

## Consequences (Hệ quả)

- **Cost and latency:** Every full report (`ready`) makes **two structured LLM calls** instead of one (raising per-session model cost by roughly a third per `research.md` R10); `short` reports (< 3 learner turns) still make zero LLM calls.
- **Resilience:** Practice or goal failures never block a report from becoming `ready`, and retrying a failed report never mutates `user-svc` session counts or creates duplicate reports.
- **Consistency and grounding:** `pointsToPractise` always equals the sum of the four `reviewTable` groups, and listening/goal quotes are guaranteed to come from stored session turns.
- **Future integration:** Feature 011 will either pull `reviewItems` via REST or introduce its own consumer/event later without migrating `session_reports`.

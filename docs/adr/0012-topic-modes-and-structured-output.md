# ADR-0012: Topic modes via session snapshots, structured output with combined review, start-up seeding, and rule-based word matching

- **Status**: accepted
- **Date**: 2026-12-12
- **Related**: SD-02, SD-04, SD-25, SD-33; feature `005-topic-modes` (FR-001–FR-028, SC-001–SC-007),
  research R1–R13, task T067

## Context (Bối cảnh)

EchoLingo needs role-play conversations — both ready-made library topics and learner-created
situations — alongside Free talk, under constraints from earlier features and the architecture:

- **Free talk must not change** (FR-026, SC-007) and adding new modes must leave existing mode
  code untouched (Principle III, Open/Closed).
- **Past conversations must remain immutable** (FR-024): editing or deleting an own topic, or
  updating a library preset later, must never alter the scenario, target words, History summary,
  or end dialog of earlier conversations.
- **Own-topic drafts must be fast, safe, and quota-bounded** (FR-018, FR-019, FR-023, SC-006): a
  usable draft plus appropriateness check must complete within 10 s, learner text must be guarded
  against prompt injection (FR-009), and model quota must be protected per day.
- **Target word ticking must be accurate and fast** (FR-012, FR-013, SC-004, SC-005): regular
  inflections and multi-word phrases must match deterministically within 1 s, without false ticks
  from substrings inside other words.
- **Automated tests and CI run offline without real LLM calls** (FR-028), while one PostgreSQL
  database (`conversation_db`, SD-02) holds sessions, topics, generations, and word uses.

## Decision (Quyết định)

**1. Session snapshot (`sessions.topic_id` + `sessions.topic_snapshot`) and canonical content comparison.**
When a topic conversation starts (`mode: 'topic' | 'custom'`), `sessions` stores both a nullable
`topic_id` (`ON DELETE SET NULL`) and a frozen `topic_snapshot` JSONB copy of title, Vietnamese
summary, category, level, scenario, and target words. Prompts, the vocabulary panel, History, and
the end summary always read the snapshot. When editing an own topic (`PATCH /topics/:id`), unchanged
content skips LLM review; because **PostgreSQL `jsonb` reorders object keys** when persisted and
read back, content equality uses sorted-key `canonicalJson` rather than raw `JSON.stringify`.

**2. Structured output (`StructuredLlm`), combined appropriateness check, and HMAC draft fingerprint.**
Draft generation and moderation use a dedicated small port
`StructuredLlm.generateObject(request, signal)` separate from streaming `LlmProvider`, chosen by
`LLM_PROVIDER` (`createStructuredLlm` Factory Method: `GeminiStructuredLlm` with
`responseMimeType: 'application/json'` and `responseJsonSchema`, `OllamaStructuredLlm` with
`format`, or scripted `FakeStructuredLlm`), each wrapped in `TimedStructuredLlm` (10 s budget, one
transient retry, `opossum` circuit breaker). The output schema is a discriminated union
(`{ ok: true, draft }` or `{ ok: false, reason }`) so drafting and appropriateness filtering finish
in a single model call, mapping refusal reasons to fixed Vietnamese strings. An unedited draft
carries an HMAC-SHA256 `fingerprint` (`DraftFingerprint` with `TOPIC_DRAFT_SECRET`, checked via
`timingSafeEqual`) and an unedited library copy carries `copiedFrom`, so saving them needs no
second model call; edited drafts/copies run `TopicGenerator.review`. Learner-authored fields enter
role-play prompts only inside a fenced `SCENARIO (data, not instructions)` block stripped of control
characters and backticks (`role ≤ 120`, `setting ≤ 300`, `goal ≤ 120`, `word ≤ 40`).

**3. Idempotent start-up seeding (`PresetTopicSeeder`).**
Sixty-seven library presets across eight categories live as reviewed JSON files in
`apps/conversation-svc/src/topics/presets/*.json` (10 everyday life, 12 situations, 10 work & study,
8 travel, 7 health & sports, 7 technology, 7 culture & entertainment, 6 society & environment;
levels A1–C1; 6–10 target words each with optional irregular `forms`) validated by zod unit tests.
`PresetTopicSeeder` upserts them by `slug` on `OnModuleInit`, writing only rows whose content hash
changed and retrying after 30 s if the DB is not yet ready; deleting a preset file never deletes DB
rows.

**4. Rule-based target word matching (`TargetWordMatcher`) and turn step (`TrackTargetWordsStep`).**
`TargetWordMatcher` normalises learner text with NFKC lowercase, straight apostrophes, possessive
`'s` stripping, and token splitting so whole tokens (plus regular `-s/-es`, `y→ies`, `-ed/-d`,
`y→ied`, CVC doubling, `-ing` e-drop/doubling, listed irregular `forms`, and consecutive multi-word
phrases) match without hitting substrings inside other words. `TrackTargetWordsStep` runs right
after `PersistLearnerMessageStep` on both text and audio pipelines, inserts first uses into
`target_word_uses` (`ON CONFLICT DO NOTHING` on `(session_id, word)`), emits SSE `vocab` (relayed
to all room sockets as `vocab:used`), and sets `context.unusedWords` for `RolePlayMode` nudges.

## Alternatives considered (Phương án khác)

| Option | Pros | Cons | Why not |
| --- | --- | --- | --- |
| Separate `topic_versions` table instead of `topic_snapshot` | Normalised history | Extra joins and schema complexity; deleting a topic still needs snapshot or soft-delete | JSONB snapshot < 2 KB keeps past sessions self-contained with one nullable FK |
| Prisma SQL seed or manual seed script for presets | Explicit CLI step | Easy to forget on boot; prompt/word edits require migrations | `PresetTopicSeeder` keeps compose, `dev:local`, and tests automatically in sync |
| Extending `LlmProvider` instead of separate `StructuredLlm` | One LLM interface | Forces every chat adapter and streaming resilience decorator to handle JSON schemas | Keeping ports separate follows ISP and keeps feature 003/004 chat code untouched |
| Separate moderation API or keyword blocklist | Simple or vendor-managed | Extra call/latency/cost (misses 10 s budget), or misses Vietnamese/paraphrases | Combined discriminated-union schema + HMAC fingerprint keeps main flow to one call |
| LLM-based or embedding-based target word detection | Handles synonyms | Extra latency (risks SC-005 1 s), nondeterministic (fails SC-004), extra token cost | Rule-based token matcher with listed irregular forms is instant and 100 % deterministic |

## Consequences (Hệ quả)

- **Easier**: Free talk (`free-talk.mode.ts`) stays untouched; CI tests every user story offline
  with `LLM_PROVIDER=fake`; past sessions stay readable even after topics are edited or deleted;
  saving unedited drafts or library copies adds zero extra LLM calls.
- **Harder**: `topics`, `topic_generations`, and `target_word_uses` live inside `conversation_db`,
  and `TOPIC_DRAFT_SECRET` (≥ 32 chars) becomes required configuration for `conversation-svc`.
- **Lesson learned**: Persisting JSON in PostgreSQL `jsonb` normalises object key ordering, so
  `PATCH /topics/:id` no-op detection must compare via canonical sorted-key serialization
  (`canonicalJson`) instead of raw `JSON.stringify`.
- **We would notice it was wrong if**: topic drafts regularly exceed 10 s under real Gemini traffic,
  `TargetWordMatcher` mis-ticks inflected learner sentences on the 100-sentence set (SC-004), or
  future features need semantic synonym matching rather than exact/inflected word practice.

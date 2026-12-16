# ADR-0015: The model decides through two tools, a video is searched only after a stored offer, candidates are cached, no new infrastructure

- **Status**: accepted (intent decision on the real model and the real YouTube run still to measure: tasks T004,
  T058, T059, T063)
- **Date**: 2026-12-16
- **Related**: SD-17; feature `006-youtube-suggestion` (FR-001–FR-029, SC-001–SC-010), research R1, R2, R3, R4, R5,
  R9, R11, tasks T016, T023–T028, T050–T054, T058

## Context (Bối cảnh)

When the learner says, or only hints, that they would like to see something, the partner asks first and, after a
yes, shows one to three real YouTube videos as cards the learner can play in place and then talk about. Several
things pull in different directions:

- **Intent must come from meaning.** "Can you show me how sushi is made?" and "I wonder what a sumo match looks
  like" want a video; "I watch YouTube every night" does not (FR-001, FR-002; SC-001: at least 85 % recall and
  90 % precision on 30 labelled sentences). The teacher's brief asks for the model's own function calling.
- **A search costs real quota.** One search is 101 units of a 10,000-unit day. A wrong guess must never spend it
  or open a video nobody asked for (FR-003, SC-002, SC-003).
- **A card must be real.** Never an invented title or link (FR-008, SC-004); the system cannot read captions,
  so it never claims what is inside a video (FR-017).
- **Not slower, not fragile.** The offer sentence is part of the normal reply; the service that talks to YouTube
  can be slow, down or out of quota, and the conversation goes on (FR-024, SC-007).
- **Privacy** (FR-029): the topic the learner asked for and their id are not written to logs.

One developer, a laptop demo, the free tier of a model and of the Data API.

## Decision (Quyết định)

**Two tools, declared on every reply request.** `offer_video(topic)` records "I have just asked whether the
learner would like a video about `topic`"; `suggest_youtube_video()` has no argument and means "the learner agreed
to the video I offered". The model writes the offer sentence itself and calls the first tool in the same reply.
No keyword list, no regular expression and no extra classification call decide intent. Each tool is one class
behind `ConversationTool` (Strategy), registered in `ConversationToolRegistry`; the provider adapter (`GeminiProvider`) turns
them into function declarations and the model's `functionCall` parts back into tool runs.

**"No search without an offer" is enforced by the server, not by the prompt.** The offer is stored on the partner
message (`messages.video_offer_topic`). `suggest_youtube_video` reads the last partner message from the stored
history: no offer there, or an offer that has already been answered, gives the model a refusal result and nothing
leaves the system. A learner message that is not an agreement simply makes no second call, and the next partner
message replaces the "last partner message", so an offer expires by itself, and a topic that was offered and not
taken is not offered again within the last eight messages (`buildVideoState`).

**Cards come only from stored results.** After agreement `VideoFinder` asks media-svc for candidates; the cards
are built from the stored results (identifier, title, channel, duration, thumbnail), never from model text. The
model sees titles and descriptions only inside quoted data blocks (`quoteData`, at most 300 characters each, the
first three videos) and may not state what the video contains. After the learner has watched, a separate follow-up
turn (`ValidateFollowUpStep`, `GenerateFollowUpStep`, `MarkFollowedUpStep`) asks one open question from the title
and description only.

**Candidates are cached by topic, the search is limited.** In media-svc a chain of decorators wraps the YouTube
adapter, outermost first: a 24-hour cache keyed by the normalised topic (`CachedVideoSearcher`, on Redis), a
deadline and circuit breaker (`ResilientVideoSearcher`), and a per-learner hourly budget and a daily unit budget
(`BudgetedVideoSearcher`). The cache sits outside the budget, so a hit is never charged; a failed or empty search
is never cached.
The level (CEFR) picks among the cached candidates at read time (`select-for-level`), so one stored set serves
A1 and B2 differently.

**No new infrastructure and no new broker event.** Redis is already running; the only storage added is one
nullable column on the partner message (the offer) and one table of the cards shown (`message_videos`, so a
reload shows them again); everything is request/response and socket events. The browser never calls
the search: the gateway answers 404 for `/api/media/videos/*` and for the follow-up route, which only
conversation-svc may call. The shared logger masks the `q` query parameter and the `x-user-id` header.

## Alternatives considered (Phương án khác)

| Option | Pros | Cons | Why not |
| --- | --- | --- | --- |
| One tool `suggest_youtube_video(query)`, "ask first" only in the prompt | Simple | A mistake of the model spends quota and opens an unasked video | The rule must hold by construction, not by hope |
| A separate "intent" call before the reply (as in feature 012) | Clean decision, testable alone | Must finish before the reply to write the offer, so every reply is slower; it is not the function calling the brief asks to show | Breaks FR-024 and the brief |
| Keyword rules | Fast, free | Misses implied wishes and Vietnamese; fails on "I watch YouTube every night" | Breaks FR-001 |
| Cache the final cards per learner and level | Fewer reads | Many entries; the level change would need a new search | Cache the candidates, choose at read time |
| A table of offers | Queryable history | A new table and migration for one fact per partner message | A nullable column on the message is enough (only the shown cards need a table) |
| A broker event per search | Fits other events | No consumer exists (constitution Principle II) | Request/response is enough |

## Consequences (Hệ quả)

- **Easier**: a third tool is one class and one registry line; tests and CI run on a fake model with scripted
  calls and a fake searcher, and the whole quota/limit logic is tested without the network; the same topic twice
  costs one search.
- **Harder**: every reply request carries two tool declarations; the quality of the decision depends on the model,
  so SC-001 is measured, not assumed.
- **Limits**: the search allowance (10 per learner per hour, 9,000 units a day) and the 24-hour cache are
  defaults, not tuned on real learners. Language filtering accepts videos with no language field.
- **Measured**: no real-model or real-YouTube number yet. Task T058 (`scripts/eval-video-intent.mjs`, 30
  sentences in `apps/conversation-svc/test/fixtures/video-intent-set.json`) records SC-001, task T059
  (`scripts/measure-videos.mjs`) records SC-005, and task T063 records the real quota use, all in
  `docs/metrics.md` after the owner's runs.

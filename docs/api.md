# API

The browser talks to one address, the API gateway (`http://localhost:4000` in development). This page lists
every route it can call. The request and response bodies are zod schemas in
[`packages/contracts/src`](../packages/contracts/src): the names in the tables below are the exported names
there, and the web client and the services check their data against the same schemas. (`ProgressQuery`,
`LearnerProgress` and `ReviewQueueQuery` are in `user-svc`: `progress.dto.ts` and `review.dto.ts`.)

## Rules for every route

- **Sign-in.** Every route needs `Authorization: Bearer <access token>`, except `/api/health` and
  `/api/auth/*`. The gateway checks the token, removes any `x-user-id` the client sent and sets its own, so a
  service only ever sees the learner of the token.
- **Errors.** Every error is `ErrorResponse`: `{ code, message, requestId, details? }`. `code` is stable and
  made for programs; the web client turns it into Vietnamese text.
- **Limits.** 100 requests a minute for one client (`RATE_LIMIT_PER_MINUTE`) and 30 turns a minute for one
  learner (`CHAT_RATE_LIMIT_PER_MINUTE`); above that the answer is `429 RATE_LIMITED`.
- **Not your data.** An id of another learner answers `404 NOT_FOUND`, the same as an id that does not exist.
- **Request id.** Send `x-request-id` to follow one request through the logs; the answer repeats it.

## Account and profile (`user-svc`)

| Method and path | Body or query | Success | What it does |
| --- | --- | --- | --- |
| `POST /api/auth/register` | `RegisterRequest` | `201 AuthResponse` | Makes an account and signs in |
| `POST /api/auth/login` | `LoginRequest` | `200 AuthResponse` | Signs in |
| `POST /api/auth/refresh` | refresh cookie | `200 AuthResponse` | New access token, new refresh cookie |
| `POST /api/auth/logout` | refresh cookie | `204` | Ends the sign-in |
| `GET /api/auth/google/start` | `returnTo` | redirect | Starts Google sign-in |
| `GET /api/auth/google/callback` | from Google | redirect | Finishes Google sign-in |
| `GET /api/users/me` | | `200 Me` | Profile and settings |
| `PATCH /api/users/me` | `UpdateProfileRequest` | `200 Me` | Changes level, voice, correction mode and so on |
| `DELETE /api/users/me` | `DeleteAccountRequest` | `204` | Deletes the account and all its data |
| `POST /api/users/me/password` | `SetPasswordRequest` | `204` | Sets or changes the password |
| `GET /api/users/me/progress` | `ProgressQuery` | `200 LearnerProgress` | Numbers of the dashboard |
| `GET /api/users/me/pronunciation-progress` | | `200 PronunciationProgress` | Scores over time |
| `GET /api/users/me/pronunciation-sounds` | | `200 PronunciationSounds` | Score of each sound |

## Review cards (`user-svc`)

| Method and path | Body or query | Success | What it does |
| --- | --- | --- | --- |
| `GET /api/review/summary` | | `200 ReviewSummary` | How many cards are due |
| `GET /api/review/queue` | `ReviewQueueQuery` | `200 ReviewQueue` | The cards of the next round |
| `POST /api/review/cards/:id/rating` | `ReviewRatingRequest` | `200 ReviewRatingResponse` | Rates a card; FSRS plans its next day |
| `DELETE /api/review/cards/:id` | | `204` | Removes a card for good |

## Topics (`conversation-svc`)

| Method and path | Body or query | Success | What it does |
| --- | --- | --- | --- |
| `GET /api/topics` | `TopicListQuery` | `200 TopicPage` | The library, by level and category |
| `GET /api/topics/mine` | `page` | `200 TopicPage` | The learner's own topics |
| `GET /api/topics/path` | | `200 LearningPath` | The next topics for the learner's goals and level |
| `GET /api/topics/:id` | | `200 Topic` | One topic |
| `POST /api/topics/drafts` | `CreateTopicDraftRequest` | `200 TopicDraft` | The AI writes a draft from a wish |
| `POST /api/topics/drafts/from-document` | a file (multipart) | `200 DocumentTopicDraft` | The AI writes a draft from a document |
| `POST /api/topics` | `CreateTopicRequest` | `201 Topic` | Saves a topic |
| `PATCH /api/topics/:id` | `CreateTopicRequest` | `200 Topic` | Changes an own topic |
| `DELETE /api/topics/:id` | | `204` | Deletes an own topic |

## Conversations (`conversation-svc`)

| Method and path | Body or query | Success | What it does |
| --- | --- | --- | --- |
| `POST /api/sessions` | `CreateSessionRequest` | `201 SessionDetail` | Starts a conversation: free, topic, own topic or picture |
| `GET /api/sessions` | `page` | `200 SessionPage` | History |
| `GET /api/sessions/:id` | | `200 SessionDetail` | One conversation with its messages |
| `POST /api/sessions/:id/hint` | | `200 ReplyHint` | An idea for what to say |
| `POST /api/sessions/:id/messages/:messageId/word-meaning` | `WordMeaningRequest` | `200 ReportWord` | What a tapped word means in a partner message |
| `POST /api/sessions/:id/saved-words` | `ReportWord` | `204` | Puts that word in the review list |
| `POST /api/sessions/:id/mc/skip-warmup` | | `200 SkipWarmupResult` | Leaves the warm-up |
| `POST /api/sessions/:id/end` | | `200 SessionSummary` | Ends it; the report starts by itself |
| `GET /api/sessions/:id/report` | | `200` report, `202` still being made | The session report |
| `POST /api/sessions/:id/report/retry` | | `202 ReportRetryAccepted` | Makes a failed report again |
| `GET /api/sessions/:id/mistakes` | | `200 MistakeList` | Mistakes of the conversation |
| `POST /api/sessions/:id/mistakes/:mistakeId/dismiss` | | `204` | Hides a wrong correction |
| `GET /api/sessions/:id/messages/:messageId/audio` | | `200` audio | The learner's own recording |
| `GET /api/sessions/:id/messages/:messageId/speech` | | `200` speech | Says a message of the partner again |
| `DELETE /api/recordings` | | `204` | Deletes all recordings |
| `GET /api/weaknesses` | | `200 WeaknessProfile` | Repeated mistakes over the last sessions |
| `GET /api/weaknesses/practice/preview` | | `200 PracticePreview` | What the practice will train |
| `POST /api/weaknesses/practice` | `StartWeaknessPracticeRequest` | `201 SessionDetail` | Starts a practice conversation |
| `GET /api/memories` | | `200 MemoryList` | What the partner remembers about the learner |
| `DELETE /api/memories/:id` | | `204` | Makes it forget one fact |
| `GET /api/ai/activity` | | `200 AiActivity` | The last model calls: model, purpose, result, time; no text and no learner |

The routes that run a turn (`/sessions/:id/turns`, `/turns/audio`, `/turns/image`, `/turns/host`,
`/video-follow-ups`) belong to the gateway's socket relay: from outside they answer `404`. A web page uses the
socket below, where the limit of turns per minute counts.

## Speech and pronunciation

| Method and path | Service | What it does |
| --- | --- | --- |
| `POST /api/speech/tts` | `speech-svc` | Text to speech |
| `GET /api/speech/voices` | `speech-svc` | The voices a learner can choose |
| `GET /api/pronunciation/categories` | `pronunciation-svc` | Groups of sounds |
| `GET /api/pronunciation/sentences` | `pronunciation-svc` | Practice sentences |
| `GET /api/pronunciation/pairs` | `pronunciation-svc` | Pairs for "Hear and choose" |
| `GET /api/pronunciation/sounds` | `pronunciation-svc` | The chart of 45 sounds |
| `POST /api/pronunciation/assess` | `pronunciation-svc` | Scores a recording of a practice sentence |
| `POST /api/pronunciation/assess/custom` | `pronunciation-svc` | Scores a recording of the learner's own sentence |
| `POST /api/pronunciation/assess/endings` | `pronunciation-svc` | The heard text without the -ed and -s endings that were not said |
| `POST /api/pronunciation/assess/grammar` | `pronunciation-svc` | A text as the grammar model would write it: every change it finds possible, and only the ones it is sure of |

FastAPI writes the full OpenAPI description of these two services; it is kept in
[`packages/contracts/generated`](../packages/contracts/generated). Speech-to-text (`/stt`) and text vectors
(`/embeddings`) are internal.

`GET /api/health` answers the state of every service. `media-svc` (video and picture search) is internal: the
gateway answers `404` for `/api/media/videos/*` and `/api/media/images/*`, so nobody can spend the YouTube or
Unsplash allowance without a conversation.

## The conversation socket

Socket.IO, namespace `/conversation` on the gateway, with the access token in the handshake. The schemas are
`ClientPayloads` and `ServerPayloads` in [`socket.ts`](../packages/contracts/src/socket.ts).

| The page sends | Meaning |
| --- | --- |
| `session:join` | Listen to one conversation |
| `turn:text` | A typed message (at most 1,000 characters) |
| `turn:audio` | A recording (at most 10 MB) |
| `image:upload` | A photo, with an optional line of text (jpg, png or webp, at most 5 MB) |
| `turn:cancel` | Stop the reply that is running |
| `mc:advance` | Let the host go on (next stage of the session) |
| `video:watched` | A suggested video was watched |
| `session:end` | End the conversation |

| The gateway sends | Meaning |
| --- | --- |
| `turn:transcript` | What speech-to-text heard |
| `turn:accepted` | The learner's message was stored |
| `turn:repeat` | Not understood, please say it again |
| `reply:delta` | The next piece of the reply text |
| `reply:sentence`, `reply:audio` | One finished sentence, then its sound |
| `reply:videos`, `reply:images` | Video or picture cards |
| `reply:corrections` | Correction cards for the learner's message |
| `vocab:used` | Target words the learner used for the first time |
| `mc:state` | The stage and the time left |
| `reply:done` | The reply is stored (`complete` or `stopped`) |
| `report:ready` | The session report can be opened |
| `session:ended` | The conversation is over |
| `error` | `code` and `message` |

## Events between services

RabbitMQ carries six events (see [architecture.md](architecture.md#events)). Their schemas are in
[`packages/contracts/src/events`](../packages/contracts/src/events).

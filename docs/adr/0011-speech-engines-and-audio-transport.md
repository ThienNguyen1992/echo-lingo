# ADR-0011: faster-whisper and Kokoro behind engine ports, audio as binary over the socket, recordings in MinIO

- **Status**: accepted
- **Date**: 2026-12-11
- **Related**: SD-11, SD-19, SD-20, SD-33; feature `004-voice-conversation` (FR-001–FR-028, SC-001–SC-007),
  research R1–R13, tasks T095

## Context (Bối cảnh)

Voice conversation needs three things that pull in different directions:

- **Speech engines that can be swapped and faked.** Recognition (speech to text) and synthesis (text to
  speech) run real neural models, 500 MB together and slow on a laptop CPU. CI and a laptop without the
  models must still run the whole stack, and a better model later must not touch the conversation code.
- **A first sound within 3 s** (SC-001) after the learner releases the button, with the transcript within
  2 s (SC-002) — so the reply is spoken sentence by sentence while the model is still writing it.
- **Recordings the learner can play and delete** (FR-023–FR-025) that are never logged and that disappear
  after 30 days, without making a turn wait for storage.

One developer, one instance of each service in the demo (SD-33), a laptop-only demo.

## Decision (Quyết định)

**Engines behind ports, in their own service.** `speech-svc` (FastAPI) owns both models:
`SttEngine` (`FasterWhisperEngine`, model `STT_MODEL`, int8 on CPU) and `TtsEngine` (`KokoroEngine`,
Kokoro-82M through `kokoro-onnx`, two American-English voices), each with a `Fake…` twin; `STT_ENGINE` /
`TTS_ENGINE` choose one at start-up (Factory Method). The models are loaded once per process and warmed up
(Singleton); fixed phrases are cached by a Decorator around the synthesiser. conversation-svc sees only
`SpeechClient` (Adapter `HttpSpeechClient`: per-call deadline, circuit breaker; a failed sentence is retried once by `OrderedSynthesis`; `FakeSpeechClient` in
tests). The "not understood" decision (empty text or low confidence) is conversation-svc's.

**Audio over the socket as binary, text first.** The browser records with `MediaRecorder` (Opus in webm, or
the best type the browser has) and sends the clip as one `ArrayBuffer` in `turn:audio` (up to 10 MB, 60 s)
— Socket.IO carries binary natively, so there is no base64 inflation on the way up. The gateway forwards it
as multipart to `POST /sessions/:id/turns/audio`. The reply streams back as the same SSE events as a text
turn plus `transcript` (before the model is called, so the learner's words show at once), `repeat`,
`sentence` and `audio`. Sentences are cut by a chunker and synthesised in order with a small concurrency
(`OrderedSynthesis`), so sentence 1 is heard before the last sentence is written. Audio goes down as base64
inside the SSE event; each sentence carries its own `index`, and the page plays them in order
(`AudioQueuePlayer`). Stop, a new recording, End and a dropped socket share the one abort path of ADR-0010
— the abort reaches `speech-svc` too, and the page silences its own queue within 0.5 s (SC-004).

**Recordings in MinIO, kept in the background.** `RecordingStorage` (Adapter `MinioRecordingStorage`;
`MemoryRecordingStorage` in tests) stores the clip under `<userId>/<sessionId>/<messageId>` only when the
profile allows it (`saveRecordings`, default off). `StoreRecordingStep` uploads without making the turn
wait; a failed upload is logged by kind only and never reaches the learner. Playing is
`GET /sessions/:id/messages/:messageId/audio` (owner and learner messages only, `Cache-Control:
private, no-store`); "delete all" removes the prefix `<userId>/` and clears the keys. The bucket has a
30-day lifecycle rule (feature 001) and the API refuses a recording older than that too, so the two agree
even if the rule lags.

**Nothing spoken goes to a log** (FR-028): transcripts, audio, base64, repeat phrases and recording keys
are never written; the no-log test covers a spoken turn.

## Alternatives considered (Phương án khác)

| Option | Pros | Cons | Why not |
| --- | --- | --- | --- |
| Browser speech APIs (Web Speech) | No server models | Chrome sends audio to a vendor; no Vietnamese-accent tuning, no control, unreliable offline and in CI | The demo must run offline and be testable |
| A hosted speech API (cloud STT/TTS) | Fast, accurate | A key, a bill, learners' voices leave the machine | Privacy (FR-028) and a laptop-only demo |
| `openai-whisper` instead of faster-whisper | The reference code | Slower on CPU, larger memory | SC-001 needs speed; `faster-whisper` int8 is several times faster |
| A larger TTS (XTTS, Piper voices) | More voices | Heavy, or lower quality at this size | Kokoro-82M is small, fast and natural enough |
| Speech engines inside conversation-svc | One service less | Python models in a Node service; the process is blocked while loading | A separate FastAPI service keeps the Node side simple and each scaled/restarted apart |
| Upload audio by HTTP, not the socket | Resumable, plain | Another request path, no room events, the reply would need a second channel | The socket already carries the turn (ADR-0010) |
| One audio file for the whole reply | One decode | First sound only after the whole reply is written | Misses SC-001 |
| Store recordings in PostgreSQL | One system | Large blobs in the DB, no lifecycle rule | MinIO is already in the stack with a 30-day rule |
| Wait for the upload before the reply | Simple | A slow disk delays the turn; a failure becomes a turn error | The recording is a convenience, not the product |

### Update 2026-12-29: the learner may speak Vietnamese

- `base.en` stays the first model: clear English gives the same text in the same time. A second model, `small`
  (`STT_MODEL_VI`, `off` = English only), hears the recording again only when the first one is unsure or leaves
  more than a second of speech without words.
- One multilingual model for everything was not taken: `base` is poor in Vietnamese, `small` makes every English turn
  slower, `large-v3-turbo` needs about 13 s per recording on this CPU.
- The voices and the pronunciation scorer know English sounds only. A Vietnamese sentence of the reply is shown and not
  read aloud, and a turn with Vietnamese in it is not scored and gets no grammar card for its Vietnamese.
- The first start downloads about 490 MB more. Measurements: [metrics.md](../metrics.md#speaking-vietnamese).

## Consequences (Hệ quả)

- **Easier**: tests and CI run with `STT_ENGINE=fake TTS_ENGINE=fake` and no download; a new engine is one
  class and one line in the factory; the learner's own voice is private by construction (owner check, no-store,
  prefix per user, delete by prefix).
- **Harder**: four hops for a spoken turn (browser, gateway, conversation-svc, speech-svc) to trace — the
  request id travels through all of them; the first start downloads the models (about 500 MB).
- **Limits**: the models and the cache live in one `speech-svc` process (one instance); a recording shows its
  play control only after the background upload finished (usually after a reload); a 30-day expiry is by
  message date.
- **We would notice it was wrong if** the first sound takes more than 3 s in more than 1 of 10 turns on the
  demo machine (then: a smaller `STT_MODEL`, a shorter first sentence, `TTS_CONCURRENCY`, research R13), or
  if recognition of clear speech falls under 90 % correct words.

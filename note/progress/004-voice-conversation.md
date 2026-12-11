# 004 · voice-conversation

> Spec: đã tạo 2026-12-09 (`specs/004-voice-conversation/spec.md`, gitignored) · Backlog: `tasks/05-voice-conversation.md`
> Mục tiêu: Người học nói (push-to-talk) → hệ thống nhận ra câu nói → AI trả lời bằng giọng đọc tự nhiên, có phụ đề, từng câu phát ngay khi sẵn sàng.
> Phụ thuộc: feature 003.
> Xong khi: Nói một câu → thấy transcript → nghe AI trả lời; tổng thời gian từ lúc thả nút đến lúc nghe tiếng đầu tiên ≤ 3 giây trên máy demo.
> Trạng thái: 🟡 specify ✅ clarify ✅ plan ✅ tasks ✅ analyze ✅ (9 góp ý đã sửa trong tasks.md/plan.md) · implement: phase 1–9 xong, phase 10 xong (105/105 task), đã push 10 nhánh 6 (US4: ngắt lời).

## Các phase

105 task, 10 phase (`specs/004-voice-conversation/tasks.md`, gitignored). MVP = phase 1–5.

| Phase | Nội dung | Task | Branch | Commit | Trạng thái |
|---|---|---:|---|---|---|
| 01 | Setup | T001–T004 | `feature-04-voice-conversation-phase-01-setup` | `a4f4f65` | ✅ đã push 2026-12-11 |
| 02 | Nền: contracts, speech-svc (STT/TTS giả), SpeechClient, migration | T005–T022 | `feature-04-voice-conversation-phase-02-foundational` | `7e08aeb` | ✅ đã push 2026-12-11 |
| 03 | US1 Nói thay vì gõ (MVP) | T023–T037 | `feature-04-voice-conversation-phase-03-us1-speak` | `25414ba` | ✅ đã push 2026-12-11 |
| 04 | US2 Nghe AI đọc, phụ đề, công tắc giọng | T038–T056 | `feature-04-voice-conversation-phase-04-us2-hear-reply` | `84ef36d` | ✅ đã push 2026-12-11 |
| 05 | US3 AI xin nói lại khi không nghe rõ | T057–T065 | `feature-04-voice-conversation-phase-05-us3-repeat` | `218197a` | ✅ đã push 2026-12-11 |
| 06 | US4 Ngắt lời | T066–T071 | `feature-04-voice-conversation-phase-06-us4-interrupt` | `f4b9bba` | ✅ đã push 2026-12-11 |
| 07 | US5 Nghe lại, chọn giọng và tốc độ | T072–T078 | `feature-04-voice-conversation-phase-07-us5-replay-voice` | `3800d6f` | ✅ đã push 2026-12-11 |
| 08 | US6 Ẩn phụ đề | T079–T082 | `feature-04-voice-conversation-phase-08-us6-subtitles` | `a130bdc` | ✅ đã push 2026-12-11 |
| 09 | US7 Lưu và nghe lại giọng mình | T083–T094 | `feature-04-voice-conversation-phase-09-us7-recordings` | `73753d2` | ✅ đã push 2026-12-11 |
| 10 | Polish: ADR, độ phủ, smoke, đo SC-001…SC-006, converge | T095–T105 | `feature-04-voice-conversation-phase-10-polish` | `a251c20` | ✅ 11/11 task, đã push 2026-12-11 (commit đo thật chưa amend) |

---

## Phase 1 — Setup ✅ (T001–T004)

**Đã làm:**
- `speech-svc` thêm `faster-whisper`, `kokoro-onnx`, `numpy`, `python-multipart` (+ `pytest-cov` cho test); `uv.lock` đã cập nhật.
- `conversation-svc` thêm `minio` và `@types/multer`.
- `.env.example` thêm `STT_ENGINE`, `STT_MODEL`, `TTS_ENGINE`, `TTS_SLOW_SPEED`, `TTS_NORMAL_SPEED`, `TTS_CACHE_ENTRIES` (speech-svc) và `STT_MIN_CONFIDENCE`, `TTS_CONCURRENCY` (conversation-svc).
- `compose.yml`: truyền biến cho hai dịch vụ; conversation-svc đợi speech-svc khỏe; speech-svc có `start_period: 300s` vì lần chạy đầu phải tải model.

**Test những gì → cách test → kết quả mong đợi**

| # | Kiểm tra gì | Lệnh | Mong đợi |
|---|---|---|---|
| 1.1 | Cài được thư viện | `npm.cmd ci` rồi `uv sync --all-packages --all-extras --frozen` | không lỗi |
| 1.2 | Lock còn khớp | `uv lock --check` | `Resolved … packages` |
| 1.3 | Compose hợp lệ, speech-svc đợi lâu | `docker compose config --format json` → `speech-svc.healthcheck.start_period` | `5m0s` |
| 1.4 | Biến env khớp giữa `.env.example` và code | `npm.cmd run test:scripts` | pass |

---

## Phase 2 — Foundational ✅ (T005–T022)

**Đã làm:**
- **Hợp đồng** (`packages/contracts`): `speech.ts` mới (giới hạn 10 MB / 60 s / 0,5 s, 5 MIME, `SttResult`, `Voice`, `TtsRequest`); `Message` có `hasRecording`, `audioDurationMs`; thêm mã lỗi `STT_UNAVAILABLE`, `AUDIO_TOO_LARGE`, `AUDIO_INVALID`; sự kiện SSE `transcript`, `sentence`, `audio`, `repeat`; socket có `turn:repeat`, cờ `voice`, audio ≤ 10 MB đúng MIME.
- **Dữ liệu**: migration `0002_voice` thêm `audio_key`, `audio_duration_ms`, `words` vào `messages` (cả ba cho phép NULL).
- **speech-svc**: `POST /stt`, `POST /tts`, `GET /voices`; giải mã audio (WAV đọc bằng Python, định dạng khác qua ffmpeg); engine giả cho STT/TTS (không cần model, TTS giả ra file ogg/opus im lặng hợp lệ); cache LRU; lỗi 413/422/503/504 theo hợp đồng. Engine thật (faster-whisper, kokoro) làm ở phase 3 và 4.
- **conversation-svc**: cổng `SpeechClient` + `HttpSpeechClient` (breaker, timeout 20 s/10 s, không retry) + `FakeSpeechClient`; `LearnerProfileClient.profile()` trả cả giọng, tốc độ, đồng ý lưu ghi âm; bộ đo thời gian `StageTimer`; các sự kiện mới của luồng lượt.
- **Gateway**: socket nhận tới 11 MB mỗi tin.
- **nest-common**: `HttpRequest` nhận body nhị phân/FormData và `timeoutMs` riêng cho từng cuộc gọi.
- **Types**: `speech-svc.openapi.json` + `speech-svc.ts` sinh từ OpenAPI; test Python so khớp để không bị lệch.

**Test những gì → cách test → kết quả mong đợi**

| # | Kiểm tra gì | Lệnh | Mong đợi |
|---|---|---|---|
| 2.1 | Hợp đồng mới | `npm.cmd test -w packages/contracts` | 75 passed |
| 2.2 | speech-svc (route, audio, cache, ogg, snapshot) | `uv run pytest apps/speech-svc` | 52 passed, 1 skipped (chưa cài ffmpeg) |
| 2.3 | Client gọi speech-svc, hồ sơ, timer, migration | `npm.cmd test -w apps/conversation-svc` | 135 passed |
| 2.4 | Giới hạn socket | `npm.cmd test -w apps/api-gateway` | 50 passed (có `socket-buffer`) |
| 2.5 | File ogg giả giải mã được trong trình duyệt thật | đã thử ở Chrome của app: `decodeAudioData` ra 1,194 s / 48 kHz | OK |
| 2.6 | Toàn repo | `npm.cmd run lint; npm.cmd run typecheck; ruff check .` | không lỗi |

**Lưu ý:** `docker compose up` với engine mặc định chưa chạy được cho tới khi có engine thật (phase 3 thêm `faster_whisper_engine.py`, phase 4 thêm `kokoro_engine.py`); CI job `docker` cần `STT_ENGINE=fake TTS_ENGINE=fake` (task T098). ffmpeg chưa cài trên máy dev này nên test giải mã webm/ogg được bỏ qua.

---

## Phase 3 — US1: nói thay vì gõ ✅ (T023–T037)

**Đã làm:**
- **speech-svc**: engine nhận dạng thật `FasterWhisperEngine` (model nạp một lần ở `lifespan` và chạy thử, `vad_filter`, thời điểm từng từ, độ tin cậy = trung bình nhân xác suất các từ). Đã thử thật với model `base.en` và câu mẫu `tests/fixtures/sentence.wav` (giọng Windows đọc "Yesterday I went to the market with my sister."): ra đúng câu, 9 từ, độ tin cậy 0,98.
- **conversation-svc**: `POST /sessions/:id/turns/audio` (multipart, ≤ 10 MB, đọc vào bộ nhớ, không ghi đĩa). Chuỗi bước của lượt nói: `transcribe → validate → load-history → persist-learner → generate → persist-partner`. `TranscribeAudioStep` đọc hồ sơ người học song song với nhận dạng, gửi `transcript` trước `accepted`. Lỗi `STT_UNAVAILABLE`, `AUDIO_TOO_LARGE`, `AUDIO_INVALID` trả về trước khi mở luồng nên không lưu gì. Tin nhắn người học lưu thêm `audio_duration_ms` và `words`. Câu nói dài hơn 1.000 ký tự được nhận (giới hạn là 60 giây, không phải `TURN_TEXT_MAX`). Ghi thời gian `sttMs`, `firstTokenMs`, `totalMs`.
- **Gateway**: handler `turn:audio` kiểm tra kích thước và loại file rồi chuyển tiếp dạng multipart; `turn:transcript` tới cả phòng; ghi âm và tin gõ dùng chung giới hạn 30 tin/phút; cờ `voice` được chuyển đi.
- **Web**: nút "Giữ để nói" (giữ chuột/ngón tay hoặc phím Space khi không có ô nhập nào đang focus), chỉ báo ghi âm (thanh âm lượng và số giây), dưới 0,5 giây thì bỏ kèm gợi ý, 60 giây tự dừng, chỉ một bản ghi một lúc, trình duyệt không hỗ trợ thì ẩn nút và hiện ghi chú, micro bị chặn thì hiện hướng dẫn tiếng Việt, mất kết nối khi đang ghi thì bỏ bản ghi và báo. Câu nhận dạng hiện ngay như tin nhắn của bạn, gõ chữ vẫn dùng được bên cạnh.
- **Sửa phase 2**: test `.env.example` báo thiếu 7 biến (`AUDIO_MAX_BYTES`, `AUDIO_MAX_SECONDS`, `STT_FAKE_TEXT`, `STT_TIMEOUT_MS/SEC`, `TTS_TIMEOUT_MS/SEC`); đã bổ sung vào `.env.example` và `compose.yml`, gộp vào commit phase 2 (chưa push nên được sửa lại commit).

**Test những gì → cách test → kết quả mong đợi**

| # | Kiểm tra gì | Lệnh | Mong đợi |
|---|---|---|---|
| 3.1 | Nhận dạng thật (cần tải model lần đầu ~140 MB) | `$env:REAL_SPEECH=1; uv run pytest apps/speech-svc/tests/test_stt_real.py` | 3 passed |
| 3.2 | speech-svc với engine giả | `uv run pytest apps/speech-svc` | 54 passed, 4 skipped |
| 3.3 | Lượt nói trong conversation-svc | `npm.cmd test -w apps/conversation-svc` | 152 passed (có `audio-turns.e2e-spec`, `transcribe-audio.step.spec`) |
| 3.4 | Gateway chuyển tiếp audio | `npm.cmd test -w apps/api-gateway` | 57 passed (có `conversation-audio.e2e-spec`) |
| 3.5 | Quy tắc ghi âm và phím Space | `npm.cmd test -w web` | 56 passed |
| 3.6 | Trình duyệt thật với micro giả của Chrome | `npm.cmd run test:e2e -w web` | 34 passed (6 test mới trong `voice.spec.ts`) |
| 3.7 | Thử tay: bật `npm run dev:local`, vào /talk, giữ nút "Giữ để nói" 2–3 giây | cần model `base.en` và engine giả cho TTS | thấy câu mình nói hiện thành tin nhắn rồi AI trả lời bằng chữ (tiếng nói của AI làm ở phase 4) |

**Lưu ý:** ffmpeg chưa cài trên máy dev nên webm/ogg từ trình duyệt chưa giải mã được ở máy này (test WAV chạy được; trong docker image đã có ffmpeg). Muốn thử tay trên máy dev cần cài ffmpeg hoặc chạy qua docker. Không nghe rõ (văn bản rỗng) hiện trả lỗi 422 `AUDIO_INVALID`; câu "xin nói lại" tự nhiên làm ở phase 5.

---

## Phase 4 — US2: nghe AI đọc, phụ đề, công tắc giọng ✅ (T038–T056)

**Đã làm:**
- **speech-svc**: `KokoroEngine` (`kokoro-onnx`, model int8 ~115 MB tự tải vào `MODEL_CACHE_DIR/kokoro` ở lần chạy đầu rồi dùng lại, nạp một lần ở `lifespan` và chạy thử). Giọng `af_heart` / `am_michael`, tốc độ `slow` 0,8 / `normal` 1,0, mã hoá ogg/opus, có LRU cache.
- **conversation-svc**: `SentenceChunker` cắt câu theo luật R6 ("Mr.", "e.g.", số thập phân, dấu ba chấm, gộp câu dưới 12 ký tự, tách câu trên 220 ký tự); `OrderedSynthesis` tổng hợp song song tối đa `TTS_CONCURRENCY` câu nhưng trả về đúng thứ tự, thử lại một lần, thất bại thì `audio: null`; `SpeakingEmitter` + `SynthesizeSpeechStep` (bọc quanh `next()`) phát `sentence` rồi `audio` ngay khi mỗi câu viết xong, câu đầu được đọc khi model còn đang viết; `done` chỉ gửi sau audio cuối. Cờ `voice: false` không gọi TTS. Dùng giọng và tốc độ trong hồ sơ người học (đọc song song với model; lỗi thì dùng giọng mặc định).
- **Nghe lại**: `GET /sessions/:id/messages/:messageId/speech` trả NDJSON, mỗi câu một dòng gửi ngay khi xong, dùng giọng/tốc độ hiện tại, không lưu gì; tin của người học hoặc của người khác → 404.
- **Gateway**: chuyển `sentence` → `reply:sentence`, `audio` → `reply:audio`; đường replay được proxy dạng stream (dòng đầu tới trước khi dòng cuối được tạo).
- **Web**: `AudioQueuePlayer` (Web Audio: giải mã, hàng đợi đúng thứ tự, không chồng tiếng, `stop()` tức thì, `AnalyserNode`); câu đang đọc được tô sáng; công tắc "Giọng AI" (lưu `localStorage` `echo.partnerVoice`, mặc định bật); nút "Nhấn để nghe bạn AI nói" khi trình duyệt chặn âm thanh; câu không có âm thanh có dấu loa gạch và ghi chú một lần; chỉ tab đã gửi lượt mới phát tiếng, tab khác chỉ hiện chữ; lời chào của cuộc trò chuyện mới được đọc ngay khi mở.
- **Sửa nhỏ**: 2 test cũ của feature 003 (`turn-stop`) giờ gửi `voice: false` vì chỉ kiểm tra phần chữ.

**Test những gì → cách test → kết quả mong đợi**

| # | Kiểm tra gì | Lệnh | Mong đợi |
|---|---|---|---|
| 4.1 | Giọng thật Kokoro (tải model lần đầu ~115 MB) | `$env:REAL_SPEECH=1; uv run pytest apps/speech-svc/tests/test_tts_real.py` | 4 passed, 1 skipped (cần ffmpeg cho phần ogg/opus) |
| 4.2 | speech-svc với engine giả | `uv run pytest apps/speech-svc` | 54 passed, 9 skipped |
| 4.3 | Cắt câu, hàng đợi tổng hợp, bước đọc, e2e đọc và nghe lại | `npm.cmd test -w apps/conversation-svc` | 195 passed (`sentence-chunker`, `ordered-synthesis`, `synthesize-speech.step`, `speech-turns.e2e-spec`) |
| 4.4 | Gateway chuyển tiếp và stream replay | `npm.cmd test -w apps/api-gateway` | 60 passed (`conversation-speech.e2e-spec`) |
| 4.5 | Player, công tắc, store, cắt phụ đề | `npm.cmd test -w web` | 81 passed |
| 4.6 | Trình duyệt thật: tô sáng từng câu, tắt giọng, nút nghe khi bị chặn, hai tab | `npm.cmd run test:e2e -w web` | 39 passed |
| 4.7 | Thử tay (cần model và ffmpeg, hoặc docker): `npm run dev:local`, vào /talk, gõ một câu | engine thật cho cả STT và TTS | nghe AI đọc từng câu, câu đang đọc được tô sáng; tắt "Giọng AI" thì chỉ còn chữ |

**Lưu ý:** ffmpeg chưa cài trên máy dev nên bước mã hoá ogg/opus của Kokoro chưa chạy thật ở máy này (phần tạo âm thanh thô đã kiểm tra thật: giọng nào cũng ra tiếng, `slow` dài hơn `normal`); trong docker image đã có ffmpeg. Lần chạy đầu của speech-svc cần mạng để tải model Kokoro. Đo độ trễ "thả nút → nghe tiếng đầu" (SC-001) làm ở phase 10.

---

## Phase 5 — US3: AI xin nói lại khi không nghe rõ ✅ (T057–T065)

**Đã làm:**
- **conversation-svc**: bản ghi im lặng, chỉ có tiếng ồn hoặc độ tin cậy dưới `STT_MIN_CONFIDENCE` (mặc định 0,35; đúng bằng ngưỡng thì vẫn hiểu) không còn trả lỗi 422 mà trả sự kiện `repeat`: không lưu tin nhắn, không gọi model, không tính lượt. `TranscribeAudioStep` chọn một trong 6 câu cố định (tối đa 2 câu, không trách người học, không trùng câu trước), đọc bằng giọng và tốc độ của người học (bỏ qua nếu tắt giọng; lỗi TTS thì chỉ còn chữ). Lần thứ 3 liên tiếp đổi sang câu "đến gần micro hoặc gõ chữ". `RepeatCounter` đếm trong bộ nhớ theo từng cuộc trò chuyện, về 0 khi nghe được hoặc khi người học gõ chữ.
- **Gateway**: `repeat` → `turn:repeat`, sau đó không có `turn:accepted` hay `reply:*`.
- **Web**: ghi chú tạm "Bạn AI xin bạn nói lại" (viền nét đứt, ghi rõ không được lưu), được đọc qua player, biến mất khi gửi lượt tiếp theo hoặc tải lại trang; chỉ tab đã nói mới nhận và nghe. Nói rõ lại thì cuộc trò chuyện tiếp tục bình thường.
- Tách `turn-relay` và mock gateway thành các hàm nhỏ hơn để qua giới hạn độ phức tạp của lint.

**Test những gì → cách test → kết quả mong đợi**

| # | Kiểm tra gì | Lệnh | Mong đợi |
|---|---|---|---|
| 5.1 | Luật "không hiểu", bộ đếm, câu xin nói lại | `npm.cmd test -w apps/conversation-svc` | 217 passed (`not-understood.spec`, `repeat.e2e-spec`, `transcribe-audio.step.spec`) |
| 5.2 | Gateway chuyển `turn:repeat` | `npm.cmd test -w apps/api-gateway` | 61 passed |
| 5.3 | Store | `npm.cmd test -w web` | 83 passed |
| 5.4 | Trình duyệt thật: ghi chú hiện, được đọc, lần 3 đổi câu, tải lại là mất | `npm.cmd run test:e2e -w web` | 41 passed |
| 5.5 | Thử tay: bật `npm run dev:local`, giữ nút "Giữ để nói" 2 giây mà không nói | cần model STT thật và ffmpeg | thấy ghi chú xin nói lại và nghe giọng đọc, không có tin nhắn của bạn |

**Lưu ý:** đây là phase cuối của MVP (phase 1–5). Ngưỡng 0,35 sẽ được chỉnh theo bản ghi thật ở phase 10 (SC-005/SC-006: 10 bản ghi im lặng phải đều bị xin nói lại, câu rõ ràng không bị từ chối nhầm).

---

## Phase 6 — US4: Ngắt lời AI ✅ (T066–T071)

**Đã làm:**
- **conversation-svc**: không cần đổi code. Tín hiệu hủy (`AbortSignal`) đã đi từ lời gọi lượt → `SpeakingEmitter` → `OrderedSynthesis` → `SpeechClient`, nên sau khi hủy các câu chưa đọc không được tạo giọng và không được gửi; phần chữ đã viết lưu `stopped`, lượt không được tính (giống feature 003). Phase này chỉ thêm test chốt hành vi đó.
- **Web**: nút "Giữ để nói" (và phím Space) dùng được cả lúc AI đang trả lời. Nhấn → giọng dừng ngay (`player.stop()`), gửi `turn:cancel`, bắt đầu ghi âm. Thả nút → bản ghi chỉ được gửi sau khi server đóng lượt cũ (`reply:done`), chờ tối đa 2 giây; quá 2 giây thì bỏ bản ghi và hiện "Bạn AI đang trả lời, chờ một chút nhé." (không làm mất lượt đang chạy). Nút Dừng cũng tắt tiếng ngay.
- Mã mới: `apps/web/src/lib/voice/interrupt.ts` (logic thuần, không import), hành động store `interruptBusy`, hàm `interrupt()` trong `use-conversation-socket.ts`.

**Test những gì → cách test → kết quả mong đợi**

| # | Kiểm tra gì | Lệnh | Mong đợi |
|---|---|---|---|
| 6.1 | Hủy giữa lúc đọc: không tạo/gửi thêm câu, lưu `stopped`, lượt kế tiếp nhận ngay | `npm.cmd test -w apps/conversation-svc` | 219 passed (`speech-stop.e2e-spec`) |
| 6.2 | Gateway: `turn:cancel` đóng lời gọi upstream, không chuyển thêm `reply:audio` | `npm.cmd test -w apps/api-gateway` | 62 passed |
| 6.3 | `player.stop()` im ngay, chờ `reply:done` tối đa 2 giây, store | `npm.cmd test -w web` | 92 passed (`interrupt.test.mjs`) |
| 6.4 | Trình duyệt thật: nhấn nút nói hoặc Dừng khi AI đang đọc → tắt tiếng trong 0,5 giây, tin "Đã dừng", ghi âm bắt đầu | `npm.cmd run test:e2e -w web` | 43 passed |
| 6.5 | Thử tay (quickstart bước 4): gửi "tell me a long story", giữ nút nói lúc AI đang đọc | cần stack chạy, micro thật | giọng dừng ngay, ghi âm bắt đầu, câu chưa đọc không phát |

**Lưu ý:** chưa thử tay với micro thật (6.5); SC-004 mới đo bằng test tự động (fake audio).

---

## Phase 7 — US5: Nghe lại, chọn giọng và tốc độ 🟡 (T072–T078, xong code, chưa commit)

**Đã làm:**
- **Gateway**: thêm route `GET /api/speech/voices` → speech-svc `/voices` cạnh `/api/speech/tts` (cả hai cần token; `/api/speech/stt` vẫn đóng).
- **conversation-svc**: không đổi code. Route nghe lại đã đọc giọng và tốc độ hiện tại của người học ở mỗi lần gọi và không thêm tin nhắn hay lượt; phase này thêm test chốt hành vi đó.
- **Web**:
  - Nút "Nghe lại" dưới mọi câu trả lời của AI (cả cuộc trò chuyện mở từ Lịch sử), bị tắt khi AI đang viết dở. Bấm lại thì bản nghe trước dừng, chỉ bản mới nhất phát (`replay-guard.ts`; trước đó một luồng nghe lại cũ còn đang tải về vẫn có thể phát chen vào).
  - Menu "Giọng và tốc độ" ở đầu màn hình trò chuyện: chọn giọng (có nút Nghe thử, mẫu do speech-svc tạo đúng tốc độ đang chọn, lỗi thì dùng file mẫu có sẵn) và tốc độ chậm/bình thường. Lưu ngay bằng `PATCH /api/users/me`, nên trang Cài đặt hiện đúng giá trị; áp dụng từ câu trả lời sau.
  - Tách `authed-fetch.ts` dùng chung cho nghe lại và nghe thử giọng.

**Test những gì → cách test → kết quả mong đợi**

| # | Kiểm tra gì | Lệnh | Mong đợi |
|---|---|---|---|
| 7.1 | Nghe lại dùng giọng/tốc độ hiện tại, không thêm tin hay lượt | `npm.cmd test -w apps/conversation-svc` | 221 passed (`message-speech.e2e-spec`) |
| 7.2 | `/api/speech/voices`, `/api/speech/tts` cần token, route đúng | `npm.cmd test -w apps/api-gateway` | 66 passed (`speech-routes.e2e-spec`) |
| 7.3 | Nghe lại mới dừng bản cũ, chỉ bản mới phát | `npm.cmd test -w web` | 96 passed (`replay.test.mjs`) |
| 7.4 | Trình duyệt thật: nghe thử, chọn giọng và Chậm, tải lại Cài đặt thấy đúng; nghe lại trong cuộc đã kết thúc | `npm.cmd run test:e2e -w web` | 45 passed |
| 7.5 | Thử tay (quickstart bước 5) với giọng thật | cần stack chạy và model Kokoro | giọng khác nhau rõ, chậm nghe chậm hơn |

**Lưu ý:** danh sách giọng trên màn hình vẫn lấy từ `VOICE_IDS` trong contracts; route `/api/speech/voices` đã sẵn sàng nhưng web chưa gọi (tránh thêm một chỗ có thể lỗi).

---

## Phase 8 — US6: Ẩn phụ đề ✅ (T079–T082)

**Đã làm:**
- **Web** (không đổi server): công tắc "Phụ đề: bật/tắt" ở đầu màn hình trò chuyện, lưu theo thiết bị trong `localStorage` (khóa `echo.subtitles`, mặc định bật, độc lập với công tắc giọng AI).
- Khi tắt, chữ của AI (cả câu trả lời cũ và câu đang viết) được thay bằng khung "Chữ đang ẩn" / "Đang nói…" kèm nút "Hiện chữ" (chỉ hiện câu đó); tin nhắn của người học luôn hiện. Giọng vẫn phát bình thường. Bật lại thì mọi câu trả lời hiện chữ.
- Sửa nhỏ: chỉ tin đang được đọc mới nhận chỉ số câu đang nghe (trước đây mọi bong bóng nhận cùng một chỉ số).

**Test những gì → cách test → kết quả mong đợi**

| # | Kiểm tra gì | Lệnh | Mong đợi |
|---|---|---|---|
| 8.1 | Mặc định bật, lưu theo thiết bị, chỉ ẩn chữ của AI | `npm.cmd test -w web` | 102 passed (`use-device-settings.test.mjs`) |
| 8.2 | Trình duyệt thật: ẩn phụ đề, nhận câu trả lời có giọng không có chữ, "Hiện chữ", bật lại thấy hết, tải lại giữ lựa chọn | `npm.cmd run test:e2e -w web` | 46 passed |
| 8.3 | Thử tay (quickstart bước 2.3) | cần stack chạy | chữ của AI ẩn, của bạn vẫn hiện, tải lại vẫn giữ |

---

## Phase 9 — US7: Lưu và nghe lại giọng của mình ✅ (T083–T094)

**Đã làm:**
- **conversation-svc**: cổng `RecordingStorage` với `MinioRecordingStorage` (client `minio`, tài khoản dịch vụ chỉ có quyền trên bucket `voice-recordings`) và `MemoryRecordingStorage` cho test. Bước `StoreRecordingStep` nằm sau bước lưu tin nhắn của người học trong chuỗi lượt nói: chỉ khi hồ sơ bật `saveRecordings`, tải lên **ở nền** (lượt không phải chờ), khóa `<userId>/<sessionId>/<messageId>` rồi ghi `audioKey`; tải lên lỗi thì chỉ ghi log loại lỗi (không có âm thanh, không có khóa) và tin nhắn, bản chép lời, câu trả lời không bị ảnh hưởng.
- `GET /sessions/:id/messages/:messageId/audio`: chỉ chủ phiên, chỉ tin nhắn của người học, bản ghi dưới 30 ngày; trả đúng MIME, `Cache-Control: private, no-store`. Người khác, tin gõ, tin của AI, hết hạn hay không còn đối tượng đều là 404 như nhau; nếu đối tượng mất thì khóa được xóa để nút nghe biến mất.
- `DELETE /recordings`: xóa mọi đối tượng dưới `<userId>/` và gỡ khóa của các tin nhắn của người đó; làm lại nhiều lần vẫn 204; không đụng tới người khác.
- **Gateway**: không cần đổi code; test chứng minh đường `/api/sessions/*/audio` đi qua nguyên byte và `DELETE /api/recordings` được chuyển tiếp, đều cần token và `x-user-id` do gateway đặt.
- **Web**: nút "Giọng của bạn" cạnh tin nhắn đã nói có bản ghi (ẩn nếu `hasRecording` sai hoặc server trả 404); trang Lịch sử có "Xoá tất cả bản ghi giọng của tôi" kèm hộp xác nhận (chữ vẫn còn, nút nghe biến mất).

**Test những gì → cách test → kết quả mong đợi**

| # | Kiểm tra gì | Lệnh | Mong đợi |
|---|---|---|---|
| 9.1 | Bước lưu (tắt thì không tải lên, lỗi thì bỏ qua, khóa đúng), kho giả | `npm.cmd test -w apps/conversation-svc` | 235 passed (`store-recording.step.spec`) |
| 9.2 | Route nghe lại, 404 các trường hợp, 30 ngày, xóa tất cả | cùng lệnh | `recordings.e2e-spec` |
| 9.3 | MinIO thật: put/get/xóa theo tiền tố | `MINIO_ENDPOINT=… npm.cmd run test:int -w apps/conversation-svc` | **chưa chạy** (bỏ qua nếu không có MinIO; cần mở cổng 9000 của MinIO) |
| 9.4 | Gateway chuyển nguyên byte, cần token | `npm.cmd test -w apps/api-gateway` | 71 passed |
| 9.5 | Trình duyệt thật: nghe từ Lịch sử, xóa tất cả có xác nhận, tắt lưu thì không có nút, hết hạn thì nút biến mất | `npm.cmd run test:e2e -w web` | 49 passed |
| 9.6 | Thử tay (quickstart bước 6) với MinIO thật | cần stack chạy | nói một câu, vào Lịch sử nghe lại; xóa tất cả thì nút mất |

**Lưu ý:** tải lên chạy ở nền nên tin nhắn vừa nói chỉ có nút nghe sau khi tải lại trang. Quy tắc hết hạn sau 30 ngày dựa trên ngày tạo tin nhắn (cộng với luật vòng đời của bucket từ feature 001).

---

## Phase 10 — Polish ✅ (T095–T105)

**Đã làm:**
- **T095** `docs/adr/0011-speech-engines-and-audio-transport.md`: faster-whisper + Kokoro sau cổng engine, audio nhị phân qua socket, bản ghi trong MinIO (các phương án khác, hệ quả, khi nào thấy quyết định sai).
- **T096** `docs/patterns.md`: Strategy, Factory Method, Singleton, Decorator (`CachingTts`), Adapter (`HttpSpeechClient`, `MinioRecordingStorage`), Chain of Responsibility (around-advice), Observer.
- **T097** test không-log mở rộng sang lượt nói: không có bản chép lời, base64 âm thanh, câu xin nói lại, khóa bản ghi trong log (kể cả khi tải lên lỗi).
- **T098** cổng độ phủ ≥ 70 %: conversation-svc thêm `src/{speech,recordings}` (adapter MinIO loại ra vì có test tích hợp riêng; thực đo 96 % câu lệnh), speech-svc `pytest --cov` (đo 85 %), thêm bước vào CI.
- **T099** `scripts/smoke-voice.mjs` (lượt nói → transcript → trả lời có tiếng → nghe lại → bản ghi của mình → xóa tất cả) và job `docker` của CI chạy stack với `STT_ENGINE=fake TTS_ENGINE=fake`.
- **T100** `scripts/measure-voice.mjs` (Playwright + micro giả của Chrome cho SC-001/SC-002; 20 câu + 10 clip im lặng/ồn qua socket cho SC-005/SC-006).
- **T103** 4 ảnh vào `docs/report/figures/` (`004-recording-indicator`, `004-subtitles-highlight`, `004-repeat-notice`, `004-voice-menu`), chụp bằng `CAPTURE_FIGURES=1`.
- **T104** chạy quickstart: bước 1–7 bằng smoke + Playwright, sửa các sai lệch trong `quickstart.md` (nhãn nút xóa, tải lên nền nên nút nghe hiện sau khi tải lại, biến môi trường của script đo).

**Đo với engine thật (2026-12-11, T101/T102)** — faster-whisper `base.en` + Kokoro + Gemini, CPU i5-14400F:
SC-001 10/10 lượt trong 3 s (trung vị 2,76 s, p90 2,98 s — biên rất mỏng); SC-002 10/10 (trung vị 1,0 s);
SC-005 97,9 % từ đúng; SC-006 10/10 clip im lặng/ồn bị xin nói lại, 0/20 câu bị xin nói lại nhầm. Người nói là giọng
Kokoro phát qua micro giả của Chrome, không phải người thật (xem `docs/metrics.md`). T102 (tinh chỉnh) không cần vì SC-001 đạt.

**Lưu ý:**
- **T105** converge: làm bằng rà soát tay các FR/SC so với mã nguồn (không thấy thiếu sót mới, tasks.md không đổi), vì script `check-prerequisites.ps1` của skill bị chính sách PowerShell chặn. Nên chạy lại `/speckit-converge` khi có thể.
- **T084** test tích hợp MinIO thật chưa chạy được vì cổng 9000 không mở ra máy host; bản ghi qua MinIO thật đã được `smoke-voice.mjs` chạy đúng trên stack Docker WSL.
- Chưa thử bằng micro và giọng người thật.

**Test những gì → cách test → kết quả mong đợi**

| # | Kiểm tra gì | Lệnh | Mong đợi |
|---|---|---|---|
| 10.1 | Không log nội dung nói | `npm.cmd test -w apps/conversation-svc` | 236 passed |
| 10.2 | Cổng độ phủ conversation-svc | `npm.cmd run test:coverage -w apps/conversation-svc` | qua, ≥ 70 % |
| 10.3 | Độ phủ speech-svc | `.venv\Scripts\python.exe -m pytest apps/speech-svc --cov=speech_svc` | 54 passed, 85 % |
| 10.4 | Smoke giọng nói trên stack (STT giả) | `node scripts/smoke-voice.mjs` | 15 ok, "voice smoke test passed" |
| 10.5 | Playwright | `npm.cmd run test:e2e -w web` | 49 passed, 8 skipped (nếu máy đang chạy Docker nặng, thêm `--workers=2`: các test ngắt lời có hẹn giờ dễ chập chờn) |
| 10.6 | Đo thật SC-001…SC-006 | xem `docs/metrics.md`, mục Feature 004 | SC-001 10/10, SC-002 10/10, SC-005 97,9 %, SC-006 đạt |

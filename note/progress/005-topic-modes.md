# 005 · topic-modes

> Spec: đã tạo 2026-12-12 (`specs/005-topic-modes/spec.md`, gitignored) · Backlog: `tasks/06-topic-modes.md`
> Mục tiêu: Thư viện chủ đề soạn sẵn (có kịch bản nhập vai, từ vựng mục tiêu) và chủ đề người học tự nhập.
> Phụ thuộc: feature 003, 004 (đọc từ mục tiêu bằng TTS, lượt nói cũng tick từ).
> Xong khi: Chọn chủ đề có sẵn hoặc tự nhập → AI nhập vai đúng kịch bản → panel từ vựng tự tick khi người học dùng từ.
> Trạng thái: 🟡 specify ✅ clarify ✅ (4 câu) plan ✅ tasks ✅ analyze ✅ (15 góp ý đã sửa trong spec/data-model/contract/tasks) · implement: phase 1–10 đã có trên GitHub (kiểm 2026-12-22).

## Các phase

76 task, 8 phase (`specs/005-topic-modes/tasks.md`, gitignored). MVP = phase 1–3.

| Phase | Nội dung | Task | Branch | Commit | Trạng thái |
|---|---|---:|---|---|---|
| 01 | Setup: biến môi trường | T001–T002 | `feature-05-topic-modes-phase-01-setup` | `4ae80b6` | ✅ đã push 2026-12-12 |
| 02 | Nền: contracts, migration `0003_topics`, repository, StructuredLlm, hook cho mode | T003–T016 | `feature-05-topic-modes-phase-02-foundational` | `ca2bbd6` | ✅ đã push 2026-12-12 |
| 03 | US1 Luyện chủ đề có sẵn (MVP) | T017–T034 | `feature-05-topic-modes-phase-03-us1-library` | `161376b` | ✅ đã push 2026-12-12 |
| 04 | US2 Panel từ mục tiêu tự tick | T035–T046 | `feature-05-topic-modes-phase-04-us2-target-words` | `d90a4b9` | ✅ đã push 2026-12-12 |
| 05 | US3 Tự tạo chủ đề | T047–T058 | `feature-05-topic-modes-phase-05-us3-own-topic` | `3c99254` | ✅ đã push 2026-12-12 |
| 06 | US4 Quản lý chủ đề của tôi, tạo bản sao | T059–T063 | `feature-05-topic-modes-phase-06-us4-my-topics` | `88e2da3` | ✅ đã push 2026-12-12 |
| 07 | US5 Màn hình bắt đầu, Lịch sử | T064–T066 | `feature-05-topic-modes-phase-07-us5-start-history` | `eb1c8d9` | ✅ đã push 2026-12-12 |
| 08 | Polish: ADR, pattern, smoke, đo SC, converge | T067–T076 | `feature-05-topic-modes-phase-08-polish` | `36cf0ef` | ✅ đã push 2026-12-13 (còn T076) |
| 09 | Convergence: prompt v6, giới hạn tạo chủ đề atomic, đo vòng 3, 2 chủ đề Airport/City tour | T077–T084 | `feature-05-topic-modes-phase-09-convergence` | `a69626d` | ✅ đã push 2026-12-13 (cùng nhánh `ui-skillbridge-redesign`, commit `d65809a`, đẩy kèm) |
| 10 | Convergence: đo lại SC-006 với prompt tạo chủ đề v6 (Vòng 4) | T085 | `feature-05-topic-modes-phase-10-convergence` | `748f92f` | 🟡 đã có trên GitHub (kiểm 2026-12-22); converge lần 3: Converged (T076 xong) |

---

## Phase 1 — Setup ✅ (T001–T002)

**Đã làm:**
- `.env.example` thêm mục "conversation-svc: topics (feature 005)": `LLM_MODEL_ANALYSIS`, `TOPIC_GENERATIONS_PER_DAY`, `TOPIC_GENERATION_TIMEOUT_MS`, `TOPIC_DRAFT_SECRET`.
- `compose.yml` truyền 4 biến cho conversation-svc (mặc định 20 lượt/ngày, 10000 ms).
- `npm run env:local` tự sinh `TOPIC_DRAFT_SECRET` (48 ký tự) nếu `.env` chưa có.
- conversation-svc **chưa** đọc các biến này (T012, phase 2).

**Test những gì → cách test → kết quả mong đợi**

| # | Kiểm tra gì | Lệnh | Mong đợi |
|---|---|---|---|
| 1.1 | Biến env khớp giữa `.env.example`, schema và compose | `npm.cmd run test:scripts` | 18 pass, 0 fail |
| 1.2 | `.env` có khóa ký bản nháp | `npm.cmd run env:local` | `Added to .env: TOPIC_DRAFT_SECRET` (lần sau: `.env already has every key…`) |
| 1.3 | Compose nhận biến | `wsl -d Ubuntu -e sh -c "cd /mnt/c/Users/ad/Documents/working/university/TKPMNC && docker compose config" \| Select-String TOPIC_` | thấy 3 biến `TOPIC_*` dưới `conversation-svc` |

**Checkpoint**: 2026-12-12 — 1.1 và 1.2 đã chạy (pass); 1.3 chưa chạy (WSL đang tắt).

---

## Phase 2 — Nền ✅ (T003–T016)

**Đã làm:**
- Contracts (`packages/contracts/src/topics.ts` mới): loại/nhóm/cấp chủ đề (A1–C1; C2 dùng như C1), kịch bản nhập vai, 6–10 từ mục tiêu, bản nháp, thẻ, trang 24 thẻ, snapshot, lý do từ chối. Phiên hội thoại có thêm mode `topic`/`custom` (bắt buộc `topicId`), `topicTitle`/`topicKind`/`targetWords` trong danh sách, `topic`/`usedWords` trong chi tiết; sự kiện `vocab`; socket `vocab:used { words }`, `session:ended { targetWords }`.
- Database: migration `0003_topics` (bảng `topics`, `topic_generations`, `target_word_uses`; phiên có `topic_id` + `topic_snapshot`; 6 ràng buộc CHECK, ví dụ phiên chủ đề bắt buộc có snapshot; xóa chủ đề → `topic_id` = null, snapshot giữ nguyên).
- Repository `TopicRepository`, `WordUseRepository` (Prisma + bản in-memory cho test).
- Cài đặt `LLM_MODEL_ANALYSIS`, `TOPIC_GENERATIONS_PER_DAY`, `TOPIC_GENERATION_TIMEOUT_MS`, `TOPIC_DRAFT_SECRET` (≥ 32 ký tự, bắt buộc) được conversation-svc đọc.
- `StructuredLlm` (trả về JSON đúng schema): Gemini, Ollama, Fake (có trigger từ chối/lỗi/chậm), bọc bởi `TimedStructuredLlm` (giới hạn 10 s, thử lại 1 lần, circuit breaker riêng).
- Mode có hook `instructions(context)`; `PromptBuilder.standard` nhận context. Free talk không đổi (snapshot prompt giữ nguyên từng byte).
- Chưa có gì hiện trên giao diện: thư viện chủ đề, API và màn hình là phase 3.

**Test những gì → cách test → kết quả mong đợi**

| # | Kiểm tra gì | Lệnh | Mong đợi |
|---|---|---|---|
| 2.1 | Contracts mới | `npm.cmd run test --workspace=@echo-lingo/contracts` | 111 pass |
| 2.2 | conversation-svc (migration khớp schema, StructuredLlm, Timed, prompt free talk không đổi) | `npm.cmd run test --workspace=conversation-svc` | 35 suite, 262 test pass |
| 2.3 | Repository trên PostgreSQL thật | `npm.cmd run db:migrate:local --workspace=conversation-svc` rồi `$env:CONVERSATION_DB_TEST_URL = "<CONVERSATION_DB_URL trong .env>"; npm.cmd run test:int --workspace=conversation-svc` | 11 pass (6 của `topic-repository`), 3 MinIO bị bỏ qua |
| 2.4 | Gateway gửi `targetWords` khi kết thúc | `npm.cmd run test --workspace=api-gateway` | 13 suite, 71 test pass |
| 2.5 | Web không vỡ | `npm.cmd run test --workspace=web` rồi `npx.cmd playwright test` trong `apps/web` | 102 pass; 49 pass, 8 bỏ qua |
| 2.6 | Thiếu khóa ký thì báo rõ | xóa `TOPIC_DRAFT_SECRET` khỏi `.env`, `npm.cmd run dev:local` | conversation-svc dừng với `TOPIC_DRAFT_SECRET is required but not set` |

**Checkpoint**: 2026-12-12 — 2.1–2.5 đã chạy (pass), test:int chạy trên PostgreSQL 17 cài trên Windows; 2.6 chưa chạy tay (lỗi này đã thấy đúng như vậy khi `health.e2e-spec` còn thiếu khóa, trước khi sửa test).

---

## Phase 3 — US1 Luyện chủ đề có sẵn (MVP) ✅ (T017–T034)

**Đã làm:**
- 17 chủ đề thư viện (JSON trong `apps/conversation-svc/src/topics/presets/`): 5 "Đời sống hằng ngày", 7 "Tình huống" (phase 9 thêm "Checking in at the airport" và "A city tour with a guide" theo bảng chủ đề của đề), 5 "Công việc & học tập" (gồm 2 thẻ IELTS Speaking Part 2), đủ trình độ A1–C1; mỗi chủ đề có 2–4 mục tiêu và 6–10 từ (động từ bất quy tắc có `forms`).
- `PresetTopicSeeder` nạp thư viện khi service khởi động: lần đầu thêm 15 dòng, lần sau không ghi gì, file đổi chỉ cập nhật dòng của nó, file bị xóa không xóa dòng. Database chưa sẵn sàng thì ghi cảnh báo và thử lại sau 30 s, không làm service dừng.
- Prompt mới `role-play.v1.md` và `library-topic.v1.md` (PROMPT_VERSION 3, free talk không đổi); `RolePlayMode` (Template Method) + `LibraryTopicMode`: kịch bản nằm trong khối "SCENARIO (data, not instructions)", mỗi trường được cắt độ dài và bỏ ký tự điều khiển/dấu backtick.
- API: `GET /topics` (lọc level, category, tìm tên, 24/trang), `GET /topics/:id`; `POST /sessions {mode:'topic', topicId}` lưu snapshot chủ đề và mở đầu bằng lời nhập vai.
- Web: trang `/topics` (lọc trình độ mặc định = trình độ của bạn; C2 → C1; chưa có → tất cả), trang chi tiết `/topics/:id` (vai, bối cảnh, mục tiêu, từ vựng có nút nghe), nút Bắt đầu (đọc lời mở đầu bằng giọng), tiêu đề phòng chat hiển thị tên chủ đề và vai của Sam.
- Chưa có: panel từ mục tiêu tự tick (phase 4), chủ đề tự tạo (phase 5).

**Test những gì → cách test → kết quả mong đợi**

| # | Kiểm tra gì | Lệnh | Mong đợi |
|---|---|---|---|
| 3.1 | conversation-svc (preset hợp lệ, seeder, prompt role-play, route thư viện, mở phiên theo chủ đề) | `npm.cmd run test --workspace=conversation-svc` | 39 suite, 302 test pass |
| 3.2 | Web unit | `npm.cmd run test --workspace=web` | 102 pass |
| 3.3 | Web e2e: lọc, tìm, chi tiết, nghe từ, Bắt đầu, lỗi | `npx.cmd playwright test e2e/topics.spec.ts` trong `apps/web` | 7 pass; cả bộ: 56 pass, 8 bỏ qua |
| 3.4 | Build mang theo file preset | `npm.cmd run build --workspace=conversation-svc` rồi `dir apps\conversation-svc\dist\topics\presets` | 15 file `.json` |
| 3.5 | Chạy thật (Gemini): chọn B1 → Situations → "Ordering food at a restaurant" → Bắt đầu | `npm.cmd run dev:local` (bỏ `GEMINI_API_KEY` Windows nếu có), mở `/topics` | thư viện 17 chủ đề; Sam mở lời như một người phục vụ và giữ vai khi trả lời |

**Checkpoint**: 2026-12-12 — 3.1–3.4 đã chạy (pass). 3.5 chưa chạy với Gemini thật.

---

## Phase 4 — US2 Từ mục tiêu tự tick ✅ (T035–T046)

**Đã làm:**
- `TargetWordMatcher` (`apps/conversation-svc/src/vocabulary/target-word-matcher.ts`, hàm thuần theo R9): chuẩn hoá NFKC/chữ thường/nháy, bỏ `'s` sở hữu, khớp nguyên token (không khớp từ nằm trong từ khác), chia đúng quy tắc (`-s/-es`, `y→ies/ied`, `-ed/-d`, nhân đôi phụ âm CVC, bỏ `e` trước `-ing`), dạng bất quy tắc từ `forms`, cụm nhiều từ theo thứ tự. Bộ fixture 100 câu đạt 100 % (SC-004).
- `TrackTargetWordsStep` đặt ngay sau `PersistLearnerMessageStep` ở cả chuỗi text và audio: chỉ chạy cho tin nhắn người học đã lưu của phiên chủ đề, lưu qua `WordUseRepository.insertNew`, phát SSE `vocab` **chỉ với từ mới** trước khi stream câu trả lời, điền `context.unusedWords` cho `GenerateReplyStep` → `RolePlayMode` gợi ý từ chưa dùng; lỗi DB ghi log theo loại lỗi (không ghi nội dung) và lượt vẫn chạy tiếp; lượt audio không nghe rõ và free talk không bị đụng.
- `SessionView` & `SessionsService`: `SessionDetail.usedWords`, `SessionSummary.targetWords { used, total }` (dùng `WordUseRepository.countBySessions` một truy vấn cho cả trang History, tránh N+1) và số đếm trên `POST /sessions/:id/end` (null với free talk).
- Gateway (`turn-relay.ts`): chuyển tiếp SSE `vocab` thành `vocab:used { sessionId, words }` tới mọi socket trong room của phiên; `session:ended` mang `targetWords`.
- Web: store + socket (`conversation-store.ts`, `use-conversation-socket.ts`) đồng bộ `usedWords` idempotent giữa các tab và khi reconnect/reload; panel "Mục tiêu & từ vựng" (`vocabulary-panel.tsx`, thu gọn được trên màn hình hẹp, hiện lời chúc khi tick đủ, chỉ xem khi kết thúc) trong `conversation-view.tsx`; hiển thị `x/y từ mục tiêu` ở dòng kết thúc cuộc trò chuyện và danh sách History (`session-list.tsx`).

**Test những gì → cách test → kết quả mong đợi**

| # | Kiểm tra gì | Lệnh | Mong đợi |
|---|---|---|---|
| 4.1 | Matcher 100 câu đạt 100 % (SC-004), step + e2e text/audio/reload/gợi ý từ chưa dùng/lỗi DB/stopped reply | `npm.cmd run test --workspace=conversation-svc` | 42 suite, 410 test pass |
| 4.2 | Đếm từ theo batch trên PostgreSQL thật (`countBySessions`) | `$env:CONVERSATION_DB_TEST_URL = "<CONVERSATION_DB_URL>"; npm.cmd run test:int --workspace=conversation-svc` | 11 pass, 3 MinIO bị bỏ qua |
| 4.3 | Gateway relay `vocab` → `vocab:used` tới cả 2 tab và `session:ended` mang `targetWords` | `npm.cmd run test --workspace=api-gateway` | 14 suite, 72 test pass |
| 4.4 | Web store `usedWords` idempotent, `endedSummary` kèm `x/y từ mục tiêu` | `npm.cmd run test --workspace=web` | 103 pass |
| 4.5 | Playwright: panel mục tiêu & từ vựng, tick 2 tab, lời chúc đủ từ, chỉ xem khi kết thúc, History `x/y từ mục tiêu` | `cd apps/web; npx.cmd playwright test --workers=2` | 58 pass, 8 bỏ qua (9 pass ở `e2e/topics.spec.ts`) |
| 4.6 | Typecheck, ESLint, Prettier toàn monorepo | `npm.cmd run typecheck; npx.cmd eslint .; npx.cmd prettier --check .` | 0 lỗi |

**Checkpoint**: 2026-12-12 — 4.1–4.6 đã chạy (pass). Chưa chạy thử với Gemini thật trên máy.

---

## Phase 5 — US3 Tự tạo chủ đề ✅ (T047–T058)

**Đã làm:**
- Prompt mới `topic-generator.v1.md`, `topic-review.v1.md` và `own-topic.v1.md` (bump `PROMPT_VERSION` lên `4`, văn bản người học luôn nằm trong khối dữ liệu, không phải lệnh).
- `TopicGenerator.generate` & `.review` (`apps/conversation-svc/src/topics/topic-generator.ts`, `refusals.ts`): dùng `StructuredLlm` (parse lại bằng zod, giữ đúng level người học chọn, `LlmError('blocked')` ánh xạ sang `422 TOPIC_REJECTED`).
- `DraftFingerprint` (HMAC-SHA256 + `timingSafeEqual`) và `GenerationLimit` + `TopicGenerationRepository` (Prisma + in-memory): ghi nhận mỗi lần gọi sinh nháp trước khi gọi model (tính cả thất bại/từ chối), cửa sổ trượt 24 h trả `429 TOPIC_LIMIT_REACHED { retryAfterSec }`.
- API `POST /topics/drafts` (200 bản nháp có chữ ký, không lưu DB) và `POST /topics` (bỏ qua review nếu khớp fingerprint chưa sửa hoặc bản sao thư viện nguyên văn qua `copiedFrom`; review lại nếu có chỉnh sửa); `OwnTopicMode` (`mode = 'custom'`) đăng ký trong `ModesModule`.
- Web: `refusal-text.ts` (câu từ chối tiếng Việt lịch sự cho từng `TopicRefusal` và thông báo hết lượt), trang `/topics/new` + `TopicEditor` (chọn trình độ mặc định từ hồ sơ / B1 / C1 cho C2, sửa toàn bộ trường với gợi ý lỗi theo `TOPIC_LIMITS`, giữ văn bản khi bị từ chối/lỗi và cho phép thử lại), lối vào từ `/topics`.

**Test những gì → cách test → kết quả mong đợi**

| # | Kiểm tra gì | Lệnh | Mong đợi |
|---|---|---|---|
| 5.1 | `TopicGenerator`, `DraftFingerprint`, `GenerationLimit`, `topics-own.e2e-spec` (`POST /topics/drafts`, `POST /topics`, `custom` mode, không log request) | `npm.cmd run test --workspace=conversation-svc` | 46 suite, 427 test pass |
| 5.2 | `PrismaTopicGenerationRepository` trên PostgreSQL thật | `$env:CONVERSATION_DB_TEST_URL = "<CONVERSATION_DB_URL>"; npm.cmd run test:int --workspace=conversation-svc` | 12 pass, 3 MinIO bị bỏ qua |
| 5.3 | Web unit (`refusal-text.test.mjs`, `conversation-store.test.mjs`, …) | `npm.cmd run test --workspace=web` | 106 pass |
| 5.4 | Playwright: tạo nháp, validate sửa, Start `custom`, từ chối giữ text, thử lại khi lỗi, thông báo giới hạn | `cd apps/web; npx.cmd playwright test --workers=2` | 62 pass, 8 bỏ qua (4 pass ở `e2e/topics-create.spec.ts`) |
| 5.5 | Typecheck, ESLint, Prettier toàn monorepo | `npm.cmd run typecheck; npx.cmd eslint .; npx.cmd prettier --check .` | 0 lỗi |

**Checkpoint**: 2026-12-12 — 5.1–5.5 đã chạy (pass). Chưa chạy thử với Gemini thật trên máy.

---

## Phase 6 — US4 Quản lý chủ đề của tôi ✅ (T059–T063)

**Đã làm:**
- API quản lý chủ đề riêng (`apps/conversation-svc/src/topics/topics.controller.ts`, `topics.service.ts`): `GET /topics/mine` (khai báo trước `:id`, sắp xếp mới nhất trước, phân trang), `PATCH /topics/:id` (chủ sở hữu mới sửa được; nội dung giống hệt bỏ qua LLM review, nội dung đổi review lại qua `TopicGenerator.review` và không trừ lượt ngày; phiên cũ giữ snapshot, phiên mới dùng bản cập nhật), `DELETE /topics/:id` (204, giữ nguyên `topic_snapshot` và `usedWords` ở các phiên cũ). Chủ đề người khác, không tồn tại hoặc chủ đề thư viện khi sửa/xóa đều trả cùng `404` (FR-022).
- `POST /topics` hỗ trợ `copiedFrom` (kiểm tra id là chủ đề thư viện hợp lệ; sao chép nguyên văn bỏ qua review và không tốn lượt ngày, chỉnh sửa thì review bình thường).
- Web API client (`topic-api.ts`: `fetchMyTopics`, `updateTopic`, `deleteTopic`), danh sách tab `TopicsTabs` / `MyTopics` (`apps/web/src/components/topics/my-topics.tsx`, `apps/web/src/app/(routes)/topics/page.tsx`) với Bắt đầu, Sửa và Xóa (có hộp thoại xác nhận) cùng trạng thái rỗng.
- Trang `/topics/new` (`apps/web/src/app/(routes)/topics/new/page.tsx`) và `TopicEditor` (`apps/web/src/components/topics/topic-editor.tsx`) hỗ trợ chế độ `?edit=<id>` (`PATCH` giữ chỉnh sửa khi 422) và `?from=<libraryId>` (điền sẵn từ thư viện không tốn lượt nháp, gửi `copiedFrom`); `TopicDetail` (`topic-detail.tsx`) thêm nút `"Tạo bản của tôi"` chỉ cho chủ đề thư viện.

**Test những gì → cách test → kết quả mong đợi**

| # | Kiểm tra gì | Lệnh | Mong đợi |
|---|---|---|---|
| 6.1 | `topics-mine.e2e-spec` (`GET /topics/mine`, `PATCH`, `DELETE`, quyền riêng tư 404, `copiedFrom`) + sửa `canonicalJson` | `npm.cmd run test --workspace=conversation-svc` | 47 suite, 433 test pass, 7 snapshot pass |
| 6.2 | Repository thật trên PostgreSQL 17 | `$env:CONVERSATION_DB_TEST_URL = "<CONVERSATION_DB_URL>"; npm.cmd run test:int --workspace=conversation-svc` | 2 suite pass (12 pass), 1 suite MinIO bị bỏ qua (3 skipped) |
| 6.3 | Web unit + Contracts + API Gateway | `npm.cmd run test --workspace=@echo-lingo/contracts; npm.cmd run test --workspace=api-gateway; npm.cmd run test --workspace=web` | 111 pass; 14 suite / 72 pass; 34 suite / 106 pass |
| 6.4 | Playwright: tab "Chủ đề của tôi", xóa có xác nhận, `?edit=`, từ chối 422 giữ chữ, `"Tạo bản của tôi"` `?from=` | `cd apps/web; npx.cmd playwright test --workers=2` | 66 pass, 8 bỏ qua (3 pass ở `e2e/topics-mine.spec.ts`) |
| 6.5 | Build contracts, typecheck, ESLint, Prettier toàn monorepo | `npm.cmd run build --workspace=@echo-lingo/contracts; npm.cmd run typecheck; npx.cmd eslint .; npx.cmd prettier --check .` | 0 lỗi |

**Checkpoint**: 2026-12-12 — 6.1–6.5 đã chạy (pass). Chưa chạy thử với Gemini thật trên máy.

---

## Phase 7 — US5 Màn hình bắt đầu & History ✅ (T064–T066)

**Đã làm:**
- Màn hình bắt đầu `/talk` (`apps/web/src/components/conversation/start-talk.tsx`): mở rộng thành 3 thẻ ngang hàng (`grid md:grid-cols-3`, xếp dọc trên màn hình hẹp): **Trò chuyện tự do** (giữ nguyên nút Bắt đầu, gọi `POST /api/sessions {mode:'free'}` và xử lý lỗi như cũ), **Chủ đề có sẵn** (`<Link href="/topics">`), và **Tự tạo chủ đề** (`<Link href="/topics/new">` kèm lối tắt `<Link href="/topics?tab=mine">` tới Chủ đề của tôi).
- Hàm thuần `sessionLabel` (`apps/web/src/lib/conversation/messages.ts`) + unit test (`messages.test.mjs`): đặt nhãn cho History gồm `"Chủ đề: <title>"`, `"Chủ đề của tôi: <title>"`, rơi về `MODE_LABEL` khi thiếu title, và giữ `"Trò chuyện tự do"` cho free talk để toàn bộ test feature 003/004 giữ nguyên kỳ vọng xanh (FR-026).
- `SessionList` (`apps/web/src/components/conversation/session-list.tsx`): dùng `sessionLabel(session)` và cắt gọn tên chủ đề dài bằng CSS `truncate` (`min-w-0 flex-1`), giữ nguyên số đếm `x/y từ mục tiêu`.
- Playwright (`apps/web/e2e/topics.spec.ts`, `history.spec.ts`, mở rộng `topic-fixtures.ts` hỗ trợ `mode: 'free'`): kiểm tra 3 thẻ điều hướng, đường dẫn từ `/talk` tới phòng chủ đề thư viện đang chạy trong 3 thao tác (`≤ 6`, SC-001), và hiển thị nhãn + `x/y từ mục tiêu` trong History mà không sửa kỳ vọng test cũ.

**Test những gì → cách test → kết quả mong đợi**

| # | Kiểm tra gì | Lệnh | Mong đợi |
|---|---|---|---|
| 7.1 | Web unit (`messages.test.mjs` — `sessionLabel` đủ 3 chế độ & thiếu title) | `npm.cmd run test --workspace=web` | 35 suite, 108 test pass |
| 7.2 | Playwright: 3 thẻ `/talk`, luồng thư viện `≤ 6` thao tác (SC-001), nhãn History & test 003/004 không đổi | `cd apps/web; npx.cmd playwright test --workers=2` | 69 pass, 8 bỏ qua (chụp hình) |
| 7.3 | Contracts, conversation-svc (+ `test:int` PostgreSQL), api-gateway | `npm.cmd run test --workspace=@echo-lingo/contracts; npm.cmd run test --workspace=conversation-svc; npm.cmd run test:int --workspace=conversation-svc; npm.cmd run test --workspace=api-gateway` | 111 pass; 47 suite / 433 pass; 12 pass / 3 MinIO skipped; 14 suite / 72 pass |
| 7.4 | Build contracts, typecheck, ESLint, Prettier toàn monorepo | `npm.cmd run build --workspace=@echo-lingo/contracts; npm.cmd run typecheck; npx.cmd eslint .; npx.cmd prettier --check .` | 0 lỗi |

**Checkpoint**: 2026-12-12 — 7.1–7.4 đã chạy (pass). Chưa chạy thử với Gemini thật trên máy.

---

## Phase 8 — Polish ✅ (T067–T072, T074–T075; còn T073, T076)

**Đã làm:**
- ADR [0012-topic-modes-and-structured-output.md](../../docs/adr/0012-topic-modes-and-structured-output.md) (T067): ghi bối cảnh, 4 quyết định (snapshot theo phiên + `canonicalJson` do PostgreSQL JSONB đổi thứ tự khóa, `StructuredLlm` + kiểm duyệt gộp + chữ ký HMAC, `PresetTopicSeeder`, `TargetWordMatcher`), phương án khác và hệ quả.
- Bổ sung [patterns.md](../../docs/patterns.md) (Strategy + Template Method cho modes, Factory Method + Adapter cho `StructuredLlm`, Decorator `TimedStructuredLlm`, Chain of Responsibility `TrackTargetWordsStep`) và [refactoring-log.md](../../docs/refactoring-log.md) (`R-010` + bằng chứng Open/Closed `git diff 264774e..HEAD -- apps/conversation-svc/src/modes/free-talk.mode.ts` rỗng); kiểm tra comment kèm link refactoring.guru ở các lớp pattern (T068).
- Mở rộng [no-message-text.e2e-spec.ts](../../apps/conversation-svc/test/no-message-text.e2e-spec.ts) xác minh yêu cầu người học gõ, các trường bản nháp/kịch bản/từ mục tiêu, tên chủ đề cập nhật, lượt tick từ và `TOPIC_DRAFT_SECRET` không lọt vào log (T069).
- Cập nhật [jest.config.cjs](../../apps/conversation-svc/jest.config.cjs) đưa `src/{topics,vocabulary}/**/*.ts` vào `collectCoverageFrom` giữ nguyên ngưỡng `70 %` (T070).
- Tạo [smoke-topics.mjs](../../scripts/smoke-topics.mjs), thêm bước chạy tương ứng vào job `docker` trong [ci.yml](../../.github/workflows/ci.yml) (T071), tạo script đo [measure-topics.mjs](../../scripts/measure-topics.mjs) cho SC-002/003/005/006 (T072), và thêm 4 ảnh báo cáo `docs/report/figures/005-*.png` qua `CAPTURE_FIGURES=1` trong [topics.spec.ts](../../apps/web/e2e/topics.spec.ts) (T074).
- Chạy các lệnh kiểm tra tự động của quickstart và ghi nhận điểm lệch (T075): History hiển thị `"Trò chuyện tự do"` thay vì `"Tự do"` để giữ nguyên test feature 003/004 (`FR-026`); `smoke-topics.mjs` & `measure-topics.mjs` chưa chạy trên stack thật vì Docker/WSL tắt.

**Test những gì → cách test → kết quả mong đợi**

| # | Kiểm tra gì | Lệnh | Mong đợi |
|---|---|---|---|
| 8.1 | Coverage `conversation-svc` gồm `src/{topics,vocabulary}` + test không-log mới | `npm.cmd run test:coverage --workspace=conversation-svc` | 47 suite, 434 test pass, 7 snapshot pass; 94,58 % Stmts / 81,81 % Branches / 89,92 % Funcs / 96,48 % Lines (≥ 70 %) |
| 8.2 | Tích hợp DB PostgreSQL + Contracts + Gateway + Web unit + Script tests | `npm.cmd run test --workspace=@echo-lingo/contracts; npm.cmd run test --workspace=api-gateway; npm.cmd run test --workspace=web; npm.cmd run test:scripts; npm.cmd run test:int --workspace=conversation-svc` | 111 pass; 14 suite / 72 pass; 35 suite / 108 pass; 7 suite / 18 pass; 12 pass / 3 MinIO skipped |
| 8.3 | Playwright + chụp ảnh báo cáo `005-*.png` | `cd apps/web; npx.cmd playwright test --workers=2` (`CAPTURE_FIGURES=1` cho `-g "figure"`) | 69 pass, 12 bỏ qua; chụp hình `CAPTURE_FIGURES=1` đạt 4 pass (`005-topic-*.png`, `005-vocabulary-panel.png`) |
| 8.4 | Kiểm tra cú pháp, build, typecheck, ESLint, Prettier toàn monorepo | `node --check scripts/smoke-topics.mjs; node --check scripts/measure-topics.mjs; npm.cmd run build --workspace=@echo-lingo/contracts; npm.cmd run typecheck; npx.cmd eslint .; npx.cmd prettier --check .` | 0 lỗi |

**Checkpoint**: 2026-12-13 — 8.1–8.4 đã chạy (pass). Đã chạy xong **T073 Round 1** (`PROMPT_VERSION=4`, 2026-12-12) và **T073 Round 2** (`role-play.v5.md`, `PROMPT_VERSION=5`, `TURN_DELAY_MS=8000`, `SKIP_DRAFTS=1`, kịch bản người học không tự nhét từ mục tiêu, ghi vào [metrics.md](../../docs/metrics.md)): **80/80** lượt phản hồi thành công (0 lỗi 429); **SC-002** chuyển hướng sau câu lạc đề đạt **10/10** cuộc hội thoại (0 rò rỉ AI; 9/10 sạch khen từ vựng, còn 1 câu ở *IELTS describe a person* T5 phản hồi `"That is an interesting word to use."`); **SC-003** đạt ≥ 50 % từ được AI gợi tự nhiên ở **7/10** chủ đề (6 khớp đúng chính tả + *Food and drink* dùng `favorite` thay cho `favourite`; 3 chủ đề thuyết trình/IELTS nơi chốn/nhà hàng bị kẹt ở phần đầu do script chỉ hỏi lại chung chung); **SC-005** đạt **34/34** lượt tick ≤ 1 s (100 %, trung vị 13 ms). Còn **T076** (`/speckit-converge`).

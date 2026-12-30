# 003 · text-conversation

> Spec: `specs/003-text-conversation/spec.md` · Plan: `specs/003-text-conversation/plan.md` (2026-12-05) · Backlog: `tasks/04-text-conversation.md`
> Mục tiêu: Lõi hội thoại: tạo phiên, chat với AI đóng vai bạn bản xứ, câu trả lời hiện dần (streaming), lưu lịch sử. Mọi tính năng sau (giọng nói, chủ đề, video, ảnh, MC) đều gắn vào lõi này.
> Phụ thuộc: feature 002.
> Xong khi: Tạo phiên Free talk → gửi tin → chữ hiện dần → reload trang vẫn thấy lịch sử → kết thúc phiên phát event `session.ended`.
> Trạng thái: ✅ specify ✅ plan ✅ tasks ✅ — 9/9 phase xong — 86/86 task. Converge: Converged (2026-12-09).

## Spec tóm tắt (2026-12-05)

6 user story: (1) P1 bắt đầu Free talk, AI chào trước, chat nhiều lượt; (2) P1 câu trả lời hiện dần,
bấm Dừng được; (3) P1 AI nói theo trình độ CEFR và sửa lỗi kiểu "nói lại câu đúng" (recast), không
giảng ngữ pháp; (4) P2 kết thúc phiên → phát đúng một event `session.ended`; (5) P2 trang Lịch sử,
reload không mất tin; (6) P3 mất mạng tự kết nối lại. 28 yêu cầu (FR-001…FR-028), 11 tiêu chí đo
(SC-001…SC-011). Không có câu hỏi cần làm rõ — các mặc định ghi ở mục Assumptions.

## Plan tóm tắt (2026-12-05)

- **conversation-svc** giữ phiên + tin nhắn (`conversation_db`: `sessions`, `messages`,
  `outbox_events`), chạy mỗi lượt qua pipeline (Chain of Responsibility), gọi Gemini sau interface
  `LlmProvider` (CI và máy local dùng `LLM_PROVIDER=fake`), trả SSE cho gateway.
- **api-gateway** mở Socket.IO `/conversation`, xác thực bằng access token, chuyển tiếp chữ xuống
  trình duyệt; bấm Dừng = huỷ request; giới hạn 30 tin/phút.
- Kết thúc phiên → event `session.ended` đúng một lần nhờ bảng outbox.
- **web**: `/talk` (chọn Free talk), `/talk/[sessionId]` (phòng chat), `/history`.
- Tài liệu: `research.md` (R1–R14), `data-model.md`, `contracts/conversation-api.md`,
  `quickstart.md` (7 bước kiểm tra). Cần ADR-0010 (Gemini + relay realtime). Bước 7 (đo với Gemini
  thật) cần spike SU-15 và `GEMINI_API_KEY`.

## Các phase

Từ `specs/003-text-conversation/tasks.md` (2026-12-05). Mỗi phase một nhánh, một commit.

| Phase | Nội dung | Task | Branch | Commit | Trạng thái |
|---|---|---:|---|---|---|
| 1 | Setup (thư viện, env, compose) | 5 (4 xong; T005 làm ở phase 2) | `feature-03-text-conversation-phase-01-setup` | `3bb128f` | ✅ pushed, CI xanh |
| 2 | Foundational (contracts, schema, repo, LLM giả, mode, prompt) | 17 (+T005) | `feature-03-text-conversation-phase-02-foundational` | `eb82ff9` | ✅ pushed, CI xanh |
| 3 | US1 — Bắt đầu Free talk và chat (P1) 🎯 MVP | 20 | `feature-03-text-conversation-phase-03-us1-free-talk` | `1f6f5d7` | ✅ pushed, CI xanh |
| 4 | US2 — Chữ hiện dần, bấm Dừng (P1) | 11 | `feature-03-text-conversation-phase-04-us2-streaming-stop` | `02b6ec5` | ✅ pushed, CI xanh |
| 5 | US3 — Theo trình độ, sửa lỗi nhẹ nhàng (P1) | 5 | `feature-03-text-conversation-phase-05-us3-level-recast` | `a636e21` | ✅ pushed, CI xanh |
| 6 | US4 — Kết thúc phiên + `session.ended` (P2) | 8 | `feature-03-text-conversation-phase-06-us4-end-session` | `a9cfe28` | ✅ pushed, CI xanh |
| 7 | US5 — Lịch sử (P2) | 5 | `feature-03-text-conversation-phase-07-us5-history` | `694095b` | ✅ pushed, CI xanh |
| 8 | US6 — Mất kết nối, tự nối lại (P3) | 6 | — | — | ⚪ tiếp theo |
| 9 | Polish (ADR-0010, patterns, metrics, smoke, converge) | 9 | — | — | ⚪ |

---

## Phase 1 — Setup ✅ (4/5 task; T005 dời sang T010)

**Đã làm:**
- Thêm thư viện: conversation-svc có `@google/genai` (Gemini), `opossum` (circuit breaker), Prisma 7
  (`@prisma/client`, `@prisma/adapter-pg`, `pg`, `prisma`); gateway có `@nestjs/websockets`,
  `@nestjs/platform-socket.io`, `socket.io` (+ `socket.io-client` để test); web có `socket.io-client`.
  conversation-svc có thêm lệnh `npm run test:coverage`.
- `.env.example` thêm `LLM_PROVIDER=fake` (mặc định: đối tác AI giả, không cần key), `GEMINI_API_KEY`,
  `LLM_MODEL_CHAT`, `LLM_MAX_OUTPUT_TOKENS`, `LLM_HISTORY_TURNS`, `CHAT_RATE_LIMIT_PER_MINUTE`.
- `compose.yml` truyền các biến này cho conversation-svc và gateway (`LLM_PROVIDER` mặc định `fake`,
  30 tin/phút; conversation-svc có `USER_SVC_URL` để đọc trình độ người học).
- **Dời việc**: service `conversation-db-migrate` trong compose, lệnh `db:migrate:local` ở gốc và các
  lệnh Prisma của conversation-svc chuyển sang T010 (Phase 2) — chúng cần schema và migration đầu
  tiên, làm bây giờ thì `npm test`/`npm run build` sẽ lỗi.

**Test những gì → cách test → kết quả mong đợi**

| # | Kiểm tra gì | Lệnh | Mong đợi |
|---|---|---|---|
| 1.1 | Cài được thư viện mới | `npm.cmd ci` | không lỗi |
| 1.2 | Mọi biến trong `.env.example` đều có người đọc và ngược lại | `npm.cmd run test:scripts` | 18 passed |
| 1.3 | Compose nhận biến mới | `docker compose config` (khi có Docker) → mục `conversation-svc` có `LLM_PROVIDER: fake` | như mô tả |
| 1.4 | Toàn repo vẫn xanh | `npm.cmd run build; npm.cmd run lint; npm.cmd run typecheck; npm.cmd test` | không lỗi |
| 1.5 | CI | job `node` + `docker` | xanh |

**Checkpoint:** đã chạy ngày 2026-12-05: 1.1 (qua `npm install`), 1.2, 1.4 pass tại máy; 1.3 chưa
chạy (chưa có quyền Docker trong WSL); 1.5 CI: [run 47491889284](https://github.com/ThienNguyen1992/echo-lingo/actions/runs/47491889284) xanh.

**Việc của bạn trước Phase 2–4 (không bắt buộc ngay):** chưa cần gì. Chỉ khi muốn thử Gemini thật
(Phase 4 trở đi): tạo key ở Google AI Studio, điền `GEMINI_API_KEY` và `LLM_MODEL_CHAT` vào `.env`
(spike SU-15 chọn model) rồi đặt `LLM_PROVIDER=gemini`.

---

## Phase 2 — Foundational ✅ (T005–T022)

**Đã làm:**
- **contracts**: `packages/contracts/src/conversation.ts` — dạng dữ liệu của phiên (`SessionSummary`,
  `SessionDetail`, `SessionPage` 20 dòng/trang), tin nhắn (`Message`, 3 trạng thái `complete`,
  `stopped`, `failed`), tin người học 1–1.000 ký tự sau khi bỏ khoảng trắng, mã lỗi mới
  (`SESSION_ENDED`, `REPLY_IN_PROGRESS`, `LLM_UNAVAILABLE`, `LLM_RATE_LIMITED`, `LLM_BLOCKED`) và các
  event SSE nội bộ. `socket.ts` thêm `turn:accepted`, mở rộng `reply:done`, `error`, `session:ended`.
- **Cơ sở dữ liệu**: Prisma schema + migration `0001_init` cho `sessions`, `messages`,
  `outbox_events` trong `conversation_db`. Compose có service một-lần `conversation-db-migrate`
  (conversation-svc chờ nó xong); `npm run db:migrate:local` ở gốc chạy migration của cả user-svc và
  conversation-svc; CI kiểm tra đủ 4 bảng.
- **conversation-svc**:
  - Settings mới: `USER_SVC_URL`, `LLM_PROVIDER` (mặc định `fake`), `GEMINI_API_KEY`,
    `LLM_MODEL_CHAT`, `LLM_MAX_OUTPUT_TOKENS` (256), `LLM_HISTORY_TURNS` (30).
  - Repository cho phiên, tin nhắn, outbox. Mọi lần đọc đều lọc theo chủ phiên; số thứ tự tin
    (`seq`) được cấp trong transaction.
  - `LlmProvider` và `FakeLlmProvider`. Bản giả có câu chào, câu "nói lại cho đúng" khi gặp
    "Yesterday I go…", truyện dài chạy chậm để thử nút Dừng, và các từ khoá `trigger:unavailable`,
    `trigger:rate_limited`, `trigger:blocked`, `trigger:fail_after_text` để giả lỗi.
  - `LearnerProfileClient` hỏi user-svc trình độ CEFR, mặc định A2 nếu chưa onboarding, trả 503 khi
    user-svc không trả lời.
  - Mode Free talk (Strategy + registry), các file prompt `prompts/*.v1.md` và `PromptBuilder`
    (thứ tự: persona → trình độ → cách sửa lỗi → độ dài → an toàn → mode).
  - Test support: repository trong bộ nhớ và `createTestApp()`.
- **Lệch so với tasks.md**:
  - Lỗi của model được **ném ra** (`LlmError`), không phát thành event; data-model.md và research
    đã cập nhật.
  - `MessagingModule` (RabbitMQ) chưa đăng ký; sẽ đăng ký cùng outbox relay ở T063 (phase 6).
  - `test:int` chưa thêm vì chưa có test tích hợp.

**Test những gì → cách test → kết quả mong đợi**

| # | Kiểm tra gì | Lệnh | Mong đợi |
|---|---|---|---|
| 2.1 | Contracts hội thoại (độ dài tin, trạng thái, trang 20, payload socket) | `npm.cmd test --workspace=@echo-lingo/contracts` | 4 file test pass |
| 2.2 | conversation-svc: LLM giả, client hồ sơ, mode + prompt, app khởi động với repo trong bộ nhớ, migration khớp schema | `npm.cmd test --workspace=conversation-svc` | 6 suite, 26 test pass |
| 2.3 | Migration chạy trên Postgres local | `npm.cmd run db:migrate:local` (cần `.env` có `CONVERSATION_DB_URL` và DB `conversation_db`) | user-svc rồi conversation-svc báo đã áp dụng / "No pending migrations" |
| 2.4 | Compose tạo bảng | `docker compose up -d --wait`, rồi `docker compose exec postgres psql -U postgres -d conversation_db -c "\dt"` (khi có Docker) | có `sessions`, `messages`, `outbox_events`, `_prisma_migrations` |
| 2.5 | Toàn repo | `npm.cmd run build; npm.cmd run lint; npm.cmd run typecheck; npm.cmd test; npm.cmd run test:scripts` | không lỗi |
| 2.6 | CI | job `node`, `contracts`, `docker` (bước "conversation-db-migrate applied the schema") | xanh |

**Checkpoint:** đã chạy ngày 2026-12-05: 2.1, 2.2, 2.5 pass tại máy; 2.3 và 2.4 chưa chạy (Postgres
local chưa có `conversation_db` cho role `conversation_svc`, chưa có quyền Docker trong WSL);
2.6 CI: [run 47494180014](https://github.com/ThienNguyen1992/echo-lingo/actions/runs/47494180014) xanh.

**Việc của bạn:** chưa có gì bắt buộc. Muốn thử 2.3 trên máy: tạo role `conversation_svc` và
database `conversation_db` trong Postgres local (như đã làm cho `user_db`), điền `CONVERSATION_DB_URL`
trong `.env`, rồi chạy lệnh ở dòng 2.3.

---

## Phase 3 — US1: Bắt đầu Free talk và chat ✅ (T023–T042) 🎯 MVP

**Đã làm:**
- **conversation-svc**:
  - `POST /sessions` tạo phiên Free talk. Trình độ CEFR lấy từ user-svc rồi giữ cố định trong
    phiên, kèm phiên bản prompt. Bạn AI viết câu chào (tin số 1); nếu AI lỗi, phiên vẫn được tạo
    và trả về `openerError`.
  - `GET /sessions/:id` trả phiên kèm toàn bộ tin nhắn. Phiên của người khác trả 404, giống như
    phiên không tồn tại.
  - `POST /sessions/:id/turns` (nội bộ, chỉ gateway gọi) trả SSE: `accepted` → `delta`… → `done`.
    Mỗi lượt chạy qua chuỗi bước (Chain of Responsibility): kiểm tra chữ → lấy lịch sử → lưu tin
    người học → AI trả lời → lưu câu trả lời và tăng `turnCount`.
  - Mỗi phiên chỉ chạy một câu trả lời một lúc (409 `REPLY_IN_PROGRESS`); phiên đã kết thúc trả
    409 `SESSION_ENDED`. Nếu AI lỗi giữa chừng, luồng kết thúc bằng `error` và tin người học vẫn
    được giữ.
- **api-gateway**:
  - Socket.IO `/conversation`: kết nối phải có access token hợp lệ.
  - `session:join` kiểm tra chủ phiên. `turn:text` chuyển tiếp lượt sang conversation-svc và đẩy
    `turn:accepted`, `reply:delta`, `reply:done` tới mọi tab của phiên.
  - Giới hạn 30 tin/phút/người (`CHAT_RATE_LIMIT_PER_MINUTE`).
  - `POST /api/sessions/:id/turns` từ ngoài trả 404.
- **web**:
  - `/talk` có thẻ "Trò chuyện tự do" và nút **Bắt đầu**.
  - `/talk/<id>` là phòng chat: avatar Sam, tin nhắn hai phía kèm giờ, chữ AI hiện dần, ô nhập
    1–1.000 ký tự (Enter gửi, Shift+Enter xuống dòng; khoá khi AI đang trả lời), lỗi hiện bằng
    tiếng Việt.
- **Lệch so với tasks.md**:
  - Token sai khi kết nối socket → bị từ chối bằng `connect_error` (mã `UNAUTHENTICATED`), không
    phải sự kiện `error`; contract đã cập nhật.
  - Câu chào được 15 s nhưng proxy gateway chỉ chờ 10 s. Với AI giả không sao; xử lý ở Phase 4
    khi dùng Gemini.

**Test những gì → cách test → kết quả mong đợi**

| # | Kiểm tra gì | Lệnh / thao tác | Mong đợi |
|---|---|---|---|
| 3.1 | conversation-svc: tạo phiên, câu chào, lỗi câu chào, 400/401/404/503; lượt chat SSE, 400/404/409, lỗi AI; thứ tự chuỗi bước | `npm.cmd test --workspace=conversation-svc` | 9 suite, 39 test pass |
| 3.2 | gateway: token sai bị từ chối, không vào được phiên người khác, chuyển tiếp tới mọi tab, tin thứ 31 trong phút → `RATE_LIMITED`, đường `/turns` công khai → 404; đọc SSE bị cắt khúc | `npm.cmd test --workspace=api-gateway` | 39 test pass |
| 3.3 | web: reducer của phòng chat | `npm.cmd test --workspace=web` | pass (7 test mới) |
| 3.4 | web end-to-end (gateway giả): Bắt đầu → thấy câu chào → gửi → thấy câu trả lời; ô nhập chặn > 1.000 ký tự | `npm.cmd run test:e2e --workspace=web` | 19 passed |
| 3.5 | Chạy thật trên máy (quickstart bước 1) | Postgres local có `conversation_db`, `.env` có `LLM_PROVIDER=fake`; `npm.cmd run db:migrate:local`, rồi `npm.cmd run dev:local`; đăng nhập → **Luyện nói** → **Bắt đầu** → gõ "Yesterday I go to the market" | Thấy câu chào của Sam; câu trả lời hiện dần và có "went"; reload trang vẫn còn tin nhắn |
| 3.6 | Toàn repo | `npm.cmd run build; npm.cmd run lint; npm.cmd run typecheck; npm.cmd test; npm.cmd run test:scripts` | không lỗi |
| 3.7 | CI | job `node` (gồm Playwright), `contracts`, `docker` | xanh |

**Checkpoint:** đã chạy ngày 2026-12-05: 3.1–3.4 và 3.6 pass tại máy. 3.5 chưa chạy (Postgres local
chưa có `conversation_db`, xem "Việc của bạn" ở Phase 2). 3.7 CI: [run 47519500468](https://github.com/ThienNguyen1992/echo-lingo/actions/runs/47519500468) xanh.

## Phase 4 — US2: Chữ hiện dần, bấm Dừng ✅ (T043–T053)

**Đã làm:**
- **conversation-svc**:
  - `GeminiProvider`: gọi Gemini thật theo luồng (`generateContentStream`), dừng được bằng
    `abortSignal`, giới hạn `LLM_MAX_OUTPUT_TOKENS`. Bị chặn vì an toàn → `LLM_BLOCKED`; 429 →
    `LLM_RATE_LIMITED`; lỗi mạng / 5xx → `LLM_UNAVAILABLE`. Log chỉ ghi số token, không ghi chữ.
  - `ResilientLlmProvider` (Decorator) bọc Gemini: chờ chữ đầu tiên tối đa 15 s, thử lại 2 lần
    (chỉ trước chữ đầu tiên), tôn trọng `retry-after` ≤ 5 s, ngắt mạch (opossum) sau 5 lỗi.
  - Bấm Dừng (request bị đóng) → phần chữ đã có được lưu với trạng thái `stopped`
    (`CANCELLED`) trong vòng 1 s. AI lỗi trước khi có chữ → không lưu tin AI, gửi `error`; lỗi
    sau khi đã có chữ → lưu `stopped`, gửi `done` rồi `error`.
- **api-gateway**:
  - `turn:cancel` huỷ lượt đang chạy rồi gửi `reply:done {state:'stopped'}` tới mọi tab (kèm
    tin đã lưu nếu có).
  - Gửi tin khi AI đang trả lời → `REPLY_IN_PROGRESS`.
  - `POST /api/sessions` được chờ 20 s (câu chào được 15 s), xử lý ghi chú của Phase 3.
- **web**:
  - Khi AI đang trả lời, nút **Gửi** đổi thành **Dừng**. Bấm Dừng thì phần chữ đã hiện được giữ
    lại với nhãn **Đã dừng** và ô nhập mở lại.
  - Thông báo lỗi tiếng Việt cho từng mã lỗi (`messages.ts`, trước là `conversation-copy.ts`).
- **Lệch so với tasks.md**: AI giả không bọc Decorator (để test không thử lại / ngắt mạch);
  gateway đọc lại phiên để lấy tin đã dừng; chỉ tắt "thinking" với model flash. Chi tiết ở
  "Phase 4 notes" trong tasks.md.

**Test những gì → cách test → kết quả mong đợi**

| # | Kiểm tra gì | Lệnh / thao tác | Mong đợi |
|---|---|---|---|
| 4.1 | conversation-svc: Dừng lưu `stopped` trong 1 s; lỗi trước/sau khi có chữ; map `LLM_BLOCKED`, `LLM_RATE_LIMITED`; Decorator (thử lại, retry-after, ngắt mạch); GeminiProvider với SDK giả | `npm.cmd test --workspace=conversation-svc` | 60 test pass |
| 4.2 | gateway: đang trả lời mà gửi tiếp → `REPLY_IN_PROGRESS`; `turn:cancel` → `reply:done` stopped kèm tin đã lưu trong 1 s; lỗi từ conversation-svc được chuyển tiếp | `npm.cmd test --workspace=api-gateway` | 42 test pass |
| 4.3 | web: reducer (Dừng, tin dừng tại chỗ), thông báo lỗi tiếng Việt | `npm.cmd test --workspace=web` | 29 pass |
| 4.4 | web end-to-end (gateway giả): "Tell me a long story" → bấm **Dừng** → phần chữ còn lại, nhãn "Đã dừng", ô nhập mở; tin bị chặn → thông báo lỗi, tin người học vẫn còn | `npm.cmd run test:e2e --workspace=web` | 21 passed |
| 4.5 | Chạy thật với AI giả (quickstart bước 2) | `npm.cmd run dev:local` (`LLM_PROVIDER=fake`); vào phòng chat, gõ "Tell me a long story", bấm **Dừng** giữa chừng; gõ "trigger:blocked" | Chữ dừng ngay, có nhãn "Đã dừng", reload vẫn còn; tin "trigger:blocked" hiện thông báo lỗi |
| 4.6 | Chạy với Gemini thật (không bắt buộc) | `.env`: `LLM_PROVIDER=gemini`, `GEMINI_API_KEY`, `LLM_MODEL_CHAT`; chat như 4.5 | Câu trả lời hiện dần; Dừng được |
| 4.7 | Toàn repo | `npm.cmd run build; npm.cmd run lint; npm.cmd run typecheck; npm.cmd test; npm.cmd run test:scripts` | không lỗi |
| 4.8 | CI | job `node` (gồm Playwright), `contracts`, `docker` | xanh |

**Checkpoint:** đã chạy ngày 2026-12-05: 4.1–4.4 và 4.7 pass tại máy. 4.5–4.6 chưa chạy (cần
`conversation_db` local; 4.6 cần key Gemini). 4.8 CI: [run 47521077754](https://github.com/ThienNguyen1992/echo-lingo/actions/runs/47521077754) xanh.

## Phase 5 — US3: Theo trình độ, sửa lỗi nhẹ nhàng ✅ (T054–T058)

**Đã làm:**
- **Prompt mới** (`apps/conversation-svc/prompts/`):
  - `levels.v1.md`: mỗi trình độ A1–C2 có quy tắc riêng về từ vựng, độ dài câu, thành ngữ, kiểu
    câu hỏi. Bạn AI chỉ nhận phần của đúng trình độ người học.
  - `correction.v1.md`: khi người học sai, Sam nói lại câu đúng một cách tự nhiên trong câu trả lời
    (recast), không giảng ngữ pháp, không dùng "mistake / wrong / incorrect", không bịa lỗi khi câu
    đã đúng; có ví dụ.
- **Phiên bản prompt** lên 2: phiên mới lưu `free@2`. Mỗi phần lấy file mới nhất không vượt quá
  phiên bản bộ prompt.
- Trình độ được giữ cố định trong phiên: người học đổi trình độ ở hồ sơ thì phiên cũ vẫn dùng
  trình độ cũ, phiên mới dùng trình độ mới.
- `docs/metrics.md`: 20 câu mẫu (10 câu có một lỗi, 10 câu để so A2 với C1) và bảng chấm tay cho
  SC-004–SC-006 khi chạy Gemini thật (làm ở Phase 9, T083).
- **Lệch so với tasks.md**: file prompt mới vẫn tên `.v1.md`; số phiên bản nằm ở bộ prompt. Chi
  tiết ở "Phase 5 notes" trong tasks.md.

**Test những gì → cách test → kết quả mong đợi**

| # | Kiểm tra gì | Lệnh / thao tác | Mong đợi |
|---|---|---|---|
| 5.1 | Prompt cho từng trình độ A1–C2 (snapshot): chỉ có phần của đúng trình độ, luôn có quy tắc sửa lỗi, độ dài, an toàn, chỉ tiếng Anh; chọn đúng file theo phiên bản | `npm.cmd test --workspace=conversation-svc -- prompt-builder` | 10 test pass, 6 snapshot pass |
| 5.2 | Trình độ cố định trong phiên; phiên mới theo trình độ mới; câu "Yesterday I go…" được trả lời có "went", không có "mistake/wrong/incorrect" | `npm.cmd test --workspace=conversation-svc -- level-and-recast` | 2 test pass |
| 5.3 | Toàn bộ conversation-svc | `npm.cmd test --workspace=conversation-svc` | 14 suite, 72 test pass |
| 5.4 | Chạy thật với AI giả | `npm.cmd run dev:local`; trình độ A2 → bắt đầu Free talk → gõ "Yesterday I go to the market with my mom"; đổi trình độ sang C1 ở Cài đặt, gõ thêm một câu trong phiên cũ rồi mở phiên mới | Câu trả lời có "went"; phiên cũ vẫn ghi A2, phiên mới ghi C1 |
| 5.5 | Chấm chất lượng với Gemini thật (SC-004–SC-006) | làm theo `docs/metrics.md` | để Phase 9 (T083) |
| 5.6 | Toàn repo | `npm.cmd run build; npm.cmd run lint; npm.cmd run typecheck; npm.cmd test; npm.cmd run test:scripts` | không lỗi |
| 5.7 | CI | job `node`, `contracts`, `docker` | xanh |

**Checkpoint:** đã chạy ngày 2026-12-06: 5.1–5.3 và 5.6 pass tại máy. 5.4 chưa chạy (cần
`conversation_db` local). 5.7 CI: [run 47621326774](https://github.com/ThienNguyen1992/echo-lingo/actions/runs/47621326774) xanh.

## Phase 6 — US4: Kết thúc phiên + `session.ended` ✅ (T059–T066)

**Đã làm:**
- **conversation-svc**:
  - `POST /sessions/:id/end` kết thúc phiên đúng một lần: đổi trạng thái sang `ended`, lưu giờ kết
    thúc, thời lượng (giây) và số lượt. Gọi lần hai trả lại đúng các giá trị cũ. Phiên của người
    khác → 404. Sau khi kết thúc, gửi tin → 409 `SESSION_ENDED`.
  - Sự kiện `session.ended` được ghi vào bảng `outbox_events` **trong cùng transaction** với việc
    kết thúc phiên (Transactional Outbox), nên không bao giờ mất sự kiện. Nhiều lệnh End cùng lúc
    vẫn chỉ ra một sự kiện.
  - `OutboxRelay` đọc các sự kiện chưa gửi (cũ trước), gửi lên RabbitMQ `english.events` rồi đánh
    dấu đã gửi. Broker lỗi thì giữ nguyên và thử lại sau 5 s hoặc sau lần End kế tiếp.
- **nest-common**: `EventPublisher.publishEnvelope` (gửi envelope đã lưu, giữ eventId) và
  `MessagingModule.forRootAsync`.
- **api-gateway**: `session:end` dừng câu trả lời đang chạy (nếu có), gọi End rồi báo
  `session:ended { durationSec, turnCount }` cho mọi tab của phiên.
- **web**: nút **Kết thúc** ở đầu phòng chat, hỏi lại bằng hộp thoại ("Tiếp tục nói" / "Kết
  thúc"). Sau khi kết thúc: ô nhập biến mất, hiện "Cuộc trò chuyện đã kết thúc · 5 phút 42 giây ·
  3 lượt"; mở lại phiên đã kết thúc cũng chỉ xem được.
- **CI**: thêm bước chạy test tích hợp conversation-svc trên PostgreSQL thật (job `docker`).
- **Lệch so với tasks.md**: xem "Phase 6 notes" trong tasks.md (cổng `OutboxPublisher`, sửa
  nest-common, test thay connection manager của RabbitMQ).

**Test những gì → cách test → kết quả mong đợi**

| # | Kiểm tra gì | Lệnh / thao tác | Mong đợi |
|---|---|---|---|
| 6.1 | End: trạng thái, thời lượng, số lượt, một dòng outbox; gọi lại không đổi; gửi tin sau End → 409; phiên người khác → 404; relay gửi và đánh dấu | `npm.cmd test --workspace=conversation-svc -- end` | 5 test pass |
| 6.2 | OutboxRelay: đúng thứ tự, giữ dòng khi broker lỗi rồi thử lại, chạy theo giờ | `npm.cmd test --workspace=conversation-svc -- outbox-relay` | 5 test pass |
| 6.3 | Toàn bộ conversation-svc | `npm.cmd test --workspace=conversation-svc` | 16 suite, 82 test pass |
| 6.4 | Trên PostgreSQL thật: End đồng thời → 1 sự kiện; seq đúng khi ghi đồng thời; lọc theo chủ | cần `conversation_db`: `$env:CONVERSATION_DB_TEST_URL="<URL conversation_db>"; npm.cmd run test:int --workspace=conversation-svc` | 4 test pass (CI chạy ở job `docker`) |
| 6.5 | gateway: `session:end` tới mọi tab; End khi đang trả lời → `reply:done` stopped rồi `session:ended`; phiên chưa join → `NOT_FOUND` | `npm.cmd test --workspace=api-gateway` | 45 test pass |
| 6.6 | web: reducer kết thúc, định dạng thời lượng | `npm.cmd test --workspace=web` | 35 pass |
| 6.7 | web end-to-end: Kết thúc → Tiếp tục nói (vẫn chat được) → Kết thúc thật (chỉ xem); mở phiên đã kết thúc | `npm.cmd run test:e2e --workspace=web` | 23 passed |
| 6.8 | Chạy thật (quickstart bước 5) | `npm.cmd run dev:local`; chat vài câu → **Kết thúc** → xác nhận; reload; xem bảng `outbox_events` | Hiện tóm tắt, không gửi được nữa; reload vẫn vậy; có 1 dòng `session.ended` đã có `published_at` (khi RabbitMQ chạy) |
| 6.9 | Toàn repo | `npm.cmd run build; npm.cmd run lint; npm.cmd run typecheck; npm.cmd test; npm.cmd run test:scripts` | không lỗi |
| 6.10 | CI | job `node`, `contracts`, `docker` (bước "conversation-svc repositories on PostgreSQL") | xanh |

**Checkpoint:** đã chạy ngày 2026-12-06: 6.1–6.3, 6.5–6.7 và 6.9 pass tại máy. 6.4 và 6.8 chưa
chạy tại máy (chưa có `conversation_db` local). 6.10 CI: [run 47622984519](https://github.com/ThienNguyen1992/echo-lingo/actions/runs/47622984519) xanh (gồm test tích hợp trên PostgreSQL).

## Phase 7 — US5: Xem lại các cuộc trò chuyện ✅ (T067–T071)

**Đã làm:**
- **conversation-svc**: `GET /sessions?page=` trả các cuộc trò chuyện của chính người học, mới nhất
  trước, 20 mỗi trang, kèm `total`. `page` phải là số nguyên ≥ 1 (mặc định 1), sai → 400. Trang
  vượt quá cuối trả danh sách rỗng. `GET /sessions/:id` trả đủ tin nhắn theo `seq`, kể cả tin đã
  dừng; phiên của người khác → 404.
- **web**:
  - Trang **Lịch sử** (`/history`): mỗi dòng có chế độ, ngày giờ bắt đầu, thời lượng (khi đã kết
    thúc), số lượt và nhãn "Đang mở" / "Đã kết thúc"; bấm vào để mở lại. Có nút Trang trước/sau.
  - Chưa có cuộc trò chuyện nào → hiện lời nhắn và nút **Bắt đầu trò chuyện tự do**.
  - Mở lại luôn tải lại tin nhắn mới nhất (không bị trùng); phiên đã kết thúc chỉ xem; phiên
    không tồn tại hoặc của người khác → "Không tìm thấy cuộc trò chuyện này."
  - Kết thúc một phiên thì danh sách được làm mới ngay.
- **Lệch so với tasks.md**: xem "Phase 7 notes" trong tasks.md.

**Test những gì → cách test → kết quả mong đợi**

| # | Kiểm tra gì | Lệnh / thao tác | Mong đợi |
|---|---|---|---|
| 7.1 | Danh sách: chỉ của mình, mới nhất trước, 20/trang, `total`, rỗng, `page` sai → 400; mở lại đủ tin kể cả tin dừng; người khác → 404 | `npm.cmd test --workspace=conversation-svc -- history` | 7 test pass |
| 7.2 | Toàn bộ conversation-svc | `npm.cmd test --workspace=conversation-svc` | 17 suite, 89 test pass |
| 7.3 | web end-to-end: danh sách + phân trang (25 phiên → 20 + 5), trạng thái rỗng, mở từ danh sách rồi reload không trùng tin, phiên không có → thông báo | `npm.cmd run test:e2e --workspace=web` | 27 passed |
| 7.4 | Chạy thật (quickstart bước 3) | `npm.cmd run dev:local`; tạo vài cuộc trò chuyện, kết thúc một cái; vào **Lịch sử** | Mới nhất ở trên; đúng nhãn và số lượt; bấm vào mở lại đủ tin nhắn; phiên đã kết thúc không gõ được |
| 7.5 | Toàn repo | `npm.cmd run build; npm.cmd run lint; npm.cmd run typecheck; npm.cmd test; npm.cmd run test:scripts` | không lỗi |
| 7.6 | CI | job `node`, `contracts`, `docker` | xanh |

**Checkpoint:** đã chạy ngày 2026-12-08: 7.1–7.3 và 7.5 pass tại máy (lần chạy Playwright đầu tiên
ngay sau build có 2 test lỗi, chạy lại 3 lần liên tiếp đều 27/27 pass). 7.4 chưa chạy (chưa có
`conversation_db` local). 7.6 CI: [run 48076962955](https://github.com/ThienNguyen1992/echo-lingo/actions/runs/48076962955) xanh.

## Phase 8 — US6: Mất kết nối vẫn trò chuyện tiếp ✅ (T072–T077)

**Đã làm:**
- **api-gateway**:
  - Mỗi sự kiện trên socket đều kiểm tra hạn của token; hết hạn → `error UNAUTHENTICATED` rồi ngắt.
  - Gateway nhớ socket nào đã bắt đầu lượt trả lời; socket đó mất kết nối giữa chừng thì huỷ lời
    gọi lên conversation-svc (tin lưu là "đã dừng") và các tab khác của cùng phiên nhận `reply:done`.
  - Socket.IO ping mỗi 3 giây, chờ tối đa 2 giây → mất mạng "im lặng" cũng được phát hiện trong 5 giây.
- **web**:
  - Mất kết nối (socket đứt hoặc trình duyệt báo `offline`) → hiện băng **"Mất kết nối. Đang thử kết
    nối lại…"**, không gửi được tin (ô nhập vẫn gõ được), đang trả lời dở thì bỏ phần chữ dở.
  - Tự nối lại; mỗi lần nối lại thì vào lại phòng, đọc lại cuộc trò chuyện đã lưu và thay danh sách
    (không trùng, không mất tin). Token hết hạn → làm mới token rồi nối lại.
  - Nối lại xong băng biến mất, gửi tin tiếp bình thường.
- **Lệch so với tasks.md**: xem "Phase 8 notes" trong tasks.md.

**Test những gì → cách test → kết quả mong đợi**

| # | Kiểm tra gì | Lệnh / thao tác | Mong đợi |
|---|---|---|---|
| 8.1 | Store: nối lại, `snapshot` thay danh sách không trùng, bỏ phần chữ dở | `npm.cmd test --workspace=web` | 40 test pass |
| 8.2 | Gateway: token hết hạn trên socket đang mở → `UNAUTHENTICATED` + ngắt; người gửi mất kết nối giữa lượt → huỷ, tab khác nhận `reply:done` stopped | `npm.cmd test --workspace=api-gateway -- conversation-stop` | 6 test pass; cả gateway 47 test |
| 8.3 | web end-to-end: ngắt socket 6 giây → băng hiện, không gửi được, tự nối lại, băng tắt, danh sách không trùng, gửi tin tiếp được | `npm.cmd run test:e2e --workspace=web` | 28 passed |
| 8.4 | Chạy thật (quickstart bước 4) | `npm.cmd run dev:local`; mở một cuộc trò chuyện, tắt mạng (DevTools → Offline) vài giây rồi bật lại | Băng hiện ngay; bật mạng lại thì băng tắt, tin nhắn đủ và không trùng, gửi tiếp được |
| 8.5 | Toàn repo | `npm.cmd run build; npm.cmd run lint; npm.cmd run typecheck; npm.cmd test; npm.cmd run test:scripts` | không lỗi |
| 8.6 | CI | job `node`, `contracts`, `docker` | xanh |

**Checkpoint:** đã chạy ngày 2026-12-08: 8.1–8.3 và 8.5 pass tại máy (lần chạy Playwright đầu tiên
có 1 test cũ lỗi ngay sau build; chạy lại 2 lần đều 28/28 pass). 8.4 chưa chạy (chưa có
`conversation_db` local). 8.6 CI: [run 48080298884](https://github.com/ThienNguyen1992/echo-lingo/actions/runs/48080298884) xanh.

## Phase 9 — Polish ✅ (T078–T086 xong)

**Đã làm:**
- **Tài liệu**: ADR-0010 (`docs/adr/0010-llm-and-realtime-relay.md`: Gemini sau `LlmProvider`, relay
  SSE + Socket.IO, outbox) và 9 mẫu thiết kế mới trong `docs/patterns.md`.
- **Log không chứa nội dung tin nhắn / khoá model** (FR-027): test chạy cả luồng (tin thường, lượt
  lỗi, lượt bị dừng, kết thúc) rồi kiểm tra log.
- **Độ phủ** conversation-svc (`sessions, turns, modes, prompts, llm`): 96 % câu lệnh, 82 % nhánh,
  ngưỡng 70 % và có bước CI riêng. Sửa cấu hình độ phủ đang trỏ nhầm thư mục của user-svc.
- **Smoke toàn hệ thống** `scripts/smoke-conversation.mjs` + bước CI `docker`: tạo phiên → chat qua
  socket → Dừng → kết thúc → Lịch sử → đúng một `session.ended` trên queue tạm.
- **Ảnh chụp** màn hình (phòng chat, đang trả lời, đã dừng, hộp thoại kết thúc, đã kết thúc, Lịch
  sử) trong `docs/report/figures/`, tạo bằng `CAPTURE_FIGURES=1 npx playwright test e2e/figures.spec.ts`.
- **Smoke tìm ra một lỗi thật**: test tích hợp để lại các dòng outbox giả (không có `type`) trong
  `conversation_db`; relay gửi từ dòng cũ nhất nên dừng mãi ở đó. Test giờ tự xoá dòng của mình và có
  thêm test "envelope đã lưu đọc lại vẫn hợp lệ".
- **T085 — chạy quickstart tại máy (2026-12-08)**: Postgres local + model giả, đăng ký một người học thử trên
  trình duyệt. Bước 1–4 và 5.1 đạt đúng như quickstart: chào bằng "?", sửa lỗi kiểu nói lại ("went"), tin
  rỗng/quá 1.000 ký tự bị chặn, Dừng ra "Đã dừng", lỗi thân thiện, tải lại không mất tin, Lịch sử, người
  học khác mở → 404, mất kết nối → băng hiện rồi tự tắt, kết thúc → "10 phút 54 giây · 2 lượt", chỉ xem.
  **Chưa chạy được**: 5.2 (chưa có RabbitMQ; trong `conversation_db` có đúng một dòng `session.ended`,
  chưa publish) và bước 7 (Gemini thật, T083).
- **Lỗi tìm ra và đã sửa**: `npm run dev:local` bị chạy đua với `tsup --watch` (xoá `dist` đúng lúc các
  watcher Nest biên dịch) nên user-svc và conversation-svc khởi động với lỗi TS7016. Hai script `dev` của
  contracts và nest-common giờ dùng `tsup --watch --no-clean`; chạy lại `dev:local` thấy 0 lỗi.
- **T086 — converge (2026-12-09)**: Converged, không thêm task (mọi FR/SC đều có code và test hoặc số đo).
- **T083 — đo Gemini thật (2026-12-09)**: `gemini-2.5-flash` (từ 2026-12-01 Google trả lời bằng `gemini-3.5-flash-lite`), `scripts/measure-conversation.mjs` (2 cấp A2/C1 × 20
  câu, cách nhau 7 giây). SC-002: 37/38 lượt có chữ đầu trong 3 giây (97,4 %, trung vị 0,9 giây) → đạt. SC-004:
  38/40 câu ≤ 3 câu (95 %), 36/40 kết thúc bằng câu hỏi (90 %) → đạt. SC-005: 17/20 có dạng đã sửa (85 %), 0
  giảng ngữ pháp → đạt. SC-006: A2 ngắn hơn C1 ở 9/10 cặp (10,5 so với 14,6 từ/câu) → đạt. Chạy dồn (1,5
  giây/tin) thì SC-002 chỉ 42 % do giới hạn tốc độ của key miễn phí. 3/80 câu trả lời bị cắt giữa chừng vì
  lỗi model (giữ lại thành "đã dừng", đúng thiết kế). Chi tiết trong `docs/metrics.md`; **người dùng vẫn cần
  đọc thử các câu trả lời để chấm độ tự nhiên**.

**Test những gì → cách test → kết quả mong đợi**

| # | Kiểm tra gì | Lệnh / thao tác | Mong đợi |
|---|---|---|---|
| 9.1 | Log không có nội dung tin nhắn / khoá | `npm.cmd test --workspace=conversation-svc -- no-message-text` | 1 test pass |
| 9.2 | Độ phủ conversation-svc ≥ 70 % | `npm.cmd run test:coverage --workspace=conversation-svc` | 90 test pass, bảng độ phủ ≥ 70 % |
| 9.3 | Ảnh chụp | `$env:CAPTURE_FIGURES=1; npm.cmd run test:e2e --workspace=web -- figures` | 4 passed, 6 file `003-*.png` |
| 9.4 | Smoke toàn hệ thống | CI job `docker`, bước "Conversation through the gateway" | tất cả dòng `ok`, kết thúc "conversation smoke test passed" |
| 9.5 | Toàn repo | `npm.cmd run build; npm.cmd run lint; npm.cmd run typecheck; npm.cmd test; npm.cmd run test:scripts` | không lỗi |
| 9.6 | CI | job `node`, `contracts`, `docker` | xanh |
| 9.7 | Đo Gemini thật (SC-002, SC-004–SC-006) | `$env:GEMINI_API_KEY=$null; $env:DELAY_MS=7000; node scripts/measure-conversation.mjs` (dịch vụ chạy với `LLM_PROVIDER=gemini`) | SC-002 ≥ 90 % trong 3 giây; SC-004–006 đạt (xem `docs/metrics.md`) |
| 9.8 | Quickstart tại máy (T085) | `npm.cmd run dev:local`, làm bước 1–5 trong `quickstart.md` | đạt như mô tả (5.2 cần RabbitMQ) |

**Checkpoint:** đã chạy ngày 2026-12-08: 9.1–9.3 và 9.5 pass tại máy; 9.7 chạy ngày 2026-12-09 (đạt). 9.4 chưa chạy được tại máy
(cần Docker); 9.4 và 9.6 CI: [run 48101326543](https://github.com/ThienNguyen1992/echo-lingo/actions/runs/48101326543) xanh (gồm smoke conversation).

## Thêm sau Phase 9 — provider Ollama (model chạy local) ✅

Branch `feature-03-text-conversation-ollama-provider` (1 commit, tách khỏi 9 phase của spec; **chưa push**).

- `LLM_PROVIDER=ollama` + `LLM_MODEL_CHAT` (tag model đã pull) + `OLLAMA_URL` (mặc định `http://localhost:11434`);
  `OllamaProvider` gọi `POST /api/chat` (stream), bọc `ResilientLlmProvider` với timeout chữ đầu 60 giây
  vì lần gọi đầu phải load model.
- Chạy thật 2026-12-09 với `qwen2.5:7b` (RTX 5050 8 GB): 40/40 câu xong, chữ đầu trung vị 0,17 giây;
  ≤ 3 câu 62,5 %, có dạng đã sửa 55 % — kém Gemini (95 % / 85 %), nên dùng để dev offline, không thay Gemini khi demo.
- Test: `npm.cmd test --workspace=conversation-svc -- ollama fake-llm` (pass); chạy tay: `ollama pull qwen2.5:7b`,
  đặt `LLM_PROVIDER=ollama`, `LLM_MODEL_CHAT=qwen2.5:7b` trong `.env`, `npm.cmd run dev:local`.

## Thêm sau — trò chuyện đa dạng, theo dõi AI, dự phòng (2026-12-30) ✅

Nhánh `final`. Số đo và cách đo: `docs/metrics.md`.

- **Câu trả lời đa dạng** (prompt v28): kể chuyện, hỏi, an ủi, trả lời thẳng, tuỳ người học đang bí, hỏi, kể dài hay buồn
  (`src/turns/moves/`); không còn lúc nào cũng khen rồi hỏi.
- **Giữ trình độ**: từ B1 trở lên, câu quá ngắn thì lượt sau được nhắc nói dài hơn (`scripts/eval-talks.mjs`).
- **Chặn chữ Trung** khi dùng Ollama; người học nhắn tiếng Việt vẫn được trả lời bằng tiếng Anh.
- **Dự phòng**: đặt `LLM_FALLBACK_MODEL` thì Ollama trả lời khi Gemini lỗi hoặc hết lượt.
- **Theo dõi AI**: `GET /api/ai/activity` và bảng trên trang `/status` (số lần gọi, thời gian, lỗi, chuyển sang dự phòng).
- **Chạm vào từ** trong câu của AI để xem nghĩa và lưu vào Ôn tập.

| # | Kiểm tra gì | Lệnh / thao tác | Mong đợi |
|---|---|---|---|
| T.1 | Test tự động | `npm.cmd test --workspace=conversation-svc` | 1554 pass |
| T.2 | Trò chuyện | nhắn "I don't know." rồi "Can you tell me a story?" | câu hỏi dễ hơn, rồi một câu chuyện dài |
| T.3 | Theo dõi AI | mở `http://localhost:3000/status` sau vài lượt nói | thấy số lần gọi và thời gian |

**Chưa kiểm:** người học thật; phần lớn chỉ đo với `qwen2.5-echo`.

**Dọn code (2026-12-30):** `conversation-view.tsx` tách thêm `message-list.tsx` và `chat-footer.tsx`; thẻ ảnh/video và hàm đếm từ chỉ còn một chỗ.

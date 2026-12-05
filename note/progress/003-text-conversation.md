# 003 · text-conversation

> Spec: `specs/003-text-conversation/spec.md` · Plan: `specs/003-text-conversation/plan.md` (2026-12-05) · Backlog: `tasks/04-text-conversation.md`
> Mục tiêu: Lõi hội thoại: tạo phiên, chat với AI đóng vai bạn bản xứ, câu trả lời hiện dần (streaming), lưu lịch sử. Mọi tính năng sau (giọng nói, chủ đề, video, ảnh, MC) đều gắn vào lõi này.
> Phụ thuộc: feature 002.
> Xong khi: Tạo phiên Free talk → gửi tin → chữ hiện dần → reload trang vẫn thấy lịch sử → kết thúc phiên phát event `session.ended`.
> Trạng thái: 🟡 specify ✅ plan ✅ tasks ✅ — 1/9 phase, 4/86 task. Phase tiếp theo: **2 (Foundational)**.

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
| 1 | Setup (thư viện, env, compose) | 5 (4 xong; T005 dời sang T010) | `feature-03-text-conversation-phase-01-setup` | `3bb128f` | ✅ pushed, CI xanh |
| 2 | Foundational (contracts, schema, repo, LLM giả, mode, prompt) | 17 | — | — | ⚪ tiếp theo |
| 3 | US1 — Bắt đầu Free talk và chat (P1) 🎯 MVP | 20 | — | — | ⚪ |
| 4 | US2 — Chữ hiện dần, bấm Dừng (P1) | 11 | — | — | ⚪ |
| 5 | US3 — Theo trình độ, sửa lỗi nhẹ nhàng (P1) | 5 | — | — | ⚪ |
| 6 | US4 — Kết thúc phiên + `session.ended` (P2) | 8 | — | — | ⚪ |
| 7 | US5 — Lịch sử (P2) | 5 | — | — | ⚪ |
| 8 | US6 — Mất kết nối, tự nối lại (P3) | 6 | — | — | ⚪ |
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

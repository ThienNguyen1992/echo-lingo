# 003 · text-conversation

> Spec: `specs/003-text-conversation/spec.md` · Plan: `specs/003-text-conversation/plan.md` (2026-12-05) · Backlog: `tasks/04-text-conversation.md`
> Mục tiêu: Lõi hội thoại: tạo phiên, chat với AI đóng vai bạn bản xứ, câu trả lời hiện dần (streaming), lưu lịch sử. Mọi tính năng sau (giọng nói, chủ đề, video, ảnh, MC) đều gắn vào lõi này.
> Phụ thuộc: feature 002.
> Xong khi: Tạo phiên Free talk → gửi tin → chữ hiện dần → reload trang vẫn thấy lịch sử → kết thúc phiên phát event `session.ended`.
> Trạng thái: 🟡 specify ✅ plan ✅ tasks ✅ — 0/9 phase, 0/86 task. Phase tiếp theo: **1 (Setup)**.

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
| 1 | Setup (thư viện, env, compose migrate) | 5 | — | — | ⚪ tiếp theo |
| 2 | Foundational (contracts, schema, repo, LLM giả, mode, prompt) | 17 | — | — | ⚪ |
| 3 | US1 — Bắt đầu Free talk và chat (P1) 🎯 MVP | 20 | — | — | ⚪ |
| 4 | US2 — Chữ hiện dần, bấm Dừng (P1) | 11 | — | — | ⚪ |
| 5 | US3 — Theo trình độ, sửa lỗi nhẹ nhàng (P1) | 5 | — | — | ⚪ |
| 6 | US4 — Kết thúc phiên + `session.ended` (P2) | 8 | — | — | ⚪ |
| 7 | US5 — Lịch sử (P2) | 5 | — | — | ⚪ |
| 8 | US6 — Mất kết nối, tự nối lại (P3) | 6 | — | — | ⚪ |
| 9 | Polish (ADR-0010, patterns, metrics, smoke, converge) | 9 | — | — | ⚪ |

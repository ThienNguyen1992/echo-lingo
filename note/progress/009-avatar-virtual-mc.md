# 009 · avatar-virtual-mc

> Spec: `specs/009-avatar-virtual-mc/` (spec, plan, research, data-model, contracts, quickstart, tasks; thư mục `specs/` không nằm trong git) · Backlog: `tasks/10-avatar-mc.md`
> Mục tiêu: buổi học có MC ảo dẫn dắt theo 5 bước (chào hỏi, khởi động, nói chính, nhận xét, kết thúc) trong 5/10/15 phút; người bạn AI có nhân vật hoạt hình (2D mặc định, 3D tuỳ chọn) khớp miệng theo âm lượng; thêm 3 vai và 4 giọng đọc.
> Phụ thuộc: feature 004 (`AudioQueuePlayer` + `AnalyserNode`), 012 (lỗi thật cho phần nhận xét), 010 (báo cáo sau khi tự kết thúc).
> Trạng thái: specify ✅ clarify ✅ plan ✅ tasks ✅ (43 task, 5 phase) · implement: phase 1 đã commit, chưa push.

## Các phase

| Phase | Nội dung | Task | Branch | Commit | Trạng thái |
|---|---|---:|---|---|---|
| 01 | Hợp đồng, migration, bộ máy bước (State), prompt v14, tạo phiên có kế hoạch | T001–T011 | `feature-09-avatar-virtual-mc-phase-01-stage-engine` | (điền sau commit) | 🟡 đã commit, chưa push |
| 02 | Phiên có hướng dẫn trong service: bước theo từng lượt, nhận xét từ lỗi thật, lượt của MC, tự kết thúc, gateway | T012–T019 | `feature-09-avatar-virtual-mc-phase-02-guided-services` | — | ⚪ chưa làm |
| 03 | Phòng học có hướng dẫn: chọn độ dài, thanh bước, đồng hồ, bỏ qua khởi động, nhãn vai | T020–T024 | `feature-09-avatar-virtual-mc-phase-03-guided-room` | — | ⚪ chưa làm |
| 04 | Nhân vật: 2D SVG, 3D VRM (tải lười), khớp miệng, trạng thái, cài đặt, fallback | T025–T031 | `feature-09-avatar-virtual-mc-phase-04-animated-partner` | — | ⚪ chưa làm |
| 05 | Bốn giọng, ADR công nghệ avatar, smoke, ảnh, cổng chất lượng | T032–T040 | `feature-09-avatar-virtual-mc-phase-05-voices-wrap-up` | — | ⚪ chưa làm |
| — | Việc của owner: file VRM, hai mẫu giọng Anh, test tay quickstart mục 2, review và merge | T041–T043 | — | — | ⚪ chờ owner |

## Hướng dẫn test phase 1

Phase 1 chưa đổi gì người học nhìn thấy: mọi phiên mới đã có kế hoạch nhưng giao diện và các lượt chưa dùng nó (phase 2–3).

1. **Hợp đồng (T001–T002)**: `packages/contracts/src/session-plan.ts` có `SessionPlan`, `McStateEvent`, `McAdvanceRequest`, các hằng số (độ dài 5/10/15, 5 bước, 3 vai, dành 60 giây cuối cho nhận xét). `CreateSessionRequest` nhận `lengthMin` tuỳ chọn; `SessionDetail.plan` và `SessionSummary.lengthMin`/`role`; mã lỗi `MC_NOT_DUE`, `MC_NOT_ACTIVE`; sự kiện luồng `mc` và `ended`; `mc:state`/`mc:advance` đổi sang payload mới (trước đó chưa ai dùng). Chạy `npx vitest run` trong `packages/contracts` (257 đạt).
2. **Migration 0012 (T003–T004)**: sáu cột mới trên `sessions` (`length_min`, `partner_role`, `mc_stage`, `mc_stage_turns`, `mc_stage_started_at`, `warmup_skipped`) với CHECK giá trị và ràng buộc "hoặc có đủ kế hoạch, hoặc không có gì" (phiên cũ giữ NULL). Chạy `npm run db:migrate:local` trong `apps/conversation-svc`; test tích hợp: `CONVERSATION_DB_TEST_URL=<url> npm run test:int -- persistence` (kế hoạch lưu và đọc lại, hai người ghi cùng lúc chỉ một thắng, DB từ chối giá trị sai).
3. **Bộ máy bước (T005–T007)**: `apps/conversation-svc/src/mc/`: `role-rule.ts` (nói chuyện tự do → Bạn trò chuyện; chủ đề thường và Image talk → Gia sư; kịch bản có chữ "interview" → Người phỏng vấn), `session-state-machine.ts` + `states/*` (State pattern: mỗi bước biết điều kiện thoát và đoạn prompt của mình), `mc-planner.ts` (đọc kế hoạch cho trang), `clock.ts`. Luật: khởi động hết sau 2 câu trả lời hoặc khi bấm bỏ qua; còn 60 giây cuối thì sang nhận xét; không bao giờ quay lại bước trước. Chạy `npm test --workspace=conversation-svc -- mc-`.
4. **Prompt v14 (T008)**: tám file mới `role-*.v14.md` và `stage-*.v14.md`; `PromptBuilder.standard` nhận thêm `stage`; vai đặt sau persona, đoạn bước đặt cuối cùng; lỗi của người học chỉ vào prompt dưới dạng trích dẫn dữ liệu, tối đa 3. Phiên không có kế hoạch cho prompt y như cũ (snapshot không đổi).
5. **Tạo phiên và bỏ qua khởi động (T009–T011)**: `POST /api/sessions` nhận `lengthMin` (5, 10, 15; mặc định 10; giá trị khác là 400); câu mở đầu chính là bước chào hỏi; Image talk bắt đầu với khởi động đã bỏ qua. `POST /api/sessions/:id/mc/skip-warmup` an toàn khi gọi lặp lại, 409 `MC_NOT_ACTIVE` với phiên cũ, 409 `SESSION_ENDED`, 404 với người khác.
6. **Kết quả các cổng**: typecheck 0; eslint 0 lỗi / 32 cảnh báo; prettier và secretlint sạch; contracts 257; conversation-svc 118 suite / 1169; api-gateway 144; user-svc 209 (+25 tích hợp); web 289; py-common 72 đạt, 1 bỏ qua.
7. **Lệch so với tasks.md**: hai bộ xử lý `mc` và `ended` của gateway (`turn-relay.ts`) đã làm sớm trong phase 1 vì bản đồ sự kiện luồng phải đủ mới biên dịch được; phần còn lại của T019 (`mc:advance`, `mc:state` khi vào phòng, đường host nội bộ) vẫn ở phase 2. `practice` của kế hoạch luôn là null cho tới T013.

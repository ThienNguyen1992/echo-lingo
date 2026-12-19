# 011 · vocab-review-fsrs (tuỳ chọn)

> Spec: `specs/011-vocab-review-fsrs/` (spec, plan, research, data-model, contracts, quickstart, tasks; thư mục `specs/` không nằm trong git) · Backlog: `tasks/14-stretch.md`
> Mục tiêu: ôn từ vựng và mẫu câu bằng flashcard theo thuật toán FSRS.
> Thuộc nhóm _Won't (lần này)_ trong MoSCoW, bổ sung sau khi hoàn thành Must + Should.
> Trạng thái: 🟡 specify ✅ clarify ✅ (4 câu) plan ✅ tasks ✅ (27 task, 4 phase) · implement: phase 1 đã commit.

## Các phase

| Phase | Nội dung | Task | Branch | Commit | Trạng thái |
|---|---|---:|---|---|---|
| 01 | Hợp đồng chung và event gửi mục ôn tập | T001–T004 | `feature-11-vocab-review-fsrs-phase-01-contracts-event` | `PHASE1HASH` | 🟡 đã commit, chưa push |
| 02 | user-svc: thẻ ôn, FSRS, REST, gateway | T005–T013 | — | — | ⚪ chưa làm |
| 03 | Web: trang ôn tập và các lối vào | T014–T021 | — | — | ⚪ chưa làm |
| 04 | Kiểm chứng, tài liệu, việc của owner | T022–T027 | — | — | ⚪ chưa làm |

## Hướng dẫn test phase 1

1. **Hợp đồng chung (`@echo-lingo/contracts` & `py_common`, T001–T002)**:
   - `packages/contracts/src/review.ts` định nghĩa `REVIEW_LIMITS` (`newPerDay = 20`, `roundSize = 20`, `retentionDays = 30`), `REVIEW_RATINGS` (`1..4`), `ReviewCardView`, `ReviewSummary`, `ReviewQueue`, `ReviewRatingRequest`, `ReviewRatingResponse`.
   - `packages/contracts/src/events/index.ts` và `packages/py-common/src/py_common/contracts.py` bổ sung routing key `session.review_items_ready` (`SESSION_REVIEW_ITEMS_READY`, payload `SessionReviewItemsReady`: `{ userId, sessionId, items }` với 1–40 phần tử `ReviewItem`).
2. **Phát event từ `conversation-svc` (T003–T004)**:
   - `SessionReportRepository.saveAndEnqueue` nhận một hoặc mảng `NewOutboxEvent` trong cùng một DB transaction.
   - `ReportWorker` phát kèm `session.review_items_ready` bên cạnh `session.report_ready` chỉ khi báo cáo có trạng thái `ready` và `reviewItems.length > 0` (kể cả sau khi bấm Thử lại); không phát cho báo cáo `short` (vẫn chỉ phát 1 `session.report_ready`) hay `unavailable` (0 outbox row).
   - Khi có stack thật với RabbitMQ (`npm run infra:up` + chạy các service), kết thúc một phiên ≥ 3 lượt rồi mở RabbitMQ Management UI (`http://localhost:15672`), kiểm tra exchange `english.events` sẽ thấy cả hai routing key `session.report_ready` và `session.review_items_ready` được `OutboxRelay` đẩy ra.
3. **Kết quả các cổng chất lượng đã chạy**:
   - `npm run build --workspace=@echo-lingo/contracts`, `npm run gen:schemas --workspace=@echo-lingo/contracts`, `npm run typecheck`: đạt tất cả workspace.
   - `npx eslint .`: 0 lỗi, 31 cảnh báo (giữ đúng mốc).
   - `npx prettier --check apps packages scripts docs .github compose.yml note/progress`: đạt.
   - `npx secretlint "note/**/*"`: đạt.
   - `@echo-lingo/contracts`: 12 file, 226/226 test đạt.
   - `conversation-svc` (unit/e2e): 106 suite, 1044/1044 test đạt (7 snapshot).
   - `api-gateway`: 26 suite, 128/128 test đạt.
   - `user-svc`: 23 suite, 164/164 test đạt.
   - `web` unit test: 72 suite, 269/269 test đạt.
   - `packages/py-common`: 68 đạt, 1 bỏ qua (`test_audio.py` do thiếu `ffmpeg`).
4. **Chưa chạy / chưa kiểm chứng**:
   - Chưa chạy qua RabbitMQ thật (`npm run infra:up` / Docker) — hiện mới xác minh qua `RecordingOutboxPublisher` trong unit test và e2e test không broker (`report-flow.e2e-spec.ts`), cũng như `conversation-svc` `test:int` chưa chạy lại ở phase này vì chưa sửa schema/migration hay SQL mới ngoài vòng lặp `outboxEvent.create`.

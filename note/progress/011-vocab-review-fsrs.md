# 011 · vocab-review-fsrs (tuỳ chọn)

> Spec: `specs/011-vocab-review-fsrs/` (spec, plan, research, data-model, contracts, quickstart, tasks; thư mục `specs/` không nằm trong git) · Backlog: `tasks/14-stretch.md`
> Mục tiêu: ôn từ vựng và mẫu câu bằng flashcard theo thuật toán FSRS.
> Thuộc nhóm _Won't (lần này)_ trong MoSCoW, bổ sung sau khi hoàn thành Must + Should.
> Trạng thái: 🟡 specify ✅ clarify ✅ (4 câu) plan ✅ tasks ✅ (27 task, 4 phase) · implement: phase 1–4 đã commit (chưa push); còn T026–T027 của owner.

## Các phase

| Phase | Nội dung | Task | Branch | Commit | Trạng thái |
|---|---|---:|---|---|---|
| 01 | Hợp đồng chung và event gửi mục ôn tập | T001–T004 | `feature-11-vocab-review-fsrs-phase-01-contracts-event` | `72f4da1` | 🟡 đã commit, chưa push |
| 02 | user-svc: thẻ ôn, FSRS, REST, gateway | T005–T013 | `feature-11-vocab-review-fsrs-phase-02-user-svc-cards` | `57cfbfd` | 🟡 đã commit, chưa push |
| 03 | Web: trang ôn tập và các lối vào | T014–T021 | `feature-11-vocab-review-fsrs-phase-03-web-review` | `2888971` | 🟡 đã commit, chưa push |
| 04 | Kiểm chứng, tài liệu, việc của owner | T022–T025 | `feature-11-vocab-review-fsrs-phase-04-verification-docs` | `cbd2a64` | 🟡 đã commit, chưa push (T026–T027 của owner) |

## Hướng dẫn test phase 4

1. **Smoke test qua gateway (`scripts/smoke-review.mjs`, CI, T022)**:
   - Đã kiểm tra cú pháp bằng `node --check scripts/smoke-review.mjs`, ESLint và Prettier (đạt). Khi có Docker stack (`npm run infra:up`), chạy `node scripts/smoke-review.mjs` với gateway + fake-model để kiểm tra: đợi `/api/review/queue` nhận thẻ từ `session.review_items_ready` sau khi phiên `>= 3` lượt kết thúc, chấm thẻ bằng `POST /api/review/cards/:id/rating` (`expectedReps`), xung đột `409 CARD_CHANGED`, soft delete `DELETE /api/review/cards/:id` (`204`, idempotent), quyền riêng tư `404` cho người học khác và `401` khi thiếu token.
   - `.github/workflows/ci.yml` đã thêm bước chạy `scripts/smoke-review.mjs` ngay sau `scripts/smoke-report.mjs`.
2. **ADR & bảng mẫu thiết kế (`docs/adr/0018-spaced-review-fsrs.md`, `docs/patterns.md`, T023)**:
   - `docs/adr/0018-spaced-review-fsrs.md` ghi quyết định `ts-fsrs@6.0.1` (`request_retention = 0.9`), giới hạn `20` thẻ mới/ngày theo `Asia/Ho_Chi_Minh`, `review_cards` ở `user-svc` nhận event bất đồng bộ `session.review_items_ready`, soft delete `removed_at`, và các phương án bị loại (`SM-2` tự viết, AI xếp lịch, đặt bảng ở `conversation-svc`, gọi HTTP đồng bộ).
   - `docs/patterns.md` đã thêm 3 dòng `Strategy` (`ReviewScheduler` / `FsrsScheduler`), `Adapter` (`ts-fsrs`), `Repository` (`ReviewCardRepository`) vào bảng.
3. **Ảnh chụp màn hình Playwright (`docs/report/figures/011-*.png`, T024)**:
   - Chạy `$env:CAPTURE_FIGURES="1"; npx playwright test e2e/review.spec.ts --workers=1 -g "figure"` tại `apps/web`: 7 test đạt (10.4s), tạo đủ 7 ảnh `011-review-home.png`, `011-review-card-front.png`, `011-review-card-revealed.png`, `011-review-pronunciation.png`, `011-review-round-summary.png`, `011-dashboard-due-card.png`, `011-review-empty.png`.
4. **Kết quả các cổng chất lượng đã chạy (T025)**:
   - `npm run build --workspace=@echo-lingo/contracts` & `npm run typecheck`: đạt tất cả workspace.
   - `npx eslint .`: 0 lỗi, 31 cảnh báo (giữ đúng mốc).
   - `npx prettier --check apps packages scripts docs .github compose.yml note/progress`: đạt.
   - `npx secretlint "note/**/*"`: đạt.
   - `@echo-lingo/contracts`: 12 file, 226/226 test đạt.
   - `conversation-svc`: 106 suite, 1044/1044 test đạt (7 snapshot).
   - `conversation-svc` (`test:int` với PostgreSQL cổng 5432, thiếu MinIO nên bỏ qua suite MinIO): 6 suite đạt, 1 bỏ qua (69/72 test đạt, 3 test suite MinIO bỏ qua).
   - `api-gateway`: 27 suite, 130/130 test đạt.
   - `user-svc`: 28 suite, 179/179 test đạt.
   - `user-svc` (`test:int` với PostgreSQL cổng 5432): 4 suite, 20/20 test đạt.
   - `web` unit test (`node --test`): 75 suite, 277/277 test đạt.
   - `packages/py-common`: 68 đạt, 1 bỏ qua (`tests\test_audio.py:52` do thiếu `ffmpeg`).
   - Playwright đầy đủ (`cd apps/web; npx playwright test --workers=2`): 180 đạt, 47 bỏ qua (các test `figure:` khi chưa đặt `CAPTURE_FIGURES=1`).
5. **Chưa chạy / việc của owner**:
   - `scripts/smoke-review.mjs` chưa chạy trên stack Docker thật (không bật Docker Desktop).
   - Chưa chụp ảnh RabbitMQ Management cho routing key `session.review_items_ready` (cần stack Docker).
   - Còn `T026` (kiểm thử end-to-end trên dữ liệu/stack thật) và `T027` (báo cáo converge cuối feature `011`) của owner.

## Hướng dẫn test phase 3

1. **Mở `/review` & các trạng thái màn hình (T016, T020)**:
   - Từ **Trang chủ** (`/dashboard`), thẻ **"Thẻ cần ôn hôm nay"** (`DueCard`) hiển thị số thẻ cần ôn + thẻ mới hôm nay và nút **"Bắt đầu ôn"** (khi lỗi không đọc được summary từ API, thẻ tự ẩn êm để không làm hỏng trang chủ). Menu trái (`SidebarNav` và `MobileDrawer`) có mục **"Ôn tập"** kèm badge tổng số thẻ cần ôn/mới hôm nay. Bảng cần ôn ở báo cáo phiên (`/history/:id`) có link **"Đi ôn tập"** khi báo cáo có `reviewItems`.
   - Tại `/review`, màn hình tổng quan hiện 6 chỉ số (`Cần ôn ngay`, `Thẻ mới hôm nay`, `Tổng số thẻ`, `Đã ôn hôm nay`, `Tỉ lệ nhớ 30 ngày`, `Thẻ tiếp theo`), nút **"Bắt đầu ôn"** khi có thẻ, trạng thái **"Hôm nay không còn thẻ đến hạn"** kèm thời điểm `Thẻ tiếp theo`, hoặc trạng thái rỗng khi chưa có thẻ.
2. **Vòng ôn, gõ lại, nghe, thẻ phát âm, xoá thẻ (T014–T015, T017–T019)**:
   - Thẻ lỗi (`mistake`, nhóm khác `pronunciation`): hiện câu sai ở mặt trước, người học gõ câu đúng rồi nhấn **Enter** / **"Kiểm tra"**. Thẻ từ/cụm (`word`/`phrase`): hiện nghĩa tiếng Việt, gõ tiếng Anh tương ứng. So khớp chuẩn hoá hoa/thường, khoảng trắng thừa, nháy cong và dấu câu ở hai đầu; không gửi câu gõ lên máy chủ.
   - Sau kiểm tra hiện đáp án đúng, ví dụ (nếu có), nút nghe `WordSpeaker` (dùng đúng `preferredVoice` và `speechRate` của hồ sơ), và gợi ý nút **Tốt (3)** hoặc **Lại (1)**; người học nhấn phím **1–4** hoặc bấm chọn mức bất kỳ. Thẻ chấm **Lại (1)** được hỏi lại từ `/api/review/queue` khi hết lượt trong vòng nếu đến hạn. Lỗi mạng khi chấm giữ nguyên thẻ để thử lại; lỗi `409 CARD_CHANGED` hiện trạng thái mới nhất của thẻ và nút bỏ qua thẻ cũ.
   - Thẻ nhóm `pronunciation`: không có ô gõ, hiện câu cần nói, nút nghe và link **"Luyện phát âm câu này"** tới `/pronunciation?text=…` rồi chấm 4 mức.
   - Bấm **"Bỏ thẻ này"** → **"Xác nhận bỏ"** gọi `DELETE /api/review/cards/:id` và loại thẻ khỏi vòng ôn.
3. **Kết quả các cổng chất lượng đã chạy**:
   - `npm run build --workspace=@echo-lingo/contracts` & `npm run typecheck`: đạt tất cả workspace.
   - `npx eslint .`: 0 lỗi, 31 cảnh báo (giữ đúng mốc).
   - `npx prettier --check apps packages scripts docs .github compose.yml note/progress`: đạt.
   - `npx secretlint "note/**/*"`: đạt.
   - `@echo-lingo/contracts`: 12 file, 226/226 test đạt.
   - `conversation-svc`: 106 suite, 1044/1044 test đạt (7 snapshot).
   - `api-gateway`: 27 suite, 130/130 test đạt.
   - `user-svc`: 28 suite, 179/179 test đạt.
   - `web` unit test (`node --test`): 75 suite, 277/277 test đạt (`recall.test.mjs` và `copy.test.mjs` nạp độc lập không bundler).
   - `packages/py-common`: 68 đạt, 1 bỏ qua (`test_audio.py` do thiếu `ffmpeg`).
   - Playwright `e2e/review.spec.ts e2e/report.spec.ts e2e/dashboard.spec.ts --workers=2`: **15 đạt**, 8 bỏ qua (các test `figure:` khi chưa đặt `CAPTURE_FIGURES=1`).
4. **Hạn chế đã biết (thẻ "Lại")**: `ts-fsrs` đặt thẻ chấm "Lại" đến hạn sau khoảng 1 phút. Cuối vòng, trang hỏi lại hàng đợi và chỉ lấy thẻ đã đến hạn, nên thẻ chấm "Lại" ở cuối vòng có thể chưa hiện lại ngay và vòng kết thúc; thẻ vẫn quay lại ở lần ôn sau. Không mất dữ liệu.
5. **Chưa chạy / chưa kiểm chứng**: chưa chạy trên dữ liệu thật / toàn bộ stack Docker + PostgreSQL + RabbitMQ + `speech-svc` chạy sống (hiện kiểm thử trình duyệt dùng gateway giả trong Playwright).

## Hướng dẫn test phase 2

1. **Migration `0006_review_cards` & `ts-fsrs@6.0.1` (T005–T006)**:
   - Chạy `npm run db:migrate:local --workspace=user-svc` để áp dụng `0006_review_cards` (tạo bảng `review_cards`, `review_logs`, unique `(user_id, item_key)`, partial index `(user_id, due) WHERE removed_at IS NULL`, các ràng buộc `CHECK`). Lưu ý `Card` của `ts-fsrs@6.0.1` có `learning_steps` và bỏ `elapsed_days`, nên bảng lưu đúng 9 trường của bản đã cài (không tự thêm cột giả).
   - `FsrsScheduler` bọc `fsrs(generatorParameters({ request_retention: 0.9, enable_fuzz: false }))` sau cổng `ReviewScheduler` (Adapter + Strategy); `FakeReviewScheduler` dùng khoảng cố định cho test dịch vụ.
2. **REST qua API Gateway (`/api/review/*`, T009–T011)**:
   - `GET /api/review/summary` → `200` (`Cache-Control: no-store`): `{ dueNow, newAvailable, total, reviewedToday, retention30d, nextDue }`.
   - `GET /api/review/queue?limit=20` → `200` (trả thẻ đến hạn cũ nhất trước rồi mới tới thẻ mới, tối đa `limit` từ `1..20`; ngoài `1..20` trả `400`).
   - `POST /api/review/cards/:id/rating` với `{ "rating": 3, "expectedReps": 0, "matched": true }` → `200` `{ id, state, due, scheduledDays, reps }`. Nếu `expectedReps` không khớp (ví dụ tab thứ hai gửi lại) trả `409` `{ code: "CARD_CHANGED", details: { card: { id, state, reps, due } } }`.
   - `DELETE /api/review/cards/:id` → `204` (idempotent cho chủ thẻ; đặt `removed_at`, giữ dòng để các phiên sau không tạo lại thẻ đó). Thẻ của người học khác luôn trả `404`.
3. **Giới hạn 20 thẻ mới/ngày & quyền riêng tư (T008–T009, T012)**:
   - Giới hạn `20` thẻ mới/ngày đếm log có `state_before = 0` từ `00:00` giờ Việt Nam (`Asia/Ho_Chi_Minh`); thẻ đã học đến hạn (`state <> 0, due <= now`) không bao giờ bị chặn bởi giới hạn này.
   - Hệ thống không lưu và không ghi `prompt`, `answer` hay câu trả lời gõ vào log.
4. **Kết quả các cổng chất lượng đã chạy**:
   - `npm run build --workspace=@echo-lingo/contracts` & `npm run typecheck`: đạt tất cả workspace.
   - `npx eslint .`: 0 lỗi, 31 cảnh báo (giữ đúng mốc).
   - `npx prettier --check apps packages scripts docs .github compose.yml note/progress`: đạt.
   - `npx secretlint "note/**/*"`: đạt.
   - `@echo-lingo/contracts`: 12 file, 226/226 test đạt.
   - `conversation-svc`: 106 suite, 1044/1044 test đạt (7 snapshot).
   - `api-gateway`: 27 suite, 130/130 test đạt (gồm `review-route.e2e-spec.ts`).
   - `user-svc` (unit/e2e): 28 suite, 179/179 test đạt; coverage mặc định đạt 96.64% statements / 98.29% lines / 79.5% branches.
   - `user-svc` (`test:int` với PostgreSQL cổng 5432, `0006_review_cards` đã áp): 4 suite, 20/20 test đạt (gồm `review-card.repository.int-spec.ts` kiểm tra khoá dòng `FOR UPDATE` song song).
   - `web` unit test: 72 suite, 269/269 test đạt.
   - `packages/py-common`: 68 đạt, 1 bỏ qua (`test_audio.py` do thiếu `ffmpeg`).
5. **Chưa chạy**: stack Docker / RabbitMQ thật (`npm run infra:up`, tiêu thụ message qua broker thật từ `conversation-svc` sang `user-svc`).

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

# 010 · session-feedback

> Spec: `specs/010-session-feedback/` (spec, plan, research, data-model, contracts, quickstart, tasks; thư mục `specs/` không nằm trong git) · Backlog: `tasks/11-session-feedback.md`
> Mục tiêu: Kết thúc phiên → hệ thống tạo báo cáo (lỗi đã sửa, từ vựng mới, tốc độ nói, điểm phát âm) **bất đồng bộ qua event**; dashboard hiển thị tiến độ, streak.
> Phụ thuộc: feature 004 (mốc thời gian từng từ), feature 008 (event điểm phát âm).
> Trạng thái: 🟡 specify ✅ clarify ✅ (3 câu) plan ✅ tasks ✅ analyze ✅ converge ✅ · implement: phase 1–7 đã push (2026-12-19); T070, T072 đo xong bằng Gemini thật 2026-12-24; còn T071, T073 của owner.

## Các phase

76 task, 7 phase (`specs/010-session-feedback/tasks.md`). 27 task của phase 1 đã xong (FB-01–FB-27, do Antigravity làm và tôi review/sửa).
Đề của thầy nâng 010 lên **Must**, nên spec mô tả cả phần còn thiếu: bảng cần ôn, cụm từ hay, bài nghe hiểu, bài nói lại, đánh giá theo mục tiêu, trạng thái "không tạo được" + nút thử lại.

| Phase | Nội dung | Task | Branch | Commit | Trạng thái |
|---|---|---:|---|---|---|
| 01 | Báo cáo, tiến độ, dashboard (nền) | T001–T027 | `feature-10-session-feedback-phase-01-report-progress-dashboard` | `904c9f0` | ✅ đã push 2026-12-19 |
| 02 | Báo cáo v2: contracts, bảng cần ôn, cụm từ hay, review items | T028–T039 | `feature-10-session-feedback-phase-02-report-v2-core` | `dc9859d` | ✅ đã push 2026-12-19 |
| 03 | Trạng thái `unavailable`, nút thử lại, event `session.report_requested` | T040–T048 | `feature-10-session-feedback-phase-03-unavailable-retry` | `75bf0ce` | ✅ đã push 2026-12-19 |
| 04 | Lệnh gọi mô hình thứ hai: bài nghe, nói lại, đánh giá mục tiêu | T049–T056 | `feature-10-session-feedback-phase-04-practice-exercises` | `47096e7` | ✅ đã push 2026-12-19 |
| 05 | Web cho các phần mới | T057–T065 | `feature-10-session-feedback-phase-05-web-new-parts` | `772f83f` | ✅ đã push 2026-12-19 |
| 06 | Kiểm chứng, tài liệu, việc của owner | T066–T069 | `feature-10-session-feedback-phase-06-verification-docs` | `dcff354` | ✅ đã push 2026-12-19 |
| 07 | Converge: 3 chỗ code đã có chưa đúng spec | T074–T076 | `feature-10-session-feedback-phase-07-convergence` | `7fd213c` | ✅ đã push 2026-12-19 |

## Hướng dẫn test phase 7 (converge: 3 lỗi nền)

1. **Migration & contracts (T076)**: chạy `npm run db:migrate:local --workspace=conversation-svc` (áp dụng migration `0011_report_analysed_recent_only`, thêm cột `analysed_recent_only boolean not null default false` vào `session_reports`), rồi `npm run build --workspace=@echo-lingo/contracts`.
2. **Điểm phát âm của phiên (T074, FR-010)**: `SessionReportBuilder` không còn rơi về `LearnerProfileClient.pronunciationAverage` (điểm cả ngày ở `user-svc`); đã xoá hàm đó. Hiện `conversation-svc` chưa lưu điểm phát âm theo từng lượt của hội thoại (`Message` không có cột điểm, `ReportWorker` chưa truyền `pronunciationScores`), nên báo cáo trả `avgPronunciationScore = null` và web hiện "Chưa có". Khi truyền `pronunciationScores` hợp lệ (0..100), builder tính trung bình làm tròn 1 chữ số thập phân; biểu đồ phát âm của dashboard ở `user-svc` vẫn lấy dữ liệu riêng, không phụ thuộc báo cáo.
3. **Lọc lỗi bịa và gộp lỗi trùng (T075, FR-006, FR-007, SC-002)**: `mergeCorrections` chỉ giữ lỗi từ mô hình mà `original` (đã chuẩn hoá, so khớp theo ranh giới từ: "go" không khớp "going") nằm trong ít nhất một lượt của người học (bỏ lỗi bịa hoặc chỉ do đối tác nói; vẫn giữ cụm trích từ câu dài). Hai lỗi trùng `original` (đã chuẩn hoá) gộp thành một, ưu tiên lỗi đã lưu từ feature 012.
4. **Giới hạn 60 lượt cho hội thoại rất dài (T076)**: `TranscriptAnalyzer` chỉ gửi tối đa `REPORT_LIMITS.analysisTurns` (60) lượt dùng được gần nhất cho `report-analysis` và đặt `analysedRecentOnly = true` khi có lượt bị bỏ; trang báo cáo (`ReportSummary`) hiển thị dòng `"Buổi này khá dài nên báo cáo chỉ phân tích 60 lượt gần nhất."`. Báo cáo `short` (< 3 lượt người học) vẫn không gọi mô hình.
5. **Kết quả các cổng chất lượng đã chạy**:
   - `npm run build --workspace=@echo-lingo/contracts` & `npm run typecheck`: đạt tất cả workspace
   - `npx eslint .`: 0 lỗi, 31 cảnh báo (giữ nguyên mốc)
   - `npx prettier --check apps packages scripts docs .github compose.yml note/progress`: đạt
   - `npx secretlint "note/**/*"`: đạt
   - `@echo-lingo/contracts`: 11 file, 217/217 test đạt
   - `conversation-svc` (unit/e2e): 106 suite, 1038/1038 test đạt (7 snapshot)
   - `conversation-svc` (`test:int` với PostgreSQL cổng 5432, `0011_report_analysed_recent_only` đã áp): 6 suite / 69 test đạt; 1 suite / 3 test skip (`minio-recording.int-spec.ts` cần MinIO)
   - `api-gateway`: 26 suite, 128/128 test đạt
   - `user-svc`: 23 suite, 164/164 test đạt
   - `web` unit test: 72 suite, 269/269 test đạt
   - Playwright `e2e/report.spec.ts --workers=2`: 10/10 test thường đạt (6 figure skip)
6. **Chưa chạy**: stack Docker (`scripts/smoke-report.mjs`, RabbitMQ UI `010-rabbitmq-report-queues.png`), Gemini thật, và các việc của owner `T070–T073`.

## Hướng dẫn test phase 6 (kiểm chứng và tài liệu)

1. **Smoke test (`scripts/smoke-report.mjs`, T066)** — kiểm tra cú pháp bằng `node --check scripts/smoke-report.mjs` (đạt). Khi có stack Docker (`npm run infra:up` + các service chạy với `LLM_PROVIDER=fake`), chạy `node scripts/smoke-report.mjs` để kiểm tra: `reviewTable` 4 nhóm, `pointsToPractise` bằng tổng 4 nhóm, `practiceMinutes`, `goodPhrases`, `reviewItems` có `itemKey` 16 ký tự hex, `practice` (`listening` ≤ 5 câu / 3 lựa chọn / `correctIndex` 0..2, `speakAgain` 2–5 cụm), `goalResults === null` ở chế độ tự do, `POST /api/sessions/:id/report/retry` (409 `REPORT_NOT_RETRYABLE` của chủ, 404 người khác, 401 chưa đăng nhập), `GET /api/sessions/:id/report` của người khác trả 404, và in thời gian `session end -> report:ready` (ms) cho SC-001.
2. **Ảnh báo cáo (`docs/report/figures/010-*.png`, T067)** — dùng gateway giả, chạy từ `apps/web` với `CAPTURE_FIGURES=1`:
   - `npx playwright test e2e/report.spec.ts e2e/dashboard.spec.ts -g "figure" --workers=1` → 8/8 ảnh đạt (`010-report-review-table.png`, `010-report-good-phrases.png`, `010-report-listening.png`, `010-report-speak-again.png`, `010-report-goals.png`, `010-report-unavailable.png`, `010-dashboard.png`, `010-dashboard-empty.png`).
   - Lưu ý: ở lần chạy toàn bộ bằng `--workers=2`, `e2e/images.spec.ts:234` có 1 lần timeout (30.2 s) nhưng chạy lại `npx playwright test e2e/images.spec.ts --workers=1` đạt 9/9 (845 ms).
3. **ADR 0017 và patterns (T068)**: xem `docs/adr/0017-two-call-report-and-review-items.md` và dòng `Builder` (`SessionReportDraftBuilder` + `SessionReportBuilder`) trong `docs/patterns.md`.
4. **Kết quả các cổng chất lượng đã chạy (T069)**:
   - `node --check scripts/smoke-report.mjs`: đạt
   - `npm run build --workspace=@echo-lingo/contracts` & `npm run typecheck`: đạt tất cả workspace
   - `npx eslint .`: 0 lỗi, 31 cảnh báo (giữ nguyên mốc phase 5)
   - `npx prettier --check apps packages scripts docs .github compose.yml note/progress`: đạt
   - `npx secretlint "note/**/*"`: đạt (0 cảnh báo)
   - `@echo-lingo/contracts`: 11 file, 216/216 test đạt
   - `conversation-svc` (unit/e2e giả lập): 106 suite, 1026/1026 test đạt (7 snapshot)
   - `conversation-svc` (`test:int` với PostgreSQL cục bộ 5432, `db:migrate:local` 10 migration): 6 suite / 68 test đạt; 1 suite / 3 test skip (`minio-recording.int-spec.ts` cần MinIO)
   - `api-gateway`: 26 suite, 128/128 test đạt
   - `user-svc`: 23 suite, 164/164 test đạt
   - `web` unit test: 72 suite, 269/269 test đạt
   - Playwright (`CAPTURE_FIGURES` tắt): toàn bộ `--workers=2` đạt 175, skip 40 (figure), 1 timeout ở `e2e/images.spec.ts:234`; chạy riêng `e2e/report.spec.ts e2e/dashboard.spec.ts --workers=2` đạt 11/11 (8 figure skip); chạy `e2e/images.spec.ts --workers=1` đạt 9/9 (2 figure skip).
5. **Chưa chạy / cần owner**:
   - Stack Docker chưa bật (Docker Desktop tắt): `scripts/smoke-report.mjs` **chưa chạy trên stack thật**; ảnh RabbitMQ management UI (`docs/report/figures/010-rabbitmq-report-queues.png`) **chưa chụp, cần stack** (không tạo ảnh giả).
   - T071 (5 người thử) và merge T073 của owner. Đo bằng Gemini thật 2026-12-24 (`docs/metrics.md`): 27/27 báo cáo xong trong 60 giây (chậm nhất 26,4), 61/61 lỗi là câu người học đã nói, 58/61 lời giải thích đúng, 10 chủ đề chấm mục tiêu đúng 31/33. Khi Gemini chậm, 7/27 báo cáo thiếu bài tập (3 báo cáo thiếu cả phần mục tiêu).

## Hướng dẫn test phase 5 (web cho các phần mới)

1. Không có migration mới. Chạy web (`npm run dev:local`), kết thúc một phiên ≥ 3 lượt rồi mở `/history/<id>`.
2. Thứ tự trang: nhận xét chung → **bảng "Cần ôn lại"** (thời gian luyện, số từ mới, số điểm cần luyện, 4 nhóm Phát âm / Ngữ pháp / Từ vựng / Cách diễn đạt, mỗi nhóm kèm câu sai → câu đúng) → lỗi → từ vựng → **cụm từ hay** (nút "Nghe cụm") → chỉ số nói → **Luyện thêm** → mục tiêu → bản ghi hội thoại.
3. **Bài nghe**: bấm "Nghe câu" để nghe, chọn đáp án; kết quả hiện ngay (đúng/sai + đáp án đúng) và chỉ lúc đó mới lộ câu gốc. Mỗi câu chỉ chọn một lần; "Làm lại bài nghe" xoá hết. Tải lại trang thì làm lại từ đầu (không lưu gì).
4. **Nói lại**: tình huống + các cụm cần dùng. Mỗi cụm có nút "Nói lại" (chấm bằng đường chấm phát âm có sẵn, không lưu). Hoặc gõ câu trả lời rồi "Kiểm tra": chỉ báo cụm nào đã dùng, không gửi gì lên máy chủ.
5. **Mục tiêu**: chỉ có khi báo cáo có `goalResults` (chủ đề tự tạo). "Đã đạt" kèm câu của chính bạn; "Chưa đạt" kèm gợi ý. Không có mục này với chủ đề thư viện / nói tự do.
6. **Không tạo được báo cáo**: thẻ "Chưa tạo được báo cáo", dòng "Còn N lần thử lại" và nút "Thử lại". Bấm thì báo cáo quay về "Đang tạo…" rồi hiện ra. Hết 3 lần thì nút biến mất, chỉ còn dòng "Đã hết lượt thử lại".
7. Cuộc trò chuyện cũ không có báo cáo (404) hiện dòng "Cuộc trò chuyện này không có báo cáo." thay vì để trống.
8. Đã chạy: `npm test` web (269 test), `typecheck`, eslint (0 lỗi, 31 cảnh báo như cũ), prettier, và Playwright cho `report.spec.ts` (10 test, gồm 5 test mới) + `corrections-history.spec.ts`. Chưa chạy: Gemini thật, kiểm tra bằng tay trên trình duyệt với dữ liệu thật.

## Hướng dẫn test phase 4 (bài nghe, bài nói lại, mục tiêu)

1. `npm run db:migrate:local` trong `apps/conversation-svc` (migration `0010_report_practice`), rồi `npm run build --workspace=@echo-lingo/contracts`.
2. Kết thúc một phiên có ≥ 3 lượt và ≥ 3 câu của đối tác. `GET /api/sessions/:id/report` trả thêm `practice`:
   - `listening`: 3–5 câu, **mỗi câu là một lượt của đối tác** trong phiên (câu được code chép lại từ tin nhắn đã lưu, mô hình chỉ chỉ vào lượt); mỗi câu có câu hỏi, 3 đáp án, `correctIndex`, gợi ý tiếng Việt. Ít hơn 3 câu dùng được thì danh sách rỗng.
   - `speakAgain`: một tình huống mới + 2–5 cụm cần dùng, **chỉ lấy từ câu đã sửa hoặc từ mới của chính báo cáo**.
3. Phiên theo chủ đề do người học tự tạo (`kind: own`): có `goalResults` — một mục cho mỗi mục tiêu, đúng thứ tự. Mục tiêu "đạt" luôn kèm câu của người học làm bằng chứng (code chép từ lượt đã lưu); bằng chứng bịa hoặc trỏ vào lượt của đối tác bị hạ thành "chưa đạt" kèm gợi ý. Chủ đề thư viện hoặc nói tự do: `goalResults = null`. Sửa hay xoá chủ đề sau đó không đổi kết quả (dùng ảnh chụp chủ đề lúc bắt đầu).
4. Nếu bước tạo bài tập lỗi, báo cáo **vẫn `ready`**, `practice = null` (không bao giờ làm hỏng báo cáo). Báo cáo `short` không gọi mô hình này.
5. Đáp án của người học không bao giờ được lưu (không có bảng nào cho việc đó).
6. Mỗi báo cáo đầy đủ nay gọi mô hình hai lần (phân tích + bài tập). Web chưa hiển thị phần mới (phase 5).
7. Chưa chạy: Gemini thật (prompt `report-practice.v1.md` mới chỉ chạy với mô hình giả), RabbitMQ thật.

## Hướng dẫn test phase 3 (không tạo được báo cáo + thử lại)

1. `npm run db:migrate:local` trong `apps/conversation-svc` (migration `0009_report_unavailable`), rồi `npm run build --workspace=@echo-lingo/contracts`.
2. Làm cho bước phân tích báo cáo lỗi (ví dụ tắt mạng hoặc để Gemini trả lỗi), kết thúc một phiên ≥ 3 lượt. Sau các lần thử lại của worker, `GET /api/sessions/:id/report` trả **200** `{ status: "unavailable", retriesLeft: 3 }` (không còn "đang tạo" mãi); sự kiện vẫn vào dead-letter để người vận hành thấy.
3. Sửa lỗi, rồi `POST /api/sessions/:id/report/retry`: **202** `{ status: "pending", retriesLeft: 2 }`. Báo cáo được tạo một lần, có đúng **một** thông báo `session.report_ready`.
4. Bấm thử lại khi báo cáo đã xong → **409**; sau lần thứ 3 vẫn lỗi → **429**; người khác bấm → **404** và không mất lượt của chủ.
5. Event mới `session.report_requested` (không dùng lại `session.ended` để user-svc không đếm phiên hai lần). Fixture hợp lệ/không hợp lệ chạy ở cả TypeScript và Python.
6. Một báo cáo đang thử lại luôn trả 202 (không bị 404 vì "đã quá 10 phút từ lúc kết thúc"). Chỉ phiên chưa có dòng báo cáo nào (phiên cũ) mới hết hạn chờ thành 404.
7. Nút "Thử lại" trên web đã có từ phase 5.
8. Chưa chạy: RabbitMQ thật (chỉ test bằng bus trong bộ nhớ), smoke script, Gemini thật.

## Hướng dẫn test phase 2 (báo cáo v2)

1. `npm run db:migrate:local` trong `apps/conversation-svc` (migration `0008_report_v2`), rồi `npm run build --workspace=@echo-lingo/contracts`.
2. Kết thúc một phiên có ≥ 3 lượt và vài lỗi; `GET /api/sessions/:id/report` trả thêm: `reviewTable` (Phát âm / Ngữ pháp / Từ vựng / Cách diễn đạt), `pointsToPractise` (= tổng 4 nhóm), `goodPhrases`, `reviewItems` (mỗi mục có `itemKey` 16 ký tự hex ổn định), `practiceMinutes`, và mỗi lỗi có `category`.
3. Cụm từ hay chỉ hiện nếu **AI đã nói** và người học chưa dùng; lỗi do mô hình tìm trùng lỗi 012 chỉ hiện một lần.
4. Báo cáo cũ (trước v2) vẫn mở được: lỗi không có `category` đọc là `other`, các danh sách mới rỗng.
5. Phần web chưa hiển thị các mục mới (làm ở phase 5); trang báo cáo cũ vẫn chạy bình thường.

## Hướng dẫn test phase 1 (đã có code)

1. Chạy `npm run infra:up`, `npm run db:migrate:local` (conversation-svc, user-svc), rồi `npm run dev:local`.
2. Đăng nhập, bắt đầu hội thoại, nói ít nhất 3 câu có lỗi (ví dụ "I very like it"), kết thúc phiên.
3. Trong vòng một phút có thông báo "Báo cáo đã sẵn sàng" ở mọi tab. Mở báo cáo: lỗi (lọc theo loại), từ vựng (nút nghe), chỉ số nói, transcript, nút "Luyện phát âm câu này".
4. Phiên dưới 3 lượt: báo cáo rút gọn, không gọi mô hình.
5. Trang chủ: streak, phút, số phiên, biểu đồ 7/30 ngày kèm bảng chữ, phiên gần đây; tài khoản mới thấy trạng thái trống.
6. Chưa chạy: `scripts/smoke-report.mjs` (cần Docker), Gemini thật.

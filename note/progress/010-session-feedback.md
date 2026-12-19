# 010 · session-feedback

> Spec: `specs/010-session-feedback/` (spec, plan, research, data-model, contracts, quickstart, tasks; thư mục `specs/` không nằm trong git) · Backlog: `tasks/11-session-feedback.md`
> Mục tiêu: Kết thúc phiên → hệ thống tạo báo cáo (lỗi đã sửa, từ vựng mới, tốc độ nói, điểm phát âm) **bất đồng bộ qua event**; dashboard hiển thị tiến độ, streak.
> Phụ thuộc: feature 004 (mốc thời gian từng từ), feature 008 (event điểm phát âm).
> Trạng thái: 🟡 specify ✅ clarify ✅ (3 câu) plan ✅ tasks ✅ analyze ✅ converge ✅ · implement: phase 1–5 đã commit (chưa push); phase 6 chưa làm; phase 7 (converge) 3 lỗi của code đã có.

## Các phase

76 task, 7 phase (`specs/010-session-feedback/tasks.md`). 27 task của phase 1 đã xong (FB-01–FB-27, do Antigravity làm và tôi review/sửa).
Đề của thầy nâng 010 lên **Must**, nên spec mô tả cả phần còn thiếu: bảng cần ôn, cụm từ hay, bài nghe hiểu, bài nói lại, đánh giá theo mục tiêu, trạng thái "không tạo được" + nút thử lại.

| Phase | Nội dung | Task | Branch | Commit | Trạng thái |
|---|---|---:|---|---|---|
| 01 | Báo cáo, tiến độ, dashboard (nền) | T001–T027 | `feature-10-session-feedback-phase-01-report-progress-dashboard` | `904c9f0` | 🟡 đã commit, chưa push |
| 02 | Báo cáo v2: contracts, bảng cần ôn, cụm từ hay, review items | T028–T039 | `feature-10-session-feedback-phase-02-report-v2-core` | `dc9859d` | 🟡 đã commit, chưa push |
| 03 | Trạng thái `unavailable`, nút thử lại, event `session.report_requested` | T040–T048 | `feature-10-session-feedback-phase-03-unavailable-retry` | `75bf0ce` | 🟡 đã commit, chưa push |
| 04 | Lệnh gọi mô hình thứ hai: bài nghe, nói lại, đánh giá mục tiêu | T049–T056 | `feature-10-session-feedback-phase-04-practice-exercises` | `47096e7` | 🟡 đã commit, chưa push |
| 05 | Web cho các phần mới | T057–T065 | `feature-10-session-feedback-phase-05-web-new-parts` | `PHASE5HASH` | 🟡 đã commit, chưa push |
| 06 | Kiểm chứng, tài liệu, việc của owner | T066–T073 | — | — | ⚪ chưa làm |
| 07 | Converge: 3 chỗ code đã có chưa đúng spec | T074–T076 | — | — | ⚪ chưa làm |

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

## Chỗ code đã có chưa đúng spec (phase 7)

- **T074**: điểm phát âm trong báo cáo đang là điểm trung bình **cả ngày** của người học, không phải điểm của phiên này (FR-010).
- **T075**: lỗi do mô hình tìm ra không bị loại nếu câu gốc không nằm trong lời người học (FR-006, SC-002); chưa gộp lỗi trùng câu gốc (FR-007).
- **T076**: hội thoại rất dài chưa bị giới hạn khi gửi cho mô hình.

## Hướng dẫn test phase 1 (đã có code)

1. Chạy `npm run infra:up`, `npm run db:migrate:local` (conversation-svc, user-svc), rồi `npm run dev:local`.
2. Đăng nhập, bắt đầu hội thoại, nói ít nhất 3 câu có lỗi (ví dụ "I very like it"), kết thúc phiên.
3. Trong vòng một phút có thông báo "Báo cáo đã sẵn sàng" ở mọi tab. Mở báo cáo: lỗi (lọc theo loại), từ vựng (nút nghe), chỉ số nói, transcript, nút "Luyện phát âm câu này".
4. Phiên dưới 3 lượt: báo cáo rút gọn, không gọi mô hình.
5. Trang chủ: streak, phút, số phiên, biểu đồ 7/30 ngày kèm bảng chữ, phiên gần đây; tài khoản mới thấy trạng thái trống.
6. Chưa chạy: `scripts/smoke-report.mjs` (cần Docker), Gemini thật.

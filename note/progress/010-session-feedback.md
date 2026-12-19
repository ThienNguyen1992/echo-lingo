# 010 · session-feedback

> Spec: `specs/010-session-feedback/` (spec, plan, research, data-model, contracts, quickstart, tasks; thư mục `specs/` không nằm trong git) · Backlog: `tasks/11-session-feedback.md`
> Mục tiêu: Kết thúc phiên → hệ thống tạo báo cáo (lỗi đã sửa, từ vựng mới, tốc độ nói, điểm phát âm) **bất đồng bộ qua event**; dashboard hiển thị tiến độ, streak.
> Phụ thuộc: feature 004 (mốc thời gian từng từ), feature 008 (event điểm phát âm).
> Trạng thái: 🟡 specify ✅ clarify ✅ (3 câu) plan ✅ tasks ✅ analyze ✅ converge ✅ · implement: phase 1–2 đã commit (chưa push); phase 3–6 chưa làm; phase 7 (converge) 3 lỗi của code đã có.

## Các phase

76 task, 7 phase (`specs/010-session-feedback/tasks.md`). 27 task của phase 1 đã xong (FB-01–FB-27, do Antigravity làm và tôi review/sửa).
Đề của thầy nâng 010 lên **Must**, nên spec mô tả cả phần còn thiếu: bảng cần ôn, cụm từ hay, bài nghe hiểu, bài nói lại, đánh giá theo mục tiêu, trạng thái "không tạo được" + nút thử lại.

| Phase | Nội dung | Task | Branch | Commit | Trạng thái |
|---|---|---:|---|---|---|
| 01 | Báo cáo, tiến độ, dashboard (nền) | T001–T027 | `feature-10-session-feedback-phase-01-report-progress-dashboard` | `904c9f0` | 🟡 đã commit, chưa push |
| 02 | Báo cáo v2: contracts, bảng cần ôn, cụm từ hay, review items | T028–T039 | `feature-10-session-feedback-phase-02-report-v2-core` | `PHASE2HASH` | 🟡 đã commit, chưa push |
| 03 | Trạng thái `unavailable`, nút thử lại, event `session.report_requested` | T040–T048 | — | — | ⚪ chưa làm |
| 04 | Lệnh gọi mô hình thứ hai: bài nghe, nói lại, đánh giá mục tiêu | T049–T056 | — | — | ⚪ chưa làm |
| 05 | Web cho các phần mới | T057–T065 | — | — | ⚪ chưa làm |
| 06 | Kiểm chứng, tài liệu, việc của owner | T066–T073 | — | — | ⚪ chưa làm |
| 07 | Converge: 3 chỗ code đã có chưa đúng spec | T074–T076 | — | — | ⚪ chưa làm |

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

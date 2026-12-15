# 012 · correction-modes

> Spec: `specs/012-correction-modes/` (gitignored) · Backlog: `note/FEATURES.md` mục 16, 17
> Mục tiêu: người học chọn 3 chế độ sửa lỗi (Fluency First, Balanced, Accuracy First); thẻ sửa lỗi 4 dòng; mọi lỗi được lưu theo buổi để feature 010 dùng; nút "Nói lại" chấm phát âm câu đã sửa.
> Phụ thuộc: 002 (hồ sơ), 003–005 (hội thoại, `StructuredLlm`), 008 (chấm phát âm). Phải xong trước 010.
> Xong khi: Balanced chỉ hiện thẻ cho lỗi đổi nghĩa hoặc lặp lại (tối đa 1/lượt); Fluency First không hiện thẻ nhưng lưu hết; Accuracy First hiện thẻ cho mọi lỗi (tối đa 3/lượt); chế độ được nhớ; đo độ chính xác sửa lỗi trên bộ 100 câu có đáp án.
> Trạng thái: 🟡 specify ✅ clarify ✅ (2 câu) plan ✅ tasks ✅ analyze ✅ · implement: phase 1 đã commit, chưa push.

## Các phase

65 task, 9 phase (`specs/012-correction-modes/tasks.md`). MVP = phase 1, 2, 3, 4.

| Phase | Nội dung | Task | Branch | Commit | Trạng thái |
|---|---|---:|---|---|---|
| 01 | Setup: contracts, biến môi trường, khung bộ câu có đáp án | T001–T004 | `feature-12-correction-modes-phase-01-setup` | (điền sau commit) | 🟡 đã commit, chưa push |
| 02 | Nền: cột `correctionMode` (user-svc), bảng `mistakes`, bộ phân tích | T005–T014 | `feature-12-correction-modes-phase-02-foundational` | — | ⚪ |
| 03 | US2 Chọn và nhớ chế độ sửa lỗi | T015–T021 | `feature-12-correction-modes-phase-03-us2-choose-mode` | — | ⚪ |
| 04 | US1 Thẻ sửa lỗi ở chế độ Balanced | T022–T034 | `feature-12-correction-modes-phase-04-us1-balanced-card` | — | ⚪ |
| 05 | US3 Fluency First: không ngắt, lưu hết | T035–T038 | `feature-12-correction-modes-phase-05-us3-fluency` | — | ⚪ |
| 06 | US5 Danh sách lỗi của buổi trong Lịch sử | T039–T044 | `feature-12-correction-modes-phase-06-us5-saved-list` | — | ⚪ |
| 07 | US4 Accuracy First: thẻ cho mọi lỗi | T045–T048 | `feature-12-correction-modes-phase-07-us4-accuracy` | — | ⚪ |
| 08 | US6 Nói lại câu đã sửa (cần engine thật cho T054) | T049–T056 | `feature-12-correction-modes-phase-08-us6-say-again` | — | ⚪ |
| 09 | Polish: bộ 100 câu, đo, ADR, ảnh, converge | T057–T065 | `feature-12-correction-modes-phase-09-polish` | — | ⚪ |

## Phase 1 — Setup 🟡 (T001–T004)

**Đã làm:**
- `packages/contracts/src/corrections.ts`: `CorrectionMode` (3 chế độ, mặc định `balanced`), `MistakeKind`, `MistakeCategory` (14 loại), `Correction` (thẻ), `Mistake`, `MistakeList`, `CorrectionsEvent`; fixture dùng chung `fixtures/corrections/corrections-event.json`.
- `CORRECTION_ANALYSIS_TIMEOUT_MS` (1000–10000, mặc định 4000) trong `env.schema.ts`, `.env.example`, `compose.yml`.
- Khung `apps/conversation-svc/test/fixtures/correction-set.json` (chưa có câu nào; điền ở phase 9) và test hình dạng của nó.

**Test những gì → cách test → kết quả mong đợi**

| # | Kiểm tra gì (yêu cầu) | Lệnh | Mong đợi |
|---|---|---|---|
| 1.1 | Hình dạng contracts (T001, T002) | `npm run test --workspace=@echo-lingo/contracts` | 136 test pass, trong đó `corrections.test.ts` 14 test |
| 1.2 | Biến timeout có mặc định và giới hạn (T003) | `npm run test --workspace=conversation-svc -- env-schema` | 5 test pass (mặc định 4000; 999, 10001, `soon` bị từ chối) |
| 1.3 | Khung bộ câu có đáp án (T004) | `npm run test --workspace=conversation-svc -- correction-set` | 3 test pass |
| 1.4 | Toàn bộ conversation-svc không hỏng | `npm run test --workspace=conversation-svc` | 49 suite, 449 test pass |

**Checkpoint:** contracts build được và export `corrections`; chưa có hành vi nào thay đổi cho người dùng. Đã chạy ngày 2026-12-15: pass (eslint 0 lỗi, prettier sạch, typecheck web sạch).

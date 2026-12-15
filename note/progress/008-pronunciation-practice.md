# 008 · pronunciation-practice

> Spec: `specs/008-pronunciation-practice/` (gitignored) · Backlog: `tasks/09-pronunciation.md`
> Mục tiêu: Trang luyện phát âm: nghe mẫu → ghi âm → chấm điểm → thấy từ/âm nào sai, so sánh IPA và cao độ với bản mẫu, nhận gợi ý sửa **dành riêng cho người Việt**, và luyện nghe phân biệt cặp âm (ship / sheep). Đây là điểm nhấn của đồ án và là mục "Luyện phát âm trực quan" (4.3) trong đề của thầy.
> Phụ thuộc: feature 001–005 (đã xong). Phần chấm trong hội thoại (PR-44) nằm ngoài phạm vi.
> Xong khi: Đọc sai âm cuối/âm "th" cố ý → hệ thống tô đỏ đúng từ và đưa gợi ý tiếng Việt đúng nhóm lỗi; bài "Nghe và chọn" chạy với IPA và nghĩa tiếng Việt.
> Trạng thái: 🟡 specify ✅ (bổ sung 2026-12-13 theo đề: US6, FR-021…025) plan ✅ tasks ✅ analyze ✅ · implement: đang làm, tự làm không giao Antigravity.

## Các phase

92 task, 10 phase (`specs/008-pronunciation-practice/tasks.md`). MVP = phase 1, 2, 4, 5.

| Phase | Nội dung | Task | Branch | Commit | Trạng thái |
|---|---|---:|---|---|---|
| 01 | Setup: biến môi trường, compose, phụ thuộc Python, recharts | T001–T004 | `feature-08-pronunciation-practice-phase-01-setup` | (commit phase 1) | 🟡 đã commit, chưa push |
| 02 | Nền: chuyển bộ giải mã audio sang py-common, engine giả, khung service | T005–T016 | `feature-08-pronunciation-practice-phase-02-foundational` | | ⚪ |
| 03 | Engine thật (cần máy chủ repo, tải 2,4 GB) | T017–T022 | `feature-08-pronunciation-practice-phase-03-real-engine` | | ⚪ |
| 04 | US1 Đọc câu và xem điểm, tô màu từng từ | T023–T034 | `feature-08-pronunciation-practice-phase-04-us1-score` | | ⚪ |
| 05 | US2 Âm nào sai và cách sửa (gợi ý tiếng Việt) | T035–T050 | `feature-08-pronunciation-practice-phase-05-us2-hints` | | ⚪ |
| 06 | US3 So sánh ngữ điệu và giọng với bản mẫu | T051–T059 | `feature-08-pronunciation-practice-phase-06-us3-compare` | | ⚪ |
| 07 | US4 Duyệt nhóm lỗi, luyện nhiều lần | T060–T067 | `feature-08-pronunciation-practice-phase-07-us4-browse` | | ⚪ |
| 08 | US5 Điểm đưa vào tiến độ | T068–T077 | `feature-08-pronunciation-practice-phase-08-us5-progress` | | ⚪ |
| 09 | US6 Nghe và chọn cặp âm (minimal pairs) | T078–T084 | `feature-08-pronunciation-practice-phase-09-us6-pairs` | | ⚪ |
| 10 | Polish: ADR, pattern, đo, converge | T085–T092 | `feature-08-pronunciation-practice-phase-10-polish` | | ⚪ |

## Phase 1 — Setup 🟡 (T001–T004)

**Đã làm:**
- `.env.example` có khối cài đặt cho `pronunciation-svc` (engine chấm, số lượt chấm đồng thời, ngưỡng tô màu, giọng mẫu…).
- `compose.yml`: `pronunciation-svc` nhận các cài đặt đó, chờ `speech-svc` khỏe rồi mới chạy, `start_period` 900 giây vì lần đầu tải model.
- `apps/pronunciation-svc/pyproject.toml`: thêm `python-multipart`, `httpx`, `numpy`; extra `test` (`pytest-cov`, `respx`); extra `engine` (`openpronounce`, torch bản CPU) chưa cài; `uv.lock` đã làm mới.
- `apps/web`: thêm `recharts` (cho biểu đồ cao độ ở phase 6); `package-lock.json` chỉ thêm `recharts` và các gói đi kèm.

**Test những gì → cách test → kết quả mong đợi**

| # | Kiểm tra gì | Lệnh | Mong đợi |
|---|---|---|---|
| 1.1 | Biến mới có trong `.env.example` | `Select-String -Path .env.example -Pattern '^(ASSESSOR_ENGINE|ASSESS_CONCURRENCY|ASSESS_QUEUE_MAX|ASSESS_TIMEOUT_SEC|ASSESS_MAX_SECONDS|RATING_YELLOW|RATING_RED|REFERENCE_VOICE|SPEECH_TIMEOUT_SEC|PRONUNCIATION_FAST)='` | 10 dòng |
| 1.2 | compose hợp lệ về cú pháp | `npx.cmd prettier --check compose.yml .env.example` | không báo lỗi |
| 1.3 | Khóa Python khớp `pyproject.toml` | `uv lock --check` | `Resolved … packages` không đổi |
| 1.4 | `recharts` có trong web | `Select-String -Path apps/web/package.json -Pattern recharts` | một dòng `"recharts": "^3…"` |
| 1.5 | Web vẫn build và pass test | `npm.cmd run typecheck; npm.cmd run test --workspace=web` | typecheck sạch, 108 test pass |

**Checkpoint**: phase 1 chỉ là cấu hình và phụ thuộc, chưa có hành vi mới nhìn thấy được. Chưa chạy compose thật (Docker Desktop không dùng), chưa chạy CI.

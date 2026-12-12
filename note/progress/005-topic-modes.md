# 005 · topic-modes

> Spec: đã tạo 2026-12-12 (`specs/005-topic-modes/spec.md`, gitignored) · Backlog: `tasks/06-topic-modes.md`
> Mục tiêu: Thư viện chủ đề soạn sẵn (có kịch bản nhập vai, từ vựng mục tiêu) và chủ đề người học tự nhập.
> Phụ thuộc: feature 003, 004 (đọc từ mục tiêu bằng TTS, lượt nói cũng tick từ).
> Xong khi: Chọn chủ đề có sẵn hoặc tự nhập → AI nhập vai đúng kịch bản → panel từ vựng tự tick khi người học dùng từ.
> Trạng thái: 🟡 specify ✅ clarify ✅ (4 câu) plan ✅ tasks ✅ analyze ✅ (15 góp ý đã sửa trong spec/data-model/contract/tasks) · implement: phase 1 xong, đã push.

## Các phase

76 task, 8 phase (`specs/005-topic-modes/tasks.md`, gitignored). MVP = phase 1–3.

| Phase | Nội dung | Task | Branch | Commit | Trạng thái |
|---|---|---:|---|---|---|
| 01 | Setup: biến môi trường | T001–T002 | `feature-05-topic-modes-phase-01-setup` | `4ae80b6` | ✅ đã push 2026-12-12 |
| 02 | Nền: contracts, migration `0003_topics`, repository, StructuredLlm, hook cho mode | T003–T016 | `feature-05-topic-modes-phase-02-foundational` | — | ⚪ |
| 03 | US1 Luyện chủ đề có sẵn (MVP) | T017–T034 | `feature-05-topic-modes-phase-03-us1-library` | — | ⚪ |
| 04 | US2 Panel từ mục tiêu tự tick | T035–T046 | `feature-05-topic-modes-phase-04-us2-target-words` | — | ⚪ |
| 05 | US3 Tự tạo chủ đề | T047–T058 | `feature-05-topic-modes-phase-05-us3-own-topic` | — | ⚪ |
| 06 | US4 Quản lý chủ đề của tôi, tạo bản sao | T059–T063 | `feature-05-topic-modes-phase-06-us4-my-topics` | — | ⚪ |
| 07 | US5 Màn hình bắt đầu, Lịch sử | T064–T066 | `feature-05-topic-modes-phase-07-us5-start-history` | — | ⚪ |
| 08 | Polish: ADR, pattern, smoke, đo SC, converge | T067–T076 | `feature-05-topic-modes-phase-08-polish` | — | ⚪ |

---

## Phase 1 — Setup ✅ (T001–T002)

**Đã làm:**
- `.env.example` thêm mục "conversation-svc: topics (feature 005)": `LLM_MODEL_ANALYSIS`, `TOPIC_GENERATIONS_PER_DAY`, `TOPIC_GENERATION_TIMEOUT_MS`, `TOPIC_DRAFT_SECRET`.
- `compose.yml` truyền 4 biến cho conversation-svc (mặc định 20 lượt/ngày, 10000 ms).
- `npm run env:local` tự sinh `TOPIC_DRAFT_SECRET` (48 ký tự) nếu `.env` chưa có.
- conversation-svc **chưa** đọc các biến này (T012, phase 2).

**Test những gì → cách test → kết quả mong đợi**

| # | Kiểm tra gì | Lệnh | Mong đợi |
|---|---|---|---|
| 1.1 | Biến env khớp giữa `.env.example`, schema và compose | `npm.cmd run test:scripts` | 18 pass, 0 fail |
| 1.2 | `.env` có khóa ký bản nháp | `npm.cmd run env:local` | `Added to .env: TOPIC_DRAFT_SECRET` (lần sau: `.env already has every key…`) |
| 1.3 | Compose nhận biến | `wsl -d Ubuntu -e sh -c "cd /mnt/c/Users/ad/Documents/working/university/TKPMNC && docker compose config" \| Select-String TOPIC_` | thấy 3 biến `TOPIC_*` dưới `conversation-svc` |

**Checkpoint**: 2026-12-12 — 1.1 và 1.2 đã chạy (pass); 1.3 chưa chạy (WSL đang tắt).

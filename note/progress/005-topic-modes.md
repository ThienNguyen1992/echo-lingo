# 005 · topic-modes

> Spec: đã tạo 2026-12-12 (`specs/005-topic-modes/spec.md`, gitignored) · Backlog: `tasks/06-topic-modes.md`
> Mục tiêu: Thư viện chủ đề soạn sẵn (có kịch bản nhập vai, từ vựng mục tiêu) và chủ đề người học tự nhập.
> Phụ thuộc: feature 003, 004 (đọc từ mục tiêu bằng TTS, lượt nói cũng tick từ).
> Xong khi: Chọn chủ đề có sẵn hoặc tự nhập → AI nhập vai đúng kịch bản → panel từ vựng tự tick khi người học dùng từ.
> Trạng thái: 🟡 specify ✅ clarify ✅ (4 câu) plan ✅ tasks ✅ analyze ✅ (góp ý chưa sửa) · implement: đang làm phase 1.

## Các phase

76 task, 8 phase (`specs/005-topic-modes/tasks.md`, gitignored). MVP = phase 1–3.

| Phase | Nội dung | Task | Branch | Commit | Trạng thái |
|---|---|---:|---|---|---|
| 01 | Setup: biến môi trường | T001–T002 | `feature-05-topic-modes-phase-01-setup` | — | ⚪ |
| 02 | Nền: contracts, migration `0003_topics`, repository, StructuredLlm, hook cho mode | T003–T016 | `feature-05-topic-modes-phase-02-foundational` | — | ⚪ |
| 03 | US1 Luyện chủ đề có sẵn (MVP) | T017–T034 | `feature-05-topic-modes-phase-03-us1-library` | — | ⚪ |
| 04 | US2 Panel từ mục tiêu tự tick | T035–T046 | `feature-05-topic-modes-phase-04-us2-target-words` | — | ⚪ |
| 05 | US3 Tự tạo chủ đề | T047–T058 | `feature-05-topic-modes-phase-05-us3-own-topic` | — | ⚪ |
| 06 | US4 Quản lý chủ đề của tôi, tạo bản sao | T059–T063 | `feature-05-topic-modes-phase-06-us4-my-topics` | — | ⚪ |
| 07 | US5 Màn hình bắt đầu, Lịch sử | T064–T066 | `feature-05-topic-modes-phase-07-us5-start-history` | — | ⚪ |
| 08 | Polish: ADR, pattern, smoke, đo SC, converge | T067–T076 | `feature-05-topic-modes-phase-08-polish` | — | ⚪ |

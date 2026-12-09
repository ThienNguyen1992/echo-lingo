# 004 · voice-conversation

> Spec: đã tạo 2026-12-09 (`specs/004-voice-conversation/spec.md`, gitignored) · Backlog: `tasks/05-voice-conversation.md`
> Mục tiêu: Người học nói (push-to-talk) → hệ thống nhận ra câu nói → AI trả lời bằng giọng đọc tự nhiên, có phụ đề, từng câu phát ngay khi sẵn sàng.
> Phụ thuộc: feature 003.
> Xong khi: Nói một câu → thấy transcript → nghe AI trả lời; tổng thời gian từ lúc thả nút đến lúc nghe tiếng đầu tiên ≤ 3 giây trên máy demo.
> Trạng thái: 🟡 specify ✅ clarify ✅ plan ✅ tasks ✅ (7 user story, 31 FR, 10 SC; checklist đạt, không còn [NEEDS CLARIFICATION]) — tiếp theo `/speckit-analyze` (tuỳ chọn) rồi `/speckit-implement` phase 1.

## Các phase

105 task, 10 phase (`specs/004-voice-conversation/tasks.md`, gitignored). MVP = phase 1–5.

| Phase | Nội dung | Task | Branch | Commit | Trạng thái |
|---|---|---:|---|---|---|
| 01 | Setup | T001–T004 | `feature-04-voice-conversation-phase-01-setup` | — | ⚪ |
| 02 | Nền: contracts, speech-svc (STT/TTS giả), SpeechClient, migration | T005–T022 | `feature-04-voice-conversation-phase-02-foundational` | — | ⚪ |
| 03 | US1 Nói thay vì gõ (MVP) | T023–T037 | `feature-04-voice-conversation-phase-03-us1-speak` | — | ⚪ |
| 04 | US2 Nghe AI đọc, phụ đề, công tắc giọng | T038–T056 | `feature-04-voice-conversation-phase-04-us2-hear-reply` | — | ⚪ |
| 05 | US3 AI xin nói lại khi không nghe rõ | T057–T065 | `feature-04-voice-conversation-phase-05-us3-repeat` | — | ⚪ |
| 06 | US4 Ngắt lời | T066–T071 | `feature-04-voice-conversation-phase-06-us4-interrupt` | — | ⚪ |
| 07 | US5 Nghe lại, chọn giọng và tốc độ | T072–T078 | `feature-04-voice-conversation-phase-07-us5-replay-voice` | — | ⚪ |
| 08 | US6 Ẩn phụ đề | T079–T082 | `feature-04-voice-conversation-phase-08-us6-subtitles` | — | ⚪ |
| 09 | US7 Lưu và nghe lại giọng mình | T083–T094 | `feature-04-voice-conversation-phase-09-us7-recordings` | — | ⚪ |
| 10 | Polish: ADR, độ phủ, smoke, đo SC-001…SC-006, converge | T095–T105 | `feature-04-voice-conversation-phase-10-polish` | — | ⚪ |

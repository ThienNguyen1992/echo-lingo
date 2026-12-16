# 006 · youtube-suggestion

> Spec: `specs/006-youtube-suggestion/` (gitignored) · Backlog: `tasks/07-youtube-suggestion.md`, `note/FEATURES.md` mục 4
> Mục tiêu: khi người học nói thẳng hoặc ngầm muốn xem video, đối tác AI hỏi trước, đồng ý thì hiện 1–3 thẻ video YouTube thật (tiếng Anh, nhúng được, an toàn, ≤ 20 phút) ngay trong hội thoại; xem xong được hỏi một câu mở. Việc nhận ra ý định do mô hình quyết bằng function calling, không dò từ khoá.
> Phụ thuộc: 003 (hội thoại), 002 (cấp độ), 004–005 (giọng, socket), khung media-svc. Nên xong trước 007.
> Xong khi: câu thường như “I like pho” không mở video; hỏi → đồng ý → thẻ thật; từ chối thì không thẻ; cùng chủ đề trong 24 giờ không tìm lại; lỗi thì đối tác nói nhẹ nhàng; đo trên 30 câu: recall ≥ 85 %, precision ≥ 90 %.
> Trạng thái: 🟡 specify ✅ clarify ✅ (2 câu) plan ✅ tasks ✅ (64 task) analyze ✅ · implement: chưa bắt đầu.

## Các phase

64 task, 8 phase (`specs/006-youtube-suggestion/tasks.md`). MVP = phase 1, 2, 3. Phase 4–7 độc lập nhau sau phase 3.

| Phase | Nội dung | Task | Branch | Commit | Trạng thái |
|---|---|---:|---|---|---|
| 01 | Setup: contracts, biến môi trường, spike Gemini, khung bộ câu | T001–T005 | `feature-06-youtube-suggestion-phase-01-setup` | — | ⚪ |
| 02 | Nền: migration, media-svc tìm video + cache + hạn mức, `VideoFinder`, tool trong `LlmProvider` | T006–T017 | `feature-06-youtube-suggestion-phase-02-foundational` | — | ⚪ |
| 03 | US1: đề nghị video rồi hiện thẻ khi đồng ý (2 tool, sự kiện `videos`, thẻ ở web) | T018–T031 | `feature-06-youtube-suggestion-phase-03-us1-offer-and-cards` | — | ⚪ |
| 04 | US2: nói bình thường hoặc từ chối thì không mở video | T032–T036 | `feature-06-youtube-suggestion-phase-04-us2-no-accidental-video` | — | ⚪ |
| 05 | US3: xem ngay trong hội thoại rồi được hỏi một câu mở | T037–T044 | `feature-06-youtube-suggestion-phase-05-us3-watch-and-talk` | — | ⚪ |
| 06 | US4: không có video hoặc dịch vụ lỗi thì nói nhẹ nhàng | T045–T049 | `feature-06-youtube-suggestion-phase-06-us4-failures` | — | ⚪ |
| 07 | US5: cùng chủ đề không tốn lượt tìm thứ hai, chặn `/api/media/videos` | T050–T054 | `feature-06-youtube-suggestion-phase-07-us5-reuse` | — | ⚪ |
| 08 | Hoàn thiện: bộ 30 câu, script đo, ADR, smoke, ảnh, converge | T055–T064 | `feature-06-youtube-suggestion-phase-08-polish` | — | ⚪ |

## Quyết định chính (từ plan)

- Hai tool cho mô hình: `offer_video(topic)` (ghi lại lời mời) và `suggest_youtube_video()` (chỉ gọi khi người học đã đồng ý). Máy chủ từ chối tìm nếu chưa có lời mời đang chờ, nên “hỏi trước” đúng bằng mã chứ không chỉ bằng lời nhắc.
- Lời mời lưu trên tin nhắn đối tác (`messages.video_offer_topic`), trạng thái chờ/đã từ chối đọc từ lịch sử, không thêm bảng trạng thái.
- media-svc tìm video (YouTube Data API: `search.list` + `videos.list`, 101 đơn vị mỗi lần), cache ứng viên 24 giờ theo chủ đề chuẩn hoá, đếm theo ngày và theo giờ từng người học, bộ ngắt mạch. Không thêm hạ tầng mới, không thêm sự kiện broker.
- Thẻ lưu ở bảng `message_videos`; sự kiện `videos` đến trang trước khi mô hình viết câu nói về video.
- Xem xong (hoặc bấm “Đã xem xong”) → `video:watched` → pipeline hỏi tiếp một câu mở, chỉ dựa trên tiêu đề và mô tả.

## Việc của owner

- T004: thử function calling với khoá Gemini thật (có cần gửi lại `thoughtSignature` không).
- T058, T059, T063: đo 30 câu, đo thời gian, chạy YouTube thật (cần `YOUTUBE_API_KEY` riêng cho ngày demo).

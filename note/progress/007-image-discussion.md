# 007 · image-discussion

> Spec: `specs/007-image-discussion/` (gitignored) · Backlog: `tasks/08-image-discussion.md`, `note/FEATURES.md` mục 5 và 13
> Mục tiêu: đối tác AI đưa ảnh thật (Unsplash, dự phòng Pexels) khi ảnh giúp hiểu hơn; có chế độ "Image talk" dẫn 3 bước Mô tả → Đoán → Ý kiến như phần tả tranh IELTS; người học tự tải ảnh của mình lên (jpg/png/webp ≤ 5 MB, không lưu trên máy chủ); đối tác thực sự nhìn ảnh để hỏi và sửa câu mô tả.
> Phụ thuộc: 006 (tool, media-svc, cache), 003–005 (lượt hội thoại, socket, chế độ), 012 (chế độ sửa lỗi), 002 (cấp độ).
> Xong khi: ảnh chỉ hiện khi có ích (≤ 1 trong 20 câu thường); "Ảnh khác" không lặp; Image talk đi đủ 3 bước, chỉ báo khớp; ảnh tải lên không để lại bản sao nào; Unsplash lỗi thì sang Pexels; cùng chủ đề trong 24 giờ không tìm lại; đo trên 10 ảnh: câu hỏi mở đầu nhắc ≥ 9/10 chi tiết nhìn thấy, không bịa.
> Trạng thái: 🟡 specify ✅ clarify ✅ (2 câu) plan ✅ tasks ✅ (87 task) analyze ✅ · implement: chưa bắt đầu (chờ "Làm phase 1").

## Quyết định đã chốt

- Ảnh tải lên chỉ nằm **trong bộ nhớ tạm** của conversation-svc (hết hội thoại, tối đa 2 giờ, hoặc khi khởi động lại thì xoá); không DB, không MinIO, không log. Đối tác nhìn thấy ảnh ở mọi lượt.
- Tải ảnh lên có ở **mọi chế độ**; Image talk dùng 3 bước, chế độ khác nói tự nhiên.
- Một tool `show_image(subjects, learner_asked)` (tối đa 3 chủ đề, mỗi chủ đề một ảnh); luật "không quá 1 trong 3 câu trả lời" do code giữ.
- Bước của Image talk do **server quyết** và lưu trên tin nhắn (`messages.image_step`), rồi báo cho mô hình.
- Ảnh stock do media-svc tải về cho mô hình nhìn (danh sách host cho phép, chống SSRF); `sharp` để kiểm tra, xoá EXIF và thu nhỏ ảnh tải lên (ADR 0016).
- Hai refactoring phục vụ tái dùng code 006: đổi tên `VideoStore` thành `MediaStore`, tách bộ ngắt mạch thành `ResilientCall`.

## Các phase

87 task, 9 phase (`specs/007-image-discussion/tasks.md`). MVP = phase 1, 2, 3. Phase 4–8 độc lập nhau sau phase 3 (phase 6 chỉ cần phase 5 cho kịch bản "3 bước trên ảnh tải lên").

| Phase | Nội dung | Task | Branch | Commit | Trạng thái |
|---|---|---:|---|---|---|
| 01 | Setup: contracts, biến môi trường, `sharp`, ảnh mẫu, khung bộ câu (T006 spike là việc của owner) | T001–T005, T007 | `feature-07-image-discussion-phase-01-setup` | — | ⚪ chưa làm |
| 02 | Nền: 2 refactoring, media-svc tìm ảnh (Unsplash → Pexels, cache, hạn mức, tải byte), migration, `ImageFinder`, bộ nhớ tạm, ảnh trong `LlmProvider` | T008–T022 | `feature-07-image-discussion-phase-02-foundational` | — | ⚪ chưa làm |
| 03 | US1: ảnh thật khi có ích (tool `show_image`, sự kiện `images`, thẻ ảnh, nhãn, ghi công, phóng to) | T023–T036 | `feature-07-image-discussion-phase-03-us1-pictures-when-helpful` | — | ⚪ chưa làm |
| 04 | US3: "Ảnh khác" không lặp | T037–T040 | `feature-07-image-discussion-phase-04-us3-another-picture` | — | ⚪ chưa làm |
| 05 | US2: Image talk 3 bước, chủ đề, chỉ báo bước | T041–T052 | `feature-07-image-discussion-phase-05-us2-image-talk` | — | ⚪ chưa làm |
| 06 | US4: tải ảnh của mình, kiểm tra, xoá EXIF, không lưu | T053–T062 | `feature-07-image-discussion-phase-06-us4-own-photo` | — | ⚪ chưa làm |
| 07 | US5: không tìm được ảnh thì nói nhẹ nhàng, dự phòng Pexels | T063–T068 | `feature-07-image-discussion-phase-07-us5-failures` | — | ⚪ chưa làm |
| 08 | US6: cùng chủ đề không tìm lại, giới hạn theo người học, chặn `/api/media/images` | T069–T074 | `feature-07-image-discussion-phase-08-us6-reuse` | — | ⚪ chưa làm |
| 09 | Hoàn thiện: bộ 10 ảnh và 30 câu, script đo, ADR, smoke, coverage, ảnh báo cáo, converge | T075–T087 | `feature-07-image-discussion-phase-09-polish` | — | ⚪ chưa làm |

Task cần owner (khoá thật, người dùng thử): T006, T084, T085, T086, T087.

## Hướng dẫn test

Điền sau mỗi phase. Kịch bản chạy tay đầy đủ nằm ở `specs/007-image-discussion/quickstart.md` (tám mục: ảnh khi có ích, ảnh khác, Image talk, ảnh của mình, không tìm được ảnh, tái dùng và hạn mức, khoá thật, test tự động).

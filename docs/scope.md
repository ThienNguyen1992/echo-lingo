# Phạm vi và mức ưu tiên

Đề bài chia tính năng thành ba mức và yêu cầu nhóm **đánh giá lại** mức ưu tiên theo thời lượng, năng lực, số người và chi phí.
Tài liệu này ghi lại kết quả đánh giá đó, tới ngày 2026-12-29.

## 1. Bốn điều kiện thực tế

| Điều kiện | Thực tế của dự án | Ảnh hưởng tới phạm vi |
| --- | --- | --- |
| **Thời lượng** | Khoảng 4 tuần: commit đầu tiên ngày 2026-12-02, hạn là hết tuần này | Làm xong từng tính năng rồi mới sang tính năng sau; luôn có bản chạy được để demo |
| **Số người** | Một người lập trình, có công cụ AI hỗ trợ viết code | Không chia việc song song được. Mỗi tính năng có đặc tả và test riêng để một người vẫn giữ được chất lượng |
| **Năng lực** | Lập trình ứng dụng, không huấn luyện mô hình AI | Không tự huấn luyện mô hình nào. Dùng mô hình có sẵn: Gemini hoặc Ollama, faster-whisper, Kokoro, mô hình chấm âm vị |
| **Chi phí** | Gần 0 đồng, một máy tính cá nhân không cần GPU | Giọng nói và chấm phát âm chạy trên máy mình; dịch vụ ngoài chỉ dùng gói miễn phí ([chi tiết](cost-and-scaling.md)) |

## 2. Mức ưu tiên sau khi đánh giá lại

Điểm từ 1 (thấp) tới 3 (cao). **Lợi ích** là giúp được bao nhiêu cho việc nói tiếng Anh, **Công sức** là thời gian một người phải bỏ ra. Điểm do
người làm dự án tự chấm để xếp thứ tự, không phải số đo.

| Tính năng | Mức của đề | Lợi ích | Công sức | Quyết định | Tình trạng |
| --- | --- | :-: | :-: | --- | --- |
| Hội thoại bằng giọng nói | Bắt buộc | 3 | 3 | Làm đầu tiên, mọi thứ khác dựa vào nó | Xong |
| Giao tiếp tự do | Bắt buộc | 3 | 1 | Làm cùng hội thoại | Xong |
| Chủ đề có sẵn | Bắt buộc | 3 | 1 | Làm | Xong, 71 chủ đề từ A1 tới C1 |
| Tự tạo buổi luyện tập | Bắt buộc | 3 | 2 | Làm, kèm tài liệu đính kèm | Xong |
| Tìm và hiện hình ảnh | Bắt buộc | 2 | 2 | Làm | Xong |
| Nhận ý định, gợi ý video | Bắt buộc | 2 | 2 | Làm, luôn hỏi trước khi tìm | Xong |
| Sửa ngữ pháp, cách diễn đạt | Bắt buộc | 3 | 2 | Làm, ba chế độ | Xong |
| Luyện phát âm cơ bản | Bắt buộc | 3 | 3 | Làm | Xong |
| Báo cáo và ôn tập | Bắt buộc | 3 | 2 | Làm | Xong |
| Phát âm cấp âm vị | Nâng cao | 3 | 2 | **Đẩy lên sớm**: đã phải chấm phát âm thì chấm theo âm vị mới chỉ ra được âm sai | Xong, chưa đo độ chính xác với người thật |
| Lộ trình dài hạn | Nâng cao | 3 | 1 | **Làm gọn**: dùng lại dữ liệu đã có, không thêm lời gọi AI | Xong, có mốc từng trình độ và nhịp tuần (mục 3) |
| Avatar, khớp môi | Nâng cao | 1 | 2 | **Giữ ở mức 2D**: miệng theo âm lượng ([ADR-0021](adr/0021-avatar-technology.md)) | Bản 2D xong, có 5 nét mặt; bản 3D có code, chưa có file nhân vật |
| Biểu cảm, tương tác video | Mở rộng | 1 | 3 | **Không làm** | Lý do ở mục 4 |

## 3. Lộ trình dài hạn gồm những gì

- **Bước tiếp theo** (Trang chủ): gợi ý ba chủ đề chưa luyện, theo mục tiêu người học đã chọn (du lịch, phỏng vấn, IELTS…) và trình độ. Luyện
  hết một trình độ thì gợi ý trình độ kế tiếp.
- **Lộ trình tới C1**: mỗi trình độ còn bao nhiêu chủ đề, 7 ngày qua luyện được mấy chủ đề, và giữ nhịp 3 chủ đề mỗi tuần thì khi nào xong trình độ này.
- **Điểm yếu**: gom lỗi lặp lại qua nhiều buổi và tạo buổi luyện riêng.
- **Ôn tập ngắt quãng**: từ và cụm từ quay lại đúng lúc sắp quên.
- **Trí nhớ**: AI nhớ điều người học đã kể, nếu người học đồng ý.
- **Biểu đồ tiến bộ** theo 7 và 30 ngày.

Giới hạn: hệ thống không tự đổi trình độ trong hồ sơ, vì chưa có bài kiểm tra nào đủ tin để kết luận người học đã lên trình. Nhịp 3 chủ đề
mỗi tuần là số cố định, và lộ trình chưa tính theo ngày thi.

## 4. Những gì chủ động không làm

| Không làm | Vì sao | Điều kiện để làm |
| --- | --- | --- |
| Phân tích biểu cảm qua camera | Hình khuôn mặt là dữ liệu nhạy cảm, và chưa cần cho việc luyện nói | Có sự đồng ý rõ ràng và người thử nghiệm |
| Tự huấn luyện mô hình lớn | Đề không yêu cầu; một người không đủ dữ liệu và máy | Có dữ liệu giọng người Việt được phép dùng |
| Speech-to-Speech và WebRTC | Mất phần chữ cần cho sửa lỗi ([ADR-0023](adr/0023-speech-pipeline-and-transport.md)) | Cần nói chen tự nhiên như gọi điện |
| Avatar người thật (video) | Trả phí theo phút | Có ngân sách |
| Ứng dụng cài trên điện thoại, thanh toán, Kubernetes | Ngoài mục tiêu học; web đã chạy tốt trên điện thoại | Có người dùng thật |

## 5. Còn lại trước khi nộp

Hai việc cần người thật nên không làm bằng code được: 20 bản ghi để đo độ chính xác chấm phát âm, và cho khoảng 5 người dùng thử.

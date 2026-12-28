# Chi phí, hạn mức và khả năng mở rộng

Tài liệu này trả lời ba câu hỏi: một buổi học tốn bao nhiêu tiền AI, các dịch vụ ngoài cho dùng đến đâu, và khi có
nhiều người dùng thì chỗ nào nghẽn trước. Số nào **đo được** thì ghi là đo, số nào **ước tính** thì ghi rõ giả định.
Thử tải nhỏ ngày 2026-12-27: 50 người gõ cùng lúc không lỗi, còn giọng nói bắt đầu chậm từ khoảng 4 người
([số đo](metrics.md#many-learners-at-once)).

## 1. Tiền AI của một buổi học

Chỉ mô hình ngôn ngữ (Gemini) tính tiền theo lượng dùng. Nhận giọng nói (faster-whisper), đọc thành tiếng (Kokoro), chấm
phát âm và vector trí nhớ đều chạy trên máy chủ của mình, nên không tốn tiền theo lượt, chỉ tốn CPU.

**Đo ngày 2026-12-27**, một buổi Free talk 8 lượt với `gemini-3.1-flash-lite` thật, trình độ B1, chế độ sửa lỗi
Balanced, đọc từ dòng log `gemini <việc>: prompt=… output=…`:

| Việc | Số lần gọi | Token vào | Token ra |
| --- | ---: | ---: | ---: |
| Câu mở đầu | 1 | 1.103 | 26 |
| Câu trả lời (8 lượt, 1 lượt gọi thêm lần hai sau khi hiện ảnh) | 9 | 43.128 | 537 |
| Tìm lỗi trong câu của người học (8 lượt, 1 lần quá giờ nên không có số) | 7 | 7.108 | 704 |
| Báo cáo cuối buổi | 2 | 2.503 | 1.034 |
| **Cộng** | **19** | **53.842** | **2.301** |

Giá trả phí của mô hình này là 0,25 USD cho 1 triệu token vào và 1,50 USD cho 1 triệu token ra
([bảng giá Gemini](https://ai.google.dev/gemini-api/docs/pricing), xem ngày 2026-12-27). Vậy buổi đo tốn khoảng
**0,017 USD**, chưa trừ phần được giảm giá nhờ bộ nhớ đệm của Google.

**Ước tính** cho buổi dài hơn, giả định 20 lượt nói: khoảng **0,04 USD**. Ba điều kéo chi phí lên hay xuống:

- Khoảng 4.000 token của mỗi câu trả lời là lời dặn cố định (vai, trình độ, an toàn, công cụ). Đây là phần lớn nhất. Các phần
  cố định được đặt lên đầu để Google có thể dùng lại từ bộ nhớ đệm; trong buổi đo, 4 trên 9 lần gọi được dùng lại một phần.
- Khi có ảnh trên màn hình, mỗi câu trả lời thêm khoảng 2.300 token (đo với 2 ảnh).
- Lịch sử gửi kèm dừng ở 30 lượt gần nhất (`LLM_HISTORY_TURNS`) và câu trả lời dài tối đa 256 token
  (`LLM_MAX_OUTPUT_TOKENS`), nên buổi dài không làm chi phí mỗi lượt tăng mãi.

So với mô hình nói trực tiếp (Speech-to-Speech), xem [ADR-0023](adr/0023-speech-pipeline-and-transport.md).

## 2. Hạn mức của dịch vụ ngoài

| Dịch vụ | Hạn mức | Hệ thống tự giữ thế nào | Hết thì người học thấy gì |
| --- | --- | --- | --- |
| Gemini, gói miễn phí | 500 lần gọi một ngày và 15 lần một phút cho mỗi mô hình (đo trên tài khoản của dự án, 2026-12) | `LLM_MODEL_ANALYSIS` cho phép tách việc phân tích sang mô hình khác; thử lại có chờ; ngắt mạch khi lỗi liên tục | Câu báo tiếng Việt; lời đã nói vẫn được lưu |
| YouTube Data API | `search.list` 100 lần một ngày; các lệnh khác chung 10.000 đơn vị một ngày ([cách tính](https://developers.google.com/youtube/v3/determine_quota_cost), xem 2026-12-27) | Bộ nhớ đệm trong Redis; mỗi lần tìm tính 101 đơn vị trên mức 9.000 (`VIDEO_DAILY_UNIT_LIMIT`), tức tối đa 89 lần tìm một ngày; mỗi người học cũng có mức riêng mỗi giờ | Bạn trò chuyện nói hôm nay không tìm được video và nói tiếp |
| Unsplash, gói thử | 50 lần một giờ; gói chính thức 1.000 ([tài liệu](https://unsplash.com/documentation), xem 2026-12-27) | Dừng ở 45 (`UNSPLASH_HOURLY_LIMIT`), có bộ nhớ đệm; Pexels dự phòng nếu có khoá | Nói tiếp mà không có ảnh |
| Google Sign-In | Không tính theo lượt | | Vẫn đăng nhập được bằng email |

Cách tính "101 đơn vị một lần tìm" theo quy định cũ của YouTube (tìm = 100 đơn vị). Quy định mới đếm số lần tìm riêng;
mức 89 lần vẫn nằm dưới 100, nên chưa cần đổi.

**Gói miễn phí đủ cho bao nhiêu người?** Buổi đo 8 lượt dùng 20 lần gọi, tức khoảng 25 buổi như vậy một ngày. Mỗi lượt nói dùng
2 lần gọi (trả lời và tìm lỗi), nên 15 lần một phút chỉ đủ cho 3–4 người nói cùng lúc nếu mỗi người nói hai lượt một phút. Đủ để
demo và chấm, không đủ để mở cho cả lớp.

## 3. Chỗ nghẽn khi có nhiều người

Xếp theo thứ tự gặp trước:

1. **Hạn mức Gemini miễn phí**, như trên. Cách sửa: bật trả phí, không phải sửa code.
2. **CPU cho giọng nói.** Một lượt nói đo được 0,55 giây nhận giọng và tiếng đầu tiên sau 2,76 giây (trung vị, i5-14400F, không có GPU,
   một người dùng; xem [metrics.md](metrics.md)). `speech-svc` là một tiến trình giữ mô hình trong bộ nhớ, nên nhiều người nói cùng lúc
   phải chia nhau CPU. Cách sửa: chạy nhiều bản `speech-svc` sau bộ cân bằng tải (dịch vụ này không giữ trạng thái), hoặc dùng GPU.
3. **Chấm phát âm.** Bộ nhớ đo được 1,8 GB cho một tiến trình và chấm từng bản ghi một (`ASSESS_CONCURRENCY=1`). Cũng không giữ trạng
   thái nên chạy thêm bản được.
4. **`conversation-svc` và `api-gateway` chỉ chạy được một bản**, vì còn trạng thái trong bộ nhớ (mục 4). Với việc chờ mạng là
   chính, một bản Node phục vụ được nhiều người, nên đây không phải chỗ nghẽn đầu tiên.
5. **PostgreSQL.** Mỗi lượt chỉ vài câu đọc ghi theo khoá; chưa thấy là vấn đề ở quy mô đồ án.

## 4. Trạng thái đang nằm trong bộ nhớ

Đây là lý do chưa thể chạy hai bản của cùng một dịch vụ. Tất cả là lựa chọn có chủ ý cho một máy chủ.

| Ở đâu | Giữ gì | Chạy hai bản thì hỏng gì | Cần đổi thành |
| --- | --- | --- | --- |
| [`active-turns.ts`](../apps/conversation-svc/src/turns/active-turns.ts) | Câu trả lời đang chạy | Hai câu trả lời cùng lúc cho một buổi; nút Dừng không tới đúng bản | Khoá Redis theo buổi, kênh Redis cho lệnh dừng |
| [`turn-relay.ts`](../apps/api-gateway/src/conversation/turn-relay.ts) và Socket.IO | Lượt đang chuyển tiếp, danh sách tab | Tab nối vào bản khác không nhận được gì | Bộ nối Redis của Socket.IO |
| [`in-memory-picture.memory.ts`](../apps/conversation-svc/src/images/in-memory-picture.memory.ts) | Ảnh người học vừa gửi | AI không thấy lại ảnh | MinIO với hạn xoá ngắn |
| [`repeat-counter.ts`](../apps/conversation-svc/src/speech/repeat-counter.ts) | Số lần xin nói lại | Đếm lại từ đầu | Bộ đếm Redis |
| [`weakness-practice.service.ts`](../apps/conversation-svc/src/weaknesses/weakness-practice.service.ts) | Buổi luyện đang tạo | Bấm hai lần tạo hai buổi | Khoá Redis theo người học |
| [`google-auth.controller.ts`](../apps/user-svc/src/auth/google/google-auth.controller.ts) | Mã đăng nhập Google đã dùng | Mã có thể dùng lại ở bản kia trong thời gian còn hạn | Redis |
| [`outbox-relay.ts`](../packages/nest-common/src/messaging/outbox-relay.ts) | Không giữ khoá dòng khi gửi | Một sự kiện gửi hai lần (bên nhận đã chịu được) | `FOR UPDATE SKIP LOCKED` |

Giới hạn số lần gọi, danh sách tài khoản đã xoá và bộ nhớ đệm video đã nằm trong Redis, nên dùng chung được ngay.

## 5. Thứ tự nên làm khi có nhiều người thật

1. Bật trả phí cho Gemini và đặt ngân sách trên Google Cloud.
2. Thử tải với 10, 30 rồi 100 người nói cùng lúc, đo thời gian tới tiếng đầu tiên.
3. Chạy thêm bản `speech-svc`, vì phép đo ở bước 2 nhiều khả năng dừng ở đó.
4. Chuyển trạng thái ở mục 4 sang Redis, rồi mới chạy nhiều bản `conversation-svc` và `api-gateway`.

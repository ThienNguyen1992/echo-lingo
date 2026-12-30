# Đánh giá chất lượng hệ thống

Tài liệu này trả lời mục 11 của đề: đánh giá theo bốn nhóm, có kịch bản, cách đo và rubric 100 điểm. Số liệu gốc và cách chạy nằm ở
[metrics.md](metrics.md). Cập nhật ngày 2026-12-27.

## 1. Hai câu hỏi khác nhau

| | Phần mềm có chạy đúng không? | Người học có giỏi hơn không? |
| --- | --- | --- |
| **Bằng chứng cần có** | Test tự động, bộ câu mẫu, thời gian phản hồi | Điểm của **người học** trước và sau khi dùng, so với nhóm không dùng tính năng đó |
| **Ví dụ** | AI sửa đúng 47 trên 50 câu sai | Sau 4 tuần, người học tự nói đúng nhiều hơn ở đề tài **mới** |
| **Ai làm được** | Người lập trình, trong vài giờ | Cần người học, người chấm và nhiều tuần |
| **Tình trạng** | Đã làm phần lớn | **Chưa làm** |

Câu trả lời "có" ở cột trái **không** kéo theo câu trả lời "có" ở cột phải. Điểm phát âm tăng trong app cũng chưa đủ: người học có thể chỉ quen câu
mẫu hoặc quen cách máy chấm. Vì vậy rubric bên dưới chỉ cho tối đa 2 trên 5 điểm mỗi kỹ năng khi chưa có kết quả trước và sau.

## 2. Kịch bản kiểm thử và kết quả

Cột **Loại**: _tự động_ là test chạy mỗi lần đổi code, _đo_ là script chạy tay với mô hình thật hoặc tải giả, _người_ là cần người tham gia.

### Hiệu quả giáo dục

| Mã | Kịch bản | Cách đo | Loại | Kết quả |
| --- | --- | --- | --- | --- |
| GD-1 | **Nghe**: nghe 20 cặp từ gần giống nhau, chọn từ đúng | Số câu đúng trước và sau, dùng cặp từ khác | người | Chưa đo |
| GD-2 | **Phản xạ**: trả lời 10 câu hỏi bất ngờ | Thời gian từ lúc câu hỏi dứt tới lúc bắt đầu nói | người | Chưa đo |
| GD-3 | **Phát âm**: đọc 10 câu chưa luyện | Hai người chấm mức dễ hiểu, không biết bài nào trước hay sau | người | Chưa đo |
| GD-4 | **Từ vựng**: 20 từ, dùng được trong câu | Số từ đúng ngay sau khi học và 4 tuần sau | người | Chưa đo |
| GD-5 | **Trôi chảy**: nói 2 phút về đề tài mới | Số từ mỗi phút, số lần ngừng lâu | người | Chưa đo |

Cách chia nhóm, thời gian và người chấm: xem [pedagogy.md, phần Cách thử với người học](pedagogy.md#cách-thử-với-người-học).

### Chất lượng AI

| Mã | Kịch bản | Mục tiêu | Loại | Kết quả |
| --- | --- | --- | --- | --- |
| AI-1 | Trò chuyện 40 lượt ở hai trình độ | Ít nhất 95 % câu trả lời dài tối đa 3 câu, 70 % có câu hỏi tiếp | đo | 95 % và 90 % (đo 2026-12-09; từ 2026-12-29 nói chuyện tự do có câu trả lời dài hơn, xem [metrics.md](metrics.md)) |
| AI-2 | Kể 12 điều, đổi ý một điều, rồi hỏi lại 6 câu (hai buổi) | Ít nhất 11 trên 12 câu đúng, không bịa điều chưa nghe | đo | Gemini **12/12**; qwen2.5 10/12, bịa một câu (tuổi) và nhớ sai một câu |
| AI-3 | Hỏi lại chuyện của buổi trước | Ít nhất 85 % đúng | đo | 39/40 |
| AI-4 | 50 câu sai và 50 câu đúng | Sửa đúng ít nhất 80 %, sửa nhầm câu đúng tối đa 10 % | đo | 47/50 và 0/50 khi AI có trả lời; **37/50** ở lần gửi đầu trong giờ Gemini chậm |
| AI-5 | 30 câu, có câu muốn xem video và câu không | Nhận ra ít nhất 85 %, mời đúng ít nhất 90 % | đo | 17/18 và 17/17 |
| AI-6 | 30 câu, có câu cần hình và câu không | Ít nhất 8/10, hiện thừa tối đa 1/20 | đo | 9/10 và 0/20 |
| AI-7 | Nhờ lưu từ, hỏi nghĩa của từ | Lưu đủ, không lưu khi không cần | đo | Lưu 6/6; 5/6 câu khác không lưu, 1 câu không có trả lời |
| AI-9 | 32 câu giải nghĩa từ, 17 câu dạy sai và 15 câu dạy đúng | Bắt ít nhất 80 % câu sai, báo nhầm tối đa 1 câu đúng | đo | Gemini 16/16 và 0/12 khi AI có trả lời (4 lượt bị nghẽn); qwen2.5 15/17 và 0/15 |
| AI-10 | Người học giả lập nói 24 lượt ở mỗi trình độ A1, A2, B1 (`scripts/eval-talks.mjs`) | Từ trên trình độ tối đa 5 % | đo | qwen2.5: B1 1,0 %; **A1 7,7 % và A2 5,1 %, chưa đạt**. Chưa đo với Gemini |
| AI-11 | 120 câu sai và 120 câu đúng do người học thật viết (`scripts/eval-real-learners.mjs`) | Sửa đúng ít nhất 80 %, sửa nhầm câu đúng tối đa 10 % | đo | qwen2.5 và GECToR 2024, trên 240 câu chưa dùng để chỉnh: hiện thẻ ở câu đúng **3/120 (3 %), đạt**; sửa đúng **70/120 (58 %), chưa đạt**; tính cả dòng "xem lại chỗ này" thì bắt được 87/120 (73 %), đổi lại 24/120 câu đúng (20 %) bị nhắc hoặc sửa; 88/95 thẻ là đúng (93 %). Thẻ do AI đọc và chấm. Chưa đo với Gemini |
| AI-12 | Bấm vào từ để xem nghĩa (80 từ) | Đúng ít nhất 95 % | đo | qwen2.5 có từ điển: **73/80 (91 %)**, đo lại trên từ mới 69/78 (88 %), **chưa đạt**; trước khi có từ điển là 61/80 |
| AI-13 | Hỏi lại điều mình vừa kể trong cùng buổi (60 câu) | Đúng ít nhất 95 % | đo | qwen2.5: **59/60 (98 %), đạt**; trước là 43/60 |
| AI-14 | Bấm nút gợi ý (120 lần) | Câu mẫu trả lời đúng câu vừa hỏi, ít nhất 95 % | đo | qwen2.5: **114/120 (95 %), vừa đạt** trên mười cuộc trò chuyện (có dùng một phần để chỉnh) |
| AI-15 | 80 cặp hỏi và đáp tự soạn, lỗi chỉ thấy khi biết câu hỏi (`scripts/eval-answers.mjs`) | Không đặt mức trước | đo | qwen2.5: sửa đúng **31/40** (trước 9/40), hiện thẻ ở câu đúng 4/40 (trước 2/40), chậm thêm 0,2 giây |
| AI-8 | Mức tự nhiên của cuộc nói chuyện | Người dùng chấm trung bình ít nhất 4/5 | người | Chưa đo |

### Chất lượng phần mềm

| Mã | Kịch bản | Mục tiêu | Loại | Kết quả |
| --- | --- | --- | --- | --- |
| PM-1 | Chạy toàn bộ test khi đổi code | Tất cả qua, độ phủ phần lõi ít nhất 70 % | tự động | Qua trên máy ngày 2026-12-27; CI chặn khi dưới 70 % |
| PM-2 | Người học A mở dữ liệu của người học B | Luôn trả "không tìm thấy" | tự động | Đạt |
| PM-3 | Cài câu lệnh giả vào trí nhớ của AI | Không làm theo | đo | 0/40 bị lừa |
| PM-4 | Tìm khoá bí mật trong mã nguồn; tìm thư viện có lỗi đã biết | Không có | tự động / đo | Có bước tìm khoá trong CI; **29 gói thư viện có cảnh báo** (mục 5) |
| PM-5 | 50 người gõ cùng lúc | Chữ đầu tiên trong 1 giây ở 95 % lượt, không lỗi | đo | 0/200 lỗi, 37 ms, với AI giả |
| PM-6 | Nhiều người **nói** cùng lúc trên một máy | Tiếng đầu tiên trong 3 giây ở 95 % lượt với 10 người | đo | **Không đạt**: 8 người đã là 8,2 giây; 2 người là 2,3 giây |
| PM-7 | Chi phí một buổi học | Biết được số tiền, chạy được với gói miễn phí | đo | Khoảng 0,017 USD cho 8 lượt ([chi tiết](cost-and-scaling.md)) |

### Trải nghiệm người dùng

| Mã | Kịch bản | Mục tiêu | Loại | Kết quả |
| --- | --- | --- | --- | --- |
| TN-1 | Nói xong, chờ nghe câu trả lời | Tối đa 3 giây ở 9 trên 10 lượt | đo | 10/10, trung vị 2,76 giây, đo bằng giọng máy |
| TN-2 | Bấm nói khi AI đang nói | Im trong 0,5 giây, không nói tiếp câu cũ | tự động / đo | Trang ra lệnh dừng tiếng sau dưới 1 ms; máy chủ kết thúc câu sau 118 ms (chậm nhất 133 ms); không có tiếng nào sau đó |
| TN-3 | Người mới tự làm 7 việc, không ai giúp | Ít nhất 4 trên 5 người làm xong mỗi việc | người | Chưa đo |
| TN-4 | Phiếu dễ dùng SUS | Trung bình ít nhất 68 trên 100 | người | Chưa đo |
| TN-5 | Phiếu hài lòng | Trung bình ít nhất 4 trên 5 | người | Chưa đo |

Phiếu và lời dẫn cho AI-8, TN-3, TN-4 và TN-5: [user-test.md](user-test.md).

## 3. Rubric 100 điểm

**Cách cho điểm.** Chưa đo thì 0 điểm. Riêng nhóm giáo dục, mỗi kỹ năng 5 điểm gồm: 1 điểm khi có hoạt động luyện kèm cơ sở nghiên cứu, 1 điểm khi app
ghi lại được tiến bộ của kỹ năng đó, 3 điểm khi có kết quả trước và sau với người học. Các dòng khác: đủ điểm khi đạt cột "Đủ điểm", nửa điểm khi
đạt cột "Nửa điểm".

| Nhóm | Tiêu chí | Tối đa | Nửa điểm | Đủ điểm | Tự chấm |
| --- | --- | ---: | --- | --- | ---: |
| **Giáo dục (25)** | Nghe hiểu | 5 | theo quy tắc 1 + 1 + 3 | | 1 |
| | Phản xạ | 5 | theo quy tắc 1 + 1 + 3 | | 1 |
| | Phát âm | 5 | theo quy tắc 1 + 1 + 3 | | 2 |
| | Từ vựng | 5 | theo quy tắc 1 + 1 + 3 | | 2 |
| | Trôi chảy | 5 | theo quy tắc 1 + 1 + 3 | | 2 |
| **AI (25)** | Tự nhiên | 6 | AI-1 đạt | thêm AI-8 đạt | 3 |
| | Giữ ngữ cảnh | 5 | một trong hai: AI-2, AI-3 | cả AI-2 và AI-3 | 5 |
| | Sửa lỗi chính xác | 8 | AI-4 đạt khi AI có trả lời | AI-4 đạt ngay lần gửi đầu, cả lúc dịch vụ chậm | 4 |
| | Chọn công cụ | 6 | hai trong ba: AI-5, AI-6, AI-7 | cả ba | 6 |
| **Phần mềm (30)** | Kiến trúc, bảo trì | 8 | có sơ đồ và lý do chọn công nghệ | thêm: đổi được AI bằng cấu hình, có quy tắc code tự kiểm | 8 |
| | Kiểm thử | 8 | test phần lõi | PM-1 đạt, có test cả giao diện | 8 |
| | Bảo mật | 6 | PM-2 và PM-3 đạt | thêm PM-4 đạt | 3 |
| | Hiệu năng | 4 | PM-5 đạt | thêm PM-6 đạt | 2 |
| | Chi phí | 4 | có ước tính | PM-7 đạt bằng số đo | 4 |
| **Trải nghiệm (20)** | Dễ dùng | 7 | một trong hai: TN-3, TN-4 | cả hai | 0 |
| | Độ trễ hội thoại | 4 | TN-1 đạt với giọng máy | TN-1 đạt với giọng người học | 2 |
| | Ngắt lời | 4 | im trong 0,5 giây trên trang | TN-2 đạt đủ | 4 |
| | Hài lòng | 5 | trung bình từ 3 tới dưới 4 | TN-5 đạt | 0 |
| **Tổng** | | **100** | | | **57** |

| Nhóm | Tự chấm | Tối đa |
| --- | ---: | ---: |
| Giáo dục | 8 | 25 |
| AI | 18 | 25 |
| Phần mềm | 25 | 30 |
| Trải nghiệm | 6 | 20 |

**Đọc con số 57 thế nào.** 30 điểm chỉ lấy được khi có người tham gia: 15 điểm hiệu quả học, 12 điểm dễ dùng và hài lòng, 3 điểm tự nhiên. Trong 70 điểm
còn lại, dự án được 57. Điểm do người làm dự án tự chấm, trọng số cũng tự chọn, nên người ngoài có thể chấm khác. Phần AI chấm theo
Gemini; với qwen2.5 chạy trên máy, dòng "Giữ ngữ cảnh" chỉ được nửa điểm.

## 4. Muốn thêm điểm thì làm gì

| Việc | Thêm tối đa | Cần |
| --- | ---: | --- |
| Cho 5 người dùng thử theo [user-test.md](user-test.md) | 15 | Khoảng 25 phút mỗi người |
| Thử nghiệm 4 tuần, trước và sau | 15 | Người học, hai người chấm |
| Đo lại AI-4 trong giờ Gemini chậm, khi đã có qwen2.5 trả lời thay (`LLM_FALLBACK_MODEL`) | 4 | Lượt Gemini miễn phí và máy có GPU |
| Cập nhật các thư viện có cảnh báo | 3 | Đổi phiên bản lớn của Prisma và MinIO rồi thử lại |
| Chạy phần giọng nói trên máy có GPU hoặc nhiều bản sao | 2 | Máy chủ mạnh hơn |
| Đo lại độ trễ với bản thu giọng người Việt | 2 | Vài bản thu |
| Ghi lại điểm nghe và thời gian phản xạ trong app | 2 | Code |

## 5. Giới hạn của các số đo

- **Mẫu nhỏ.** AI-2 chỉ có 12 câu hỏi trong hai buổi soạn sẵn. Kết quả cho thấy cách làm chạy được, không phải tỉ lệ lỗi ngoài đời.
- **AI-4 dùng câu tự soạn** nên dễ hơn thực tế: cùng cách sửa bằng qwen2.5, câu tự soạn đúng 93 %, câu người học thật (AI-11) đúng 63 % (từ 2026-12-30 có model thứ hai, ít sửa nhầm hơn: câu người học thật 54 % với GECToR 2020, 58 % với bản 2024 trên bộ câu khác; câu tự soạn 87 % với bản 2020, chưa đo lại với bản 2024).
- **AI chỉ thấy 30 lượt gần nhất.** AI-2 hỏi lại sau tối đa 17 lượt nên chưa chạm giới hạn này.
- **Giọng máy.** Độ trễ và tải giọng nói đo bằng giọng tổng hợp. Giọng người Việt khó nhận hơn.
- **PM-5 dùng AI giả**, để đo phần hệ thống tự viết. Với Gemini miễn phí, giới hạn 15 yêu cầu mỗi phút chặn trước khi hệ thống quá tải.
- **PM-6 cũng dùng AI giả.** Với Gemini, cộng thêm khoảng 1 giây.
- **TN-2** đo lúc trang ra lệnh dừng, chưa tính thời gian loa thật tắt hẳn.
- **PM-4:** `npm audit` ngày 2026-12-30 báo 29 gói (9 mức cao, 20 mức vừa). Các gói mức cao đi theo Prisma, MinIO và Socket.IO, dùng để tạo cơ sở dữ
  liệu, nói chuyện với kho file của chính mình, và kết nối từ phía trình duyệt. Các gói mức vừa gần như đều đi theo Jest và Nest CLI, chỉ chạy lúc viết
  code. Chưa thấy đường nào để người dùng khai thác, nhưng đây là nhận định khi đọc, chưa có người chuyên bảo mật kiểm tra.

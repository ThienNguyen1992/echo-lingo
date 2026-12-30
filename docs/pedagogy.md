# Cơ sở khoa học của các tính năng

Tài liệu này trả lời mục 8 của đề. Với mỗi tính năng có 5 câu hỏi:

1. Dựa trên nguyên lý giáo dục nào?
2. Nghiên cứu nào hỗ trợ?
3. Bằng chứng có áp dụng trực tiếp cho hệ thống AI này không?
4. Hạn chế hoặc bằng chứng trái chiều là gì?
5. Kiểm chứng tính năng giúp ích cho người học bằng cách nào?

**Điều cần nói trước:** EchoLingo chưa được thử với người học thật. Các nghiên cứu dưới đây cho biết vì sao một
tính năng _có thể_ giúp ích. Chúng không chứng minh rằng EchoLingo giúp người học tiến bộ.

**Cách trích dẫn.** Mọi con số lấy từ bài báo, trang tạp chí, hoặc bản tóm tắt trong OpenAlex, ERIC và kho của trường đại học, tra ngày 2026-12-27. Cột "Đã đọc" ở
[danh sách tài liệu](#tài-liệu-tham-khảo) ghi rõ bài nào đọc toàn văn, bài nào chỉ đọc tóm tắt. Chỗ nào chưa tìm được
nghiên cứu phù hợp thì ghi là chưa có. _d_ và _g_ là cỡ hiệu ứng: số càng lớn, nhóm được học bằng cách đó càng hơn
nhóm so sánh. CI là khoảng tin cậy 95 %; khoảng chứa số 0 nghĩa là chưa chắc có tác dụng.

**Mức áp dụng** dùng trong câu 3:

- **Gần:** nghiên cứu đo hệ thống hội thoại hoặc phần mềm cùng loại.
- **Một phần:** cùng nguyên lý, khác điều kiện (giáo viên thật, lớp học, phần mềm khác).
- **Chưa có:** chưa tìm được nghiên cứu phù hợp, tính năng là lựa chọn thiết kế.

## Tổng quan

| Phương pháp trong đề                | Tính năng                                                     | Mức áp dụng |
| ----------------------------------- | ------------------------------------------------------------- | ----------- |
| Communicative Language Teaching     | [Nói chuyện tự do](#1-nói-chuyện-tự-do-bằng-giọng-nói)        | Một phần    |
| Dialogue-based CALL                 | [Nói chuyện tự do](#1-nói-chuyện-tự-do-bằng-giọng-nói)        | Gần         |
| Task-Based Language Teaching        | [Chủ đề có mục tiêu](#2-chủ-đề-có-mục-tiêu-và-thảo-luận-ảnh)  | Một phần    |
| Corrective Feedback                 | [Ba chế độ sửa lỗi](#3-ba-chế-độ-sửa-lỗi-và-nút-nói-lại)      | Một phần    |
| Pronunciation Training              | [Chấm phát âm](#4-chấm-phát-âm)                               | Gần         |
| Phân biệt âm bằng tai               | [Nghe và chọn](#5-nghe-và-chọn-cặp-âm-dễ-nhầm)                | Một phần    |
| Spaced Practice                     | [Ôn tập bằng thẻ](#6-ôn-tập-ngắt-quãng)                       | Một phần    |
| Multimedia Learning                 | [Video](#7-gợi-ý-video-có-phụ-đề), [nhân vật](#8-nhân-vật-ảo) | Một phần    |
| CEFR                                | [Nội dung theo trình độ](#9-nội-dung-theo-trình-độ-cefr)      | Một phần    |
| (kết hợp sửa lỗi và ôn ngắt quãng)  | [Báo cáo và luyện điểm yếu](#10-báo-cáo-và-luyện-điểm-yếu)    | Chưa có     |

## 1. Nói chuyện tự do bằng giọng nói

Người học nói tiếng Anh với bạn AI về chuyện hằng ngày. AI chọn kiểu trả lời theo người học:
bí thì hỏi câu dễ có hai lựa chọn, hỏi thì trả lời, đang kể say sưa thì hỏi thêm về chuyện đó, có chuyện buồn thì an ủi.
Còn lại AI đổi kiểu theo lượt: kể một câu chuyện (5–6 câu ở A1, 10–15 câu từ B1), nêu ý kiến, đáp ngắn, hoặc đặt câu hỏi
"nếu như".

| Câu hỏi        | Trả lời |
| -------------- | ------- |
| 1. Nguyên lý   | Communicative Language Teaching: học ngôn ngữ bằng cách dùng nó để trao đổi ý nghĩa. Dialogue-based CALL: luyện hội thoại với máy. |
| 2. Nghiên cứu  | Bibauw và cộng sự [1]: 17 nghiên cứu, 803 người, d = 0,58, CI [0,35; 0,82]. Hou và Min [2]: 16 nghiên cứu về kỹ năng nói, g = 0,61. Loewen và Sato [4]: tổng quan kết luận tương tác giúp phát triển ngoại ngữ, nhưng hiệu quả phụ thuộc nhiều yếu tố. |
| 3. Áp dụng     | **Gần.** Cùng loại hệ thống. Bibauw còn thấy luyện nói rồi kiểm tra nói cho kết quả tốt (d = 0,84), còn luyện viết rồi kiểm tra nói thì chưa chắc (d = 0,29, CI chứa 0). Điều này ủng hộ việc lấy giọng nói làm chính. Nhưng bài [1] ra đời trước các mô hình ngôn ngữ lớn như Gemini, và [2] vẫn coi AI tạo sinh là hướng cần nghiên cứu tiếp. |
| 4. Hạn chế     | Riêng loại hội thoại mở như Free Talk thì **chưa chắc chắn**: d = 0,57 nhưng CI [−0,10; 1,24], chỉ 6 cỡ hiệu ứng. Loại có hướng dẫn (d = 0,97) và có nhiệm vụ (d = 0,50) có bằng chứng rõ hơn. Tác dụng thấy rõ ở A1 và A2, chưa rõ ở B1 và B2. Tác giả [1] cũng cảnh báo mẫu nhỏ, và hầu hết người đánh giá chính là người làm ra hệ thống. |
| 5. Kiểm chứng  | Cho người học nói 2 phút trước và sau 4 tuần. Hai người chấm không biết bài nào trước, bài nào sau. So thêm số từ và số lượt nói mỗi buổi. |

**Ảnh hưởng tới thiết kế:** Free Talk không đứng một mình. App có chế độ chủ đề có mục tiêu, và Free Talk có gợi lại từ
đang ôn. Nhiều nhất khoảng một trên bốn câu trả lời là chuyện dài, trừ khi người học xin nghe kể, để người học vẫn nói nhiều. Tỉ lệ này là lựa chọn của
nhóm, chưa có nghiên cứu nào ở đây đo.

## 2. Chủ đề có mục tiêu và thảo luận ảnh

Người học chọn chủ đề có sẵn hoặc tự nhập, đóng vai trong một tình huống có mục tiêu và từ cần dùng. Cuối buổi có đánh
giá từng mục tiêu. Với ảnh, người học tả, đoán rồi nêu ý kiến.

| Câu hỏi        | Trả lời |
| -------------- | ------- |
| 1. Nguyên lý   | Task-Based Language Teaching: học qua nhiệm vụ gần với đời thật và có kết quả rõ ràng. |
| 2. Nghiên cứu  | Bryfonski và McKay [5]: 52 nghiên cứu về chương trình TBLT, d = 0,93. Bibauw [1]: hệ thống có mục tiêu d = 0,53, CI [0,21; 0,85]. |
| 3. Áp dụng     | **Một phần.** [5] đo chương trình dài hạn trong lớp học có giáo viên. [1] gần hơn vì đo hệ thống hội thoại, nên con số thấp hơn của [1] là mức nên kỳ vọng. |
| 4. Hạn chế     | Boers và cộng sự [6], gồm cả hai tác giả của [5], xem lại ba phân tích tổng hợp, trong đó có [5]. Kết quả làm lại khác bản gốc, và họ khuyên đọc các con số này một cách thận trọng. Vì vậy không nên dùng d = 0,93 để quảng cáo cho app. Riêng thảo luận ảnh: **chưa tìm được** nghiên cứu về tả ảnh cùng AI. |
| 5. Kiểm chứng  | Tỉ lệ mục tiêu đạt được trong báo cáo cuối buổi, qua nhiều buổi. Kiểm tra bằng một tình huống **mới** cùng loại để xem người học có chuyển được kỹ năng không. |

## 3. Ba chế độ sửa lỗi và nút Nói lại

"Ưu tiên trôi chảy" để dành lỗi cho cuối buổi. "Cân bằng" (mặc định) hiện tối đa một thẻ, chỉ khi lỗi làm đổi nghĩa hoặc
lặp lại. "Ưu tiên chính xác" hiện tối đa ba thẻ. Trong lời đáp, AI cũng nhắc lại câu đúng một cách tự nhiên (recast).
Trên thẻ, người học bấm "Nói lại" để tự nói câu đúng.

| Câu hỏi        | Trả lời |
| -------------- | ------- |
| 1. Nguyên lý   | Corrective Feedback: phản hồi giúp người học nhận ra chỗ sai và tự sửa. |
| 2. Nghiên cứu  | Lyster và Saito [3]: 15 nghiên cứu trong lớp học, 827 người. Sửa lỗi có tác dụng rõ và bền. Gợi ý để người học tự sửa (prompt) có tác dụng **lớn hơn** việc nhắc lại câu đúng (recast). |
| 3. Áp dụng     | **Một phần.** [3] là giáo viên sửa cho học sinh. Nút "Nói lại" chỉ gần giống prompt: người học phải nói ra, nhưng thẻ đã cho thấy câu đúng. Chưa có nghiên cứu nào ở đây đo cách chia ba chế độ của app. |
| 4. Hạn chế     | Với hệ thống hội thoại, bằng chứng yếu hơn: trong [1], có sửa lỗi d = 0,70 và không sửa d = 0,38, nhưng chênh lệch **chưa có ý nghĩa thống kê** (p = 0,169). [2] cũng không thấy sửa lỗi làm thay đổi kết quả. [3] cho thấy người nhỏ tuổi được lợi nhiều hơn người lớn. AI còn có thể sửa sai: đo trên 100 câu mẫu, app sửa đúng 47/50 câu sai và không sửa nhầm câu đúng nào ([metrics.md](metrics.md)). |
| 5. Kiểm chứng  | Đếm lỗi cùng loại trên 100 từ ở các buổi sau. So lỗi đã bấm "Nói lại" với lỗi chỉ đọc thẻ. Hỏi người học xem thẻ có làm họ ngại nói không. |

**Ảnh hưởng tới thiết kế:** app cho người học chọn chế độ vì chưa có bằng chứng rằng một mức sửa hợp với mọi người.

## 4. Chấm phát âm

Người học đọc một câu, app tô màu từng từ, chỉ âm sai và cho nghe giọng mẫu. Cuối buổi trò chuyện, báo cáo nêu vài từ nói
chưa rõ.

| Câu hỏi        | Trả lời |
| -------------- | ------- |
| 1. Nguyên lý   | Pronunciation Training: luyện có phản hồi ngay, từng âm cụ thể. |
| 2. Nghiên cứu  | Amrate và Tsai [7]: tổng quan hệ thống 30 bài báo về luyện phát âm bằng máy, đa số cho người lớn học tiếng Anh, tập trung vào nguyên âm và phụ âm. |
| 3. Áp dụng     | **Gần.** Cùng loại công cụ và cùng nhóm người học. Tuy vậy [7] mô tả xu hướng nghiên cứu, **không** tính cỡ hiệu ứng, nên không dùng để nói "tiến bộ bao nhiêu". |
| 4. Hạn chế     | [7] phê bình đúng điểm app cũng mắc: bài tập phần lớn là nghe rồi lặp lại và đọc thành tiếng, ít đo xem người nghe có _hiểu_ không, ít luyện trọng âm và ngữ điệu. Bộ chấm của app cũng có giới hạn: không bắt được "sheep" thay cho "ship", bỏ qua âm cuối /z/, /v/, /ð/ bị mất, và chưa đo với giọng người Việt. |
| 5. Kiểm chứng  | Người nghe không quen giọng Việt chép lại câu đã thu trước và sau khi luyện, rồi tính tỉ lệ từ nghe đúng. Trước đó phải đo độ chính xác của bộ chấm bằng 20 bản thu (việc còn mở trong [metrics.md](metrics.md)). |

**Ảnh hưởng tới thiết kế:** CEFR 2020 [12] đánh giá phát âm theo độ dễ hiểu hơn là giọng chuẩn, nên app không chấm "giống
người bản xứ". App cũng đưa phát âm vào buổi trò chuyện, không chỉ trong bài đọc câu mẫu.

## 5. Nghe và chọn: cặp âm dễ nhầm

App đọc "Say the word …" với một trong hai từ gần giống nhau, ví dụ "ship" và "sheep". Mỗi lượt dùng ngẫu nhiên một trong
bốn giọng (nam, nữ, Mỹ, Anh). Người học chọn từ mình nghe được và biết ngay đúng sai.

| Câu hỏi        | Trả lời |
| -------------- | ------- |
| 1. Nguyên lý   | Luyện tai trước: nghe ra được sự khác nhau thì mới dễ nói đúng. Phương pháp được nghiên cứu nhiều là HVPT (high variability phonetic training). |
| 2. Nghiên cứu  | Uchihara, Karas và Thomson [8]: 79 nghiên cứu, khả năng **nghe** phân biệt tăng g = 0,92 (trước và sau) và g = 0,67 (so với nhóm đối chứng), giữ được lâu dài. |
| 3. Áp dụng     | **Một phần.** HVPT cần ba yếu tố: nhiều giọng đọc, nhiều ngữ cảnh âm và phản hồi đúng sai. App có bốn giọng, phản hồi ngay và 4 cặp từ mỗi nhóm âm. Nhưng giọng của app là giọng **máy**, số từ còn ít, và app không yêu cầu luyện đủ số buổi. Vì vậy không thể lấy các con số của [8] cho app. |
| 4. Hạn chế     | Nghe tốt hơn chưa chắc nói tốt hơn: cũng nhóm tác giả này [9], trên 31 nghiên cứu, thấy phát âm chỉ tăng 10,50 % ở từ đã luyện và 4,50 % ở từ chưa luyện, chưa đủ bằng chứng là giữ được lâu. Giọng máy cũng có thể đọc không rõ ([metrics.md](metrics.md)). |
| 5. Kiểm chứng  | Kiểm tra nghe phân biệt trước và sau, dùng **từ và giọng chưa luyện**, rồi lặp lại sau một tháng. |

**Ảnh hưởng tới thiết kế:** bản đầu chỉ có một giọng. Bốn giọng được thêm vào sau khi đối chiếu với ba yếu tố của HVPT.

## 6. Ôn tập ngắt quãng

Từ mới, câu đã sửa và cụm từ hay trong báo cáo thành thẻ ôn. Thuật toán FSRS chọn ngày ôn lại sao cho khả năng còn nhớ
khoảng 90 %, mỗi ngày tối đa 20 thẻ mới.

| Câu hỏi        | Trả lời |
| -------------- | ------- |
| 1. Nguyên lý   | Spaced Practice: ôn cách quãng giúp nhớ lâu hơn ôn dồn. |
| 2. Nghiên cứu  | Kim và Webb [10]: 48 thí nghiệm, 3.411 người, tác dụng từ trung bình đến lớn. Giãn cách dài hơn thì tốt hơn khi kiểm tra **muộn**, còn kiểm tra ngay thì như nhau. |
| 3. Áp dụng     | **Một phần.** Nguyên lý dùng được trực tiếp cho thẻ từ. Nhưng [10] không đo FSRS. Phép thử công khai của FSRS [13] dùng dữ liệu ôn thẻ của 10 nghìn người dùng Anki, và chỉ đo việc **đoán đúng khi nào quên**, không đo tiến bộ tiếng Anh. |
| 4. Hạn chế     | Với **độ trôi chảy khi nói** thì khác: Kakitani và Kormos [11], 116 người Nhật, luyện cách 1 ngày và cách 7 ngày cho kết quả như nhau. Vì vậy app không nói "càng giãn càng tốt" cho việc luyện nói. [10] cũng thấy khoảng cách đều và khoảng cách tăng dần ngang nhau, nên lịch của FSRS chưa chắc hơn một lịch đơn giản. |
| 5. Kiểm chứng  | So tỉ lệ nhớ thật khi thẻ đến hạn với mức 90 % đã đặt (dữ liệu có sẵn trong `review_logs`). Kiểm tra sau 4 tuần: từ có ôn và từ không ôn của cùng một người. Đếm từ đang ôn được dùng lại khi nói. |

## 7. Gợi ý video có phụ đề

Khi người học quan tâm một đề tài, AI hỏi ý trước rồi đưa tối đa ba video. App ưu tiên độ dài hợp trình độ và video có phụ
đề, sau đó nói tiếp về nội dung vừa xem.

| Câu hỏi        | Trả lời |
| -------------- | ------- |
| 1. Nguyên lý   | Multimedia Learning: hình, tiếng và chữ bổ sung cho nhau. |
| 2. Nghiên cứu  | Reynolds và cộng sự [14]: 20 nghiên cứu, xem video có phụ đề giúp học **từ vựng**, d = 0,884 (mô hình ngẫu nhiên). |
| 3. Áp dụng     | **Một phần.** Ủng hộ việc ưu tiên video có phụ đề. Nhưng video là của YouTube, người học phải tự bật phụ đề, và app không biết họ có bật không. |
| 4. Hạn chế     | Kết quả giữa các nghiên cứu rất khác nhau (I² = 94,8 %), nên con số trung bình ít tin cậy. [14] đo từ vựng, không đo kỹ năng nói. **Chưa tìm được** nghiên cứu về việc xem video rồi nói lại với AI. |
| 5. Kiểm chứng  | Kiểm tra vài từ trong video trước, ngay sau và một tuần sau. So số từ người học nói được ở phần trò chuyện sau video. |

## 8. Nhân vật ảo

Bạn AI hiện ra như một nhân vật hoạt hình 2D có khớp miệng và nét mặt. Bản 3D là phần nâng cao.

| Câu hỏi        | Trả lời |
| -------------- | ------- |
| 1. Nguyên lý   | Multimedia Learning: nhân vật trên màn hình có thể giúp người học chú ý và thấy gần gũi. |
| 2. Nghiên cứu  | Castro-Alonso và cộng sự [15]: 32 cỡ hiệu ứng, 2.104 người, tác dụng **nhỏ** (g = 0,20). Nhân vật 2D (g = 0,38) có xu hướng hơn 3D (g = 0,11). |
| 3. Áp dụng     | **Một phần.** [15] nói về bài học đa phương tiện nói chung, không phải hội thoại ngoại ngữ. |
| 4. Hạn chế     | Với hệ thống hội thoại, [1] **không** thấy nhân vật tạo khác biệt có ý nghĩa (b = 0,20, p = 0,325). [15] cũng thấy cử chỉ, chuyển động và giọng hầu như không làm thay đổi hiệu quả. Vậy khớp miệng và nét mặt là để trải nghiệm dễ chịu, không phải để học nhanh hơn. |
| 5. Kiểm chứng  | Cho cùng một người nói với nhân vật và chỉ với giọng nói, đổi thứ tự giữa các người. So thời gian nói, số lượt và mức thoải mái tự chấm. |

**Ảnh hưởng tới thiết kế:** bằng chứng này khớp với quyết định dùng 2D làm mặc định ([ADR-0021](adr/0021-avatar-technology.md)).

## 9. Nội dung theo trình độ CEFR

Người học chọn trình độ. AI đổi độ dài câu, từ vựng và kiểu câu hỏi. Chủ đề và độ dài video cũng theo trình độ. A1 và A2
nghe giọng chậm lúc mới bắt đầu.

| Câu hỏi        | Trả lời |
| -------------- | ------- |
| 1. Nguyên lý   | CEFR: mô tả người học _làm được gì_ ở mỗi trình độ, để chọn nội dung vừa sức. |
| 2. Nghiên cứu  | CEFR Companion Volume của Hội đồng châu Âu [12]. Đây là khung tham chiếu, **không phải** thí nghiệm chứng minh hiệu quả. |
| 3. Áp dụng     | **Một phần.** Tên trình độ theo CEFR, nhưng các con số cụ thể trong prompt (ví dụ A1 nói câu 5–8 từ) là lựa chọn của nhóm, không lấy từ CEFR. Trình độ do người học tự chọn, chưa có bài kiểm tra đầu vào. Danh sách từ CEFR-J [16] được dùng để đo từ quá khó trong lời AI. |
| 4. Hạn chế     | Bibauw [1] thấy tác dụng rõ ở A1 (d = 0,68) và A2 (d = 0,70), chưa rõ ở B1 (d = 0,36) và B2 (d = −0,33). Sự khác nhau giữa các trình độ chưa có ý nghĩa thống kê, và [2] cũng không thấy trình độ làm thay đổi kết quả. Việc phát giọng chậm cho A1 và A2 **chưa tìm được** nghiên cứu phù hợp. |
| 5. Kiểm chứng  | Người dạy tiếng Anh chấm xem lời AI có đúng trình độ không, không cho biết trước trình độ. Đếm số lần người học bấm gợi ý hoặc nói không hiểu. Đã đo bằng máy với người học giả lập: qwen2.5 ở A1 còn 7,7 % từ trên trình độ, ở A2 còn 5,1 % ([metrics.md](metrics.md#keeping-the-learners-level)). |

## 10. Báo cáo và luyện điểm yếu

Sau buổi nói có báo cáo lỗi, từ mới, bài nghe và bài nói lại. Loại lỗi xuất hiện trong ít nhất 3 buổi, hoặc trong cả 2 buổi
gần nhất, được coi là điểm yếu và có buổi luyện riêng.

| Câu hỏi        | Trả lời |
| -------------- | ------- |
| 1. Nguyên lý   | Kết hợp Corrective Feedback (xem lại lỗi của chính mình) và Spaced Practice (gặp lại ở buổi sau). |
| 2. Nghiên cứu  | Gián tiếp: [3] về sửa lỗi và [10] về ôn cách quãng. Trong [1], hệ thống tập trung vào cấu trúc cụ thể có d = 0,87. |
| 3. Áp dụng     | **Chưa có** nghiên cứu nào ở đây đo báo cáo do AI viết, hoặc cách chọn điểm yếu như app. Mốc 3 buổi và 2 buổi là lựa chọn của nhóm. |
| 4. Hạn chế     | AI có thể giải thích sai: khi đo, 58 trên 61 lời giải thích là đúng ([metrics.md](metrics.md)). Nhãn "đã tiến bộ" chỉ có nghĩa là lỗi không còn xuất hiện, có thể vì người học tránh dùng cấu trúc đó. |
| 5. Kiểm chứng  | Với một lỗi, cho người học một tình huống **bắt buộc** dùng cấu trúc đó, trước và sau buổi luyện. So điểm yếu có luyện với điểm yếu chưa luyện. |

## Những phần không có cơ sở nghiên cứu ở đây

Các phần này phục vụ sự tiện dụng, không nên giới thiệu là giúp học tốt hơn: ghi nhớ thông tin người học giữa các buổi,
nút gợi ý câu trả lời, hiệu ứng và hình trang trí.

## App được nói gì và không được nói gì

| Được nói                                              | Không được nói                                    |
| ----------------------------------------------------- | ------------------------------------------------- |
| Luyện hội thoại với máy có hiệu quả ở mức trung bình trong các nghiên cứu trước | EchoLingo giúp bạn tiến bộ 0,58 bậc               |
| Phát âm rõ hơn, dễ hiểu hơn                           | Nói giống người bản xứ                            |
| Thẻ ôn giúp nhớ từ lâu hơn                            | Ôn thẻ giúp nói trôi chảy hơn                     |
| Nhân vật làm buổi nói sinh động hơn                   | Nhân vật giúp học nhanh hơn                       |

## Cách thử với người học

Phần chung cho câu 5 của các tính năng. Chưa thực hiện, cần có người tham gia.

1. **Trước:** nói 2 phút về một đề tài, đọc 10 câu, kiểm tra 20 từ, nghe phân biệt 20 cặp âm.
2. **Dùng app 4 tuần**, mỗi tuần 3 buổi. Một nửa dùng đủ tính năng. Một nửa nói chuyện với app nhưng tắt tính năng cần đo.
   Chia nhóm ngẫu nhiên.
3. **Sau:** làm lại với đề tài, câu và từ **khác** nhưng cùng độ khó. Làm lại lần nữa sau 4 tuần để xem có giữ được không.
4. **Chấm:** hai người chấm riêng, không biết bài nào trước hay sau, không biết ai ở nhóm nào.
5. **Quyền riêng tư:** xin phép trước khi thu, cho rút lui, xoá bản thu sau khi chấm.

Nếu chỉ tìm được 5–10 người thì kết quả chỉ cho thấy app có dễ dùng không và có dấu hiệu gì. Nó **không đủ** để kết luận app
có hiệu quả. Chính các nghiên cứu ở trên cũng bị phê bình vì mẫu nhỏ và vì người làm ra hệ thống tự đánh giá.

## Tài liệu tham khảo

| Số | Tài liệu | Đã đọc |
| --- | --- | --- |
| [1] | Bibauw, S., Van den Noortgate, W., François, T., & Desmet, P. (2022). Dialogue systems for language learning: A meta-analysis. _Language Learning & Technology, 26_(1), 1–24. <https://hdl.handle.net/10125/73488> | Bản PDF: phần kết quả, bàn luận, hạn chế |
| [2] | Hou, Z., & Min, S. (2026). Dialogue-based computer-assisted language learning systems for second language speaking development: A three-level meta-analysis. _ReCALL, 38_(1), 40–56. <https://doi.org/10.1017/S0958344025100268> | Tóm tắt |
| [3] | Lyster, R., & Saito, K. (2010). Oral feedback in classroom SLA: A meta-analysis. _Studies in Second Language Acquisition, 32_(2), 265–302. <https://doi.org/10.1017/S0272263109990520> | Tóm tắt |
| [4] | Loewen, S., & Sato, M. (2018). Interaction and instructed second language acquisition. _Language Teaching, 51_(3), 285–329. <https://doi.org/10.1017/S0261444818000125> | Tóm tắt, mở đầu, kết luận |
| [5] | Bryfonski, L., & McKay, T. H. (2019). TBLT implementation and evaluation: A meta-analysis. _Language Teaching Research, 23_(5), 603–632. <https://doi.org/10.1177/1362168817744389> | Tóm tắt |
| [6] | Boers, F., Bryfonski, L., Faez, F., & McKay, T. (2021). A call for cautious interpretation of meta-analytic reviews. _Studies in Second Language Acquisition, 43_(1), 2–24. <https://doi.org/10.1017/S0272263120000327> | Tóm tắt |
| [7] | Amrate, M., & Tsai, P.-h. (2025). Computer-assisted pronunciation training: A systematic review. _ReCALL, 37_(1), 22–42. <https://doi.org/10.1017/S0958344024000181> | Tóm tắt, mở đầu |
| [8] | Uchihara, T., Karas, M., & Thomson, R. I. (2025). High variability phonetic training (HVPT): A meta-analysis of L2 perceptual training studies. _Studies in Second Language Acquisition, 47_(3), 794–827. <https://doi.org/10.1017/S0272263125100879> | Tóm tắt, mở đầu |
| [9] | Uchihara, T., Karas, M., & Thomson, R. I. (2024). Does perceptual high variability phonetic training improve L2 speech production? A meta-analysis of perception-production connection. _Applied Psycholinguistics, 45_(4), 591–623. <https://doi.org/10.1017/S0142716424000195> | Tóm tắt, mở đầu |
| [10] | Kim, S. K., & Webb, S. (2022). The effects of spaced practice on second language learning: A meta-analysis. _Language Learning, 72_(1), 269–319. <https://doi.org/10.1111/lang.12479> | Tóm tắt |
| [11] | Kakitani, J., & Kormos, J. (2024). The effects of distributed practice on second language fluency development. _Studies in Second Language Acquisition, 46_(3), 770–794. <https://doi.org/10.1017/S0272263124000251> | Tóm tắt, mở đầu |
| [12] | Council of Europe. (2020). _Common European Framework of Reference for Languages: Learning, teaching, assessment – Companion volume_. ISBN 978-92-871-8621-8. <https://rm.coe.int/16809ea0d4> | Chỉ đoạn trích qua công cụ tìm kiếm |
| [13] | Open Spaced Repetition. _SRS benchmark_ (tài liệu kỹ thuật, không phải bài báo bình duyệt). <https://github.com/open-spaced-repetition/srs-benchmark> | Trang giới thiệu |
| [14] | Reynolds, B. L., Cui, Y., Kao, C.-W., & Thomas, N. (2022). Vocabulary acquisition through viewing captioned and subtitled video: A scoping review and meta-analysis. _Systems, 10_(5), 133. <https://doi.org/10.3390/systems10050133> | Một phần toàn văn |
| [15] | Castro-Alonso, J. C., Wong, R. M., Adesope, O. O., & Paas, F. (2021). Effectiveness of multimedia pedagogical agents predicted by diverse theories: A meta-analysis. _Educational Psychology Review, 33_(3), 989–1015. <https://doi.org/10.1007/s10648-020-09587-1> | Tóm tắt |
| [16] | Tono, Y. _The CEFR-J Wordlist Version 1.5_. Tokyo University of Foreign Studies. Bản dùng: <https://github.com/openlanguageprofiles/olp-en-cefrj> (danh sách từ, không phải nghiên cứu về hiệu quả) | Toàn bộ danh sách từ |

**Về con số của Bibauw [1]:** đề bài ghi d = 0,59. Bản PDF ghi d = 0,58 ở tóm tắt, phần kết quả và phần bàn luận, trang tạp
chí cũng ghi 0,58. Con số 0,59 xuất hiện ở tóm tắt trên kho lưu trữ của trường UCLouvain. Tài liệu này dùng 0,58.

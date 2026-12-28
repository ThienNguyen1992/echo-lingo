# ADR-0023: Ghép STT → LLM → TTS thay cho Speech-to-Speech, và WebSocket thay cho WebRTC

- **Status:** Accepted
- **Date:** 2026-12-27
- **Related:** ADR-0010, ADR-0011, ADR-0013, ADR-0014; `docs/cost-and-scaling.md`; `docs/metrics.md`

## Context (Bối cảnh)

Một bạn trò chuyện biết nói có thể làm theo hai cách:

- **Ghép ba chặng**: nhận giọng nói thành chữ (STT), mô hình ngôn ngữ trả lời bằng chữ (LLM), rồi đọc thành tiếng (TTS).
- **Speech-to-Speech**: một mô hình nghe thẳng âm thanh và trả lời bằng âm thanh, ví dụ Gemini Live API hay OpenAI Realtime API.

Âm thanh cũng có hai đường đi giữa trình duyệt và máy chủ: **WebSocket** hoặc **WebRTC**. Code đã theo cách ghép ba chặng qua
WebSocket từ ADR-0010 và ADR-0011. ADR này ghi lại phần so sánh mà hai ADR đó chưa có.

EchoLingo là ứng dụng **học nói**, không chỉ là ứng dụng trò chuyện. Nó cần đúng câu chữ người học đã nói để sửa lỗi, đếm từ mục tiêu,
viết báo cáo và làm thẻ ôn tập; cần chấm phát âm từng âm; và phải demo được trên một máy tính cá nhân với chi phí gần 0.

## Decision (Quyết định)

1. **Giữ cách ghép STT → LLM → TTS.** Mỗi chặng nằm sau một cổng (`SpeechClient`, `LlmProvider`) nên thay được từng chặng.
2. **Bù độ trễ bằng cách gối các chặng lên nhau**: AI viết xong câu nào thì đọc câu đó, không đợi hết câu trả lời.
3. **Người học bấm giữ để nói**, và bấm khi AI đang nói thì AI im ngay. Không làm nghe liên tục hai chiều.
4. **Giữ WebSocket (Socket.IO).** Bản ghi được gửi một lần khi thả nút; âm thanh trả về từng câu.
5. **Chỉ nghĩ lại** khi sản phẩm cần nói chen tự nhiên như gọi điện, hoặc cần tiếng đầu tiên dưới 1 giây.

## So sánh 1: ghép ba chặng và Speech-to-Speech

| Tiêu chí | Ghép STT → LLM → TTS (đã chọn) | Speech-to-Speech |
| --- | --- | --- |
| **Độ trễ** | Đo được: 2,76 giây từ lúc thả nút tới tiếng đầu tiên (trung vị), 2,98 giây (p90), trên CPU | Kiến trúc có ít chặng hơn nên có thể nhanh hơn. **Dự án chưa đo** và trang tài liệu đã đọc không nêu con số |
| **Chi phí 15 phút** (theo giá trả phí; cả hai đều có gói miễn phí với hạn mức) | Khoảng 0,04 USD cho 20 lượt (ước tính từ số token đo được); STT và TTS chạy trên máy mình | Khoảng **0,17 USD**: Gemini 4 Live tính 0,005 USD một phút nghe và 0,018 USD một phút nói [1], giả định mỗi bên nói 7,5 phút. Chưa gồm tiền sửa lỗi và báo cáo, vẫn phải gọi riêng |
| **Chữ để sửa lỗi** | Có sẵn, kèm độ tin cậy từng từ; câu nghe không rõ thì xin nói lại, không sửa bừa | Có bản chép lời vào và ra [2], nhưng AI trả lời theo âm thanh chứ không theo bản chép, nên hai bên có thể lệch nhau |
| **Chấm phát âm** | Dùng chính bản ghi của lượt nói (ADR-0013) | Vẫn cần bản ghi và dịch vụ chấm riêng |
| **Kiểm soát câu trả lời** | Xem và chặn được chữ trước khi đọc; giữ được vai, trình độ, từ mục tiêu bằng test trên chữ | Âm thanh đi thẳng ra loa, khó chặn trước |
| **Gọi công cụ** (video, ảnh, lưu từ) | Có | Có [2] |
| **Giọng và cảm xúc** | Giọng rõ, đều, chọn được tốc độ chậm cho A1–A2; không nghe được ngữ điệu của người học | Nghe và nói có ngữ điệu, tự nhiên hơn |
| **Nói chen** | Phải bấm nút | Mô hình tự nhận ra |
| **Đổi nhà cung cấp** | Đổi một biến môi trường: Gemini, Ollama hoặc bản giả để test | Mỗi hãng một giao thức riêng |
| **Riêng tư** | Âm thanh không rời máy chủ của mình, chỉ chữ được gửi đi | Giọng nói của người học được gửi cho bên thứ ba |
| **Độ dài buổi học** | Không giới hạn | Ở giao diện BidiGenerateContent, phiên chỉ có âm thanh dừng ở 15 phút nếu không bật nén ngữ cảnh [3] |

Tài liệu của OpenAI cũng chia như vậy: Speech-to-Speech hợp với ứng dụng nói chuyện trực tiếp trên trình duyệt; cách ghép chặng hợp khi
từng chặng cần nhìn thấy được hoặc thay được, ví dụ để lưu bản chép lời hay kiểm tra trước khi trả lời [4]. Sửa lỗi, báo cáo và lưu
bản chép lời chính là phần lõi của EchoLingo.

## So sánh 2: WebSocket và WebRTC

| Tiêu chí | WebSocket (đã chọn) | WebRTC |
| --- | --- | --- |
| **Là gì** | Kênh hai chiều giữa trang web và máy chủ, chạy trên TCP [5] | Bộ API của trình duyệt để gửi và nhận âm thanh, hình ảnh và dữ liệu trực tiếp với một thiết bị khác [6] |
| **Khi mạng chập chờn** | TCP gửi lại gói mất nên không mất chữ hay tiếng, đổi lại là phải chờ | Hợp với âm thanh trực tiếp: ưu tiên kịp giờ, chấp nhận mất vài gói |
| **Hợp với cách nói của ứng dụng** | Bấm giữ rồi gửi nguyên bản ghi: cần **đủ** âm thanh để nhận giọng và chấm phát âm, không cần truyền từng mili giây | Hợp với nghe nói liên tục hai chiều |
| **Hạ tầng** | Dùng lại cổng, đăng nhập và giới hạn lượt đã có | Thêm bước bắt tay, máy chủ STUN/TURN khi mạng chặn, và một máy chủ nhận luồng âm thanh |
| **Dữ liệu khác** (chữ, thẻ sửa lỗi, video) | Đi chung một kênh, đúng thứ tự với âm thanh | Phải dùng kênh dữ liệu riêng rồi tự ghép thứ tự |
| **Kiểm thử** | Chạy được bằng Playwright với máy chủ giả | Khó hơn vì cần luồng âm thanh thật |

OpenAI khuyên dùng WebRTC thay cho WebSocket khi **trình duyệt nối thẳng** tới mô hình nói [7]. Lời khuyên đó dành cho âm thanh truyền liên
tục, không phải cho cách gửi nguyên bản ghi như ở đây. Nếu sau này chọn Speech-to-Speech thì nên đổi cả hai cùng lúc.

## Consequences (Hệ quả)

- **Được**: chi phí thấp, đổi được mô hình, chạy được không cần mạng với Ollama, có chữ đáng tin cho phần học, giọng nói không rời máy chủ.
- **Mất**: chậm hơn một cuộc gọi thật, không nói chen bằng giọng được, AI không nghe ra ngữ điệu hay cảm xúc.
- **Đường nâng cấp**: thêm một chế độ "Live" riêng dùng Speech-to-Speech và WebRTC cho người học B2 trở lên muốn nói nhanh, còn các chế độ có
  sửa lỗi giữ nguyên. Trước khi làm phải đo độ trễ và chi phí thật, vì cột Speech-to-Speech ở trên dựa vào tài liệu, chưa chạy thử.

## Nguồn

Đọc ngày 2026-12-27.

1. Google, *Gemini Developer API pricing*. <https://ai.google.dev/gemini-api/docs/pricing>
2. Google, *Live API capabilities guide*. <https://ai.google.dev/gemini-api/docs/live-api/capabilities>
3. Google, *Session management with Live API*. <https://ai.google.dev/gemini-api/docs/live-api/session-management>
4. OpenAI, *Voice agents*. <https://developers.openai.com/api/docs/guides/voice-agents>
5. IETF, *RFC 6455: The WebSocket Protocol*, 2011. <https://datatracker.ietf.org/doc/html/rfc6455>
6. W3C, *WebRTC: Real-Time Communication in Browsers*, Recommendation, 13/3/2025. <https://www.w3.org/TR/webrtc/>
7. OpenAI, *Realtime API with WebRTC*. <https://developers.openai.com/api/docs/guides/realtime-webrtc>

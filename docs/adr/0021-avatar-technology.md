# ADR-0021: Công nghệ nhân vật hoạt hình — 2D SVG mặc định và 3D VRM tải lười trong trình duyệt

- **Status:** Accepted
- **Date:** 2026-12-21
- **Related:** Feature 009 (`009-avatar-virtual-mc`), FR-011–FR-013, FR-016–FR-018, FR-022, SC-003, SC-007, T037

## Context (Bối cảnh)

EchoLingo cần hiển thị bạn trò chuyện AI như một nhân vật có biểu cảm rõ ràng (đang nghe, đang nghĩ, đang nói, gật đầu, chớp mắt, thở, cười khi khen, lo lắng khi chia buồn) và nhép miệng mượt theo âm lượng giọng nói (khép miệng trong vòng `0.3 s` khi ngưng phát hoặc bị ngắt lời, SC-003). Dự án là đồ án môn học do một sinh viên phát triển, chạy demo trên laptop cá nhân (Windows) và trình duyệt di động/máy yếu, với nguyên tắc dữ liệu lời nói của người học không được gửi ra bên thứ ba khi không cần thiết.

## Decision (Quyết định)

1. **Nhân vật 2D bằng SVG inline (`Avatar2D`) làm nền tảng mặc định và đường lui an toàn.**
   Toàn bộ hình vẽ nằm trong mã nguồn React/SVG (`apps/web/src/components/avatar/avatar-2d.tsx`), không cần file ảnh ngoài `public/`, dùng CSS keyframes cho thở/gật đầu và cập nhật thuộc tính miệng trực tiếp qua `Avatar2DRenderer` không re-render React. Khi bật `prefers-reduced-motion`, chỉ giữ lại chuyển động miệng và nhãn trạng thái tiếng Việt (`Đang nghe / Đang nghĩ / Đang nói / Sẵn sàng`).
2. **Nhân vật 3D VRM chạy cục bộ trong trình duyệt bằng `three` và `@pixiv/three-vrm` (cả hai đều giấy phép MIT), nạp lười bằng `dynamic import()`.**
   Không dùng `react-three-fiber`: phòng học chỉ có một model VRM (`/avatar/partner.vrm`, `< 10 MB`) và một vòng lặp khung hình, nên không cần reconciler và tránh phải đuổi theo tương thích React 19 / Next.js 16. Đo thực tế trên bản build Next.js 16 cho thấy 6 chunk 3D có tổng dung lượng `947.3 KB` (~`0.9 MB` như dự kiến trong research R7) và hoàn toàn tách khỏi bundle khởi tạo của trang `/talk/[sessionId]`.
3. **Khớp miệng cục bộ từ `AudioQueuePlayer.analyser` (Web Audio API).**
   Hàm thuần `mouthLevel` tính RMS từ `getByteTimeDomainData` với attack `0.6`, release `0.25`, ngưỡng sàn `0.02` và đóng ngay khi idle; độ trễ dưới 1 khung hình so với âm thanh (`< 16.7 ms` ở 60 Hz).
4. **Cài đặt theo thiết bị `echo.avatar` (`auto | 3d | 2d`, mặc định `auto`) và tự động quay về 2D.**
   Phòng học luôn hiển thị bản 2D trước để vào cuộc trò chuyện ngay (FR-017). Ở chế độ `auto` hoặc `3d`, ứng dụng kiểm tra WebGL và probe `/avatar/partner.vrm` (HEAD/GET trong `8 s`); bất kỳ lỗi nào hoặc tắt WebGL đều quay về 2D và không văng lỗi (FR-016, SC-007). Chỉ người đã chọn hẳn `3d` mới thấy một dòng thông báo ngắn tiếng Việt; `auto` quay về trong im lặng.
5. **Thống nhất 2D và 3D sau interface `AvatarRenderer`** (mẫu Adapter).
6. **Biểu cảm theo câu đang nói (`moodOf`)**: khen hay vui thì cười, chia buồn thì lo lắng, nghe chuyện bất ngờ thì ngạc nhiên, đặt câu hỏi thì tò mò, còn lại bình thường. Nhận bằng danh sách cụm từ tiếng Anh ngay trong trình duyệt, không gọi thêm mô hình.

## Phạm vi: MVP và nâng cao

| Mức | Nội dung | Tình trạng |
| --- | --- | --- |
| **MVP** | Nhân vật 2D: 3 vai, giọng nói, khớp miệng theo âm lượng, biểu cảm, trạng thái nghe / nghĩ / nói, giọng Mỹ và Anh | Đã xong |
| **Nâng cao** | Nhân vật 3D VRM trong trình duyệt | Code đã xong, chưa có file nhân vật nên chưa chạy với mẫu thật |
| **Nâng cao, ngoài phạm vi** | Avatar chân thực (video người thật qua dịch vụ trả phí) | Không làm, lý do ở bảng dưới |

## Alternatives considered (Phương án khác)

| Phương án | Khả thi với đồ án | Chi phí | Độ trễ (cảm nhận của người học) | Riêng tư / offline | Vì sao chọn hoặc loại |
| --- | --- | --- | --- | --- | --- |
| **2D (SVG/CSS)** | Cao: chỉ cần React và SVG | Không tốn phí | Gần như `0` (chỉ CSS + SVG cục bộ) | Hoàn toàn cục bộ | **Chọn làm mặc định và fallback** — chạy mượt mọi thiết bị yếu và khi thiếu file VRM |
| **3D VRM trong trình duyệt (`three` + `@pixiv/three-vrm`, không R3F)** | Trung bình: cần tự làm file nhân vật, máy cần WebGL | Công cụ miễn phí (VRoid Studio, thư viện MIT) | Miệng khớp âm thanh cục bộ dưới `1` khung hình (`< 16.7 ms`); JS lazy `~0.9 MB` (`947.3 KB`) + model `< 10 MB`, không chặn vào phòng | Hoàn toàn cục bộ | **Chọn làm tùy chọn 3D** — cân bằng trực quan và kiểm soát chi phí/độ trễ |
| **Dịch vụ avatar thương mại (talking-head API)** | Thấp: cần tài khoản trả phí và bảo vệ API key | Ví dụ LiveAvatar (HeyGen): gói 99 USD/tháng, khoảng 0,09 USD/phút (tự lo AI) hoặc 0,18 USD/phút (trọn gói); gói miễn phí 5–10 phút/tháng. Một buổi 15 phút tốn khoảng 1,35–2,70 USD | Thêm một vòng gọi mạng mỗi câu rồi stream video: ước tính trễ hàng **giây** (chưa đo, trang giá không công bố) | Chữ / giọng nói rời khỏi ứng dụng | **Loại** — vi phạm mục tiêu chi phí `0`, độ trễ dưới `0.3 s` và tính riêng tư |

Giá LiveAvatar xem ngày 2026-12-26 tại <https://www.liveavatar.com/pricing>.

## Consequences (Hệ quả)

- **Dễ kiểm thử và ổn định:** Logic miệng, trạng thái và fallback 2D/3D tách khỏi thư viện 3D, chạy test đơn vị dưới 1 giây bằng `node --test` và Playwright không cần GPU thật.
- **Không chặn tiến độ khi chưa có mỹ thuật 3D:** Trong lúc owner chưa đặt file `apps/web/public/avatar/partner.vrm` (T041), toàn bộ luồng MC và nhân vật 2D vẫn chạy đầy đủ; khi thêm file VRM đạt chuẩn (có expression `aa`, `blink`, `happy`, `relaxed`), 3D tự kích hoạt ở các máy hỗ trợ WebGL.
- **Giới hạn đã biết:** Lip sync dựa theo độ lớn âm lượng thay vì từng âm vị (viseme) và biểu cảm dùng danh sách cụm từ (`moodOf`) chứ không hiểu nghĩa cả câu, nên có thể bỏ sót hoặc đoán sai. Nếu thiết bị người dùng ẩn tab, vòng lặp `requestAnimationFrame` dừng hẳn để tiết kiệm pin và dọn tài nguyên WebGL/geometry/texture khi rời phòng.

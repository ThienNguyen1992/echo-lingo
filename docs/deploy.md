# Chạy dự án trên GitHub Codespaces (bản dự phòng cho buổi demo)

Codespaces không chạy 24/7. Bật trước khi demo, demo xong thì xoá.

## Lần đầu (làm trước ngày demo)

1. Vào [github.com/settings/codespaces](https://github.com/settings/codespaces), mục **Secrets**, thêm `GEMINI_API_KEY`
   (và `YOUTUBE_API_KEY`, `UNSPLASH_ACCESS_KEY` nếu cần), cho phép repo này dùng.
2. Trên trang repo: **Code → Codespaces → New with options**, chọn đúng nhánh và máy **4 nhân**.
3. Mở bằng **VS Code trên máy tính** (extension GitHub Codespaces), không dùng trình duyệt.
4. Chờ dựng xong. Lần đầu phải build và tải model chấm phát âm khoảng 2,4 GB nên lâu.
5. Mở `http://localhost:3000`, đăng nhập bằng tài khoản demo (`DEMO_EMAIL`, `DEMO_PASSWORD` trong file `.env` của
   Codespace) và nói thử vài buổi.

## Những lần sau

Mở lại Codespace, dự án tự chạy. Xem trạng thái ở `http://localhost:3000/status`.

Nếu chưa chạy:

```bash
docker compose -f compose.yml up -d --wait
docker compose -f compose.yml logs -f --tail 50
```

## Lưu ý

- Máy tự tắt sau 30 phút không thao tác. Chỉnh trong Settings → Codespaces → **Default idle timeout** (tối đa 4 giờ).
- Miễn phí khoảng 30 giờ máy 4 nhân mỗi tháng và 15 GB lưu trữ, tính cả khi máy đang tắt.
- Muốn đổi khoá hay cấu hình: sửa `.env` hoặc secret, rồi chạy lại lệnh `up` ở trên.
- Lỡ tạo Codespace trước khi thêm khoá Gemini: thêm vào `.env` ba dòng `LLM_PROVIDER=gemini`,
  `LLM_MODEL_CHAT=gemini-3.5-flash-lite`, `LLM_MODEL_ANALYSIS=gemini-3.1-flash-lite`.
- Giữ cổng 3000 và 4000 ở chế độ **Private** (mặc định): mật khẩu cơ sở dữ liệu trong `.env` là giá trị mẫu.
- Mở bằng trình duyệt thay vì VS Code thì đăng nhập sẽ không chạy, vì web gọi API ở `localhost:4000`.

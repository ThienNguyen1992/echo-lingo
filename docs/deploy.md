# Chạy dự án trên GitHub Codespaces (bản dự phòng cho buổi demo)

Codespaces không chạy 24/7. Bật trước khi demo, demo xong thì xoá.

## Lần đầu (làm trước ngày demo)

1. Vào [github.com/settings/codespaces](https://github.com/settings/codespaces), mục **Secrets**, thêm `GEMINI_API_KEY`
   (và `YOUTUBE_API_KEY`, `UNSPLASH_ACCESS_KEY` nếu cần), chọn repo này ở **Repository access**.
2. Trên trang repo: **Code → Codespaces → New with options**, chọn đúng nhánh và máy **4 nhân**.
3. Chờ dựng xong. Lần đầu phải build và tải model chấm phát âm khoảng 2,4 GB nên lâu. Model nghe tiếng Việt (`small`) tải thêm khoảng
   490 MB; đặt `STT_MODEL_VI=off` nếu chỉ cần tiếng Anh.
4. Mở tab **Ports**, dòng `8080` → **Open in Browser**. Đây là link online của dự án:
   `https://<tên-codespace>-8080.app.github.dev`.
5. Đăng nhập bằng tài khoản demo (`DEMO_EMAIL`, `DEMO_PASSWORD` trong file `.env` của Codespace) và nói thử vài buổi.

## Cho người khác vào link

Tab **Ports**, bấm chuột phải dòng `8080` → **Port Visibility → Public**. Lúc đó ai có link cũng đăng ký được và
dùng chung hạn ngạch Gemini của bạn, nên demo xong thì chuyển lại **Private**.

## Những lần sau

Mở lại Codespace, dự án tự chạy, link giữ nguyên. Nếu chưa chạy:

```bash
sh .devcontainer/setup.sh && docker compose up -d --wait --build
docker compose logs -f --tail 50
```

## Lưu ý

- Link chỉ chạy khi Codespace đang bật. Máy tự tắt sau 30 phút không thao tác; chỉnh trong Settings → Codespaces →
  **Default idle timeout** (tối đa 4 giờ).
- Miễn phí khoảng 30 giờ máy 4 nhân mỗi tháng và 15 GB lưu trữ, tính cả khi máy đang tắt.
- Muốn đổi khoá hay cấu hình: sửa `.env` hoặc secret, rồi chạy lại lệnh ở mục trên.
- Lỡ tạo Codespace trước khi thêm khoá Gemini: thêm vào `.env` ba dòng `LLM_PROVIDER=gemini`,
  `LLM_MODEL_CHAT=gemini-3.5-flash-lite`, `LLM_MODEL_ANALYSIS=gemini-3.1-flash-lite`.
- Đăng nhập Google (tuỳ chọn): thêm secret `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, và thêm
  `https://<tên-codespace>-8080.app.github.dev/api/auth/google/callback` vào **Authorized redirect URIs** trên
  Google Cloud Console.

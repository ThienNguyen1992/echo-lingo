# 002 · auth-user

> Spec: `specs/002-auth-user/` · Backlog: `tasks/03-auth-user.md`
> Mục tiêu: đăng ký, đăng nhập (email + mật khẩu và Google), giữ phiên đăng nhập an toàn, hồ sơ
> học viên (trình độ CEFR, mục tiêu), gateway bảo vệ mọi API.
> Phụ thuộc: feature 001.
> Xong khi: đăng ký → onboarding → vào dashboard; đăng nhập Google vào đúng tài khoản cùng email;
> gọi API khi chưa đăng nhập bị chặn; token hết hạn tự làm mới.
> Trạng thái: 🟡 1/9 phase, 4/71 task. Phase tiếp theo: **2 (Foundational)**. Cập nhật 2026-12-04.

## Các phase

| Phase | Nội dung | Task | Branch | Commit | Trạng thái |
|---|---|---:|---|---|---|
| 1 | Setup | 4 | `feature-02-auth-user-phase-01-setup` | `583da57` | ✅ pushed, CI xanh |
| 2 | Foundational: schema, contracts, ký token | 11 | — | — | ⚪ tiếp theo |
| 3 | US1: đăng ký + đăng nhập email/mật khẩu (MVP) | 8 | — | — | ⚪ |
| 4 | US2: giữ phiên 7 ngày, xoay token, đăng xuất | 9 | — | — | ⚪ |
| 5 | US5: chỉ thấy dữ liệu của mình | 8 | — | — | ⚪ |
| 6 | US3: chọn trình độ + mục tiêu lần đầu | 6 | — | — | ⚪ |
| 7 | US4: sửa hồ sơ, tuỳ chọn | 7 | — | — | ⚪ |
| 8 | US6: đăng nhập Google | 11 | — | — | ⚪ |
| 9 | Polish | 7 | — | — | ⚪ |

## Phase 1 — Setup ✅

**Đã làm:**
- Thêm thư viện cho tài khoản: `argon2` (băm mật khẩu), `jose` 5 (JWT EdDSA, có bản CommonJS cho
  Jest), `openid-client` 6 (Google), Prisma 7.10.1, `cookie-parser`; `oauth2-mock-server` để test.
- `npm run keys:jwt --workspace=user-svc` in một cặp khoá Ed25519 (2 dòng dán vào `.env`).
- `.env.example` có thêm `JWT_PRIVATE_KEY`, `JWT_PUBLIC_KEY`, `OIDC_COOKIE_SECRET`, `GOOGLE_*`,
  `DEMO_EMAIL`, `DEMO_PASSWORD`; `compose.yml` truyền chúng cho user-svc (và `JWT_PUBLIC_KEY` cho gateway).

**Chuẩn bị:** chạy `npm.cmd install`, rồi `npm.cmd run keys:jwt --workspace=user-svc` và dán 2 dòng
vào `.env` (thay `change-me-run-npm-run-keys-jwt`). Chưa bắt buộc ở phase này — từ phase 2 user-svc
sẽ không khởi động nếu thiếu.

**Test những gì → cách test → kết quả mong đợi**

| # | Kiểm tra gì (yêu cầu) | Lệnh | Mong đợi |
|---|---|---|---|
| 1.1 | Sinh khoá ký/xác minh được JWT EdDSA (T002) | `npm.cmd test --workspace=user-svc` | 5 passed (3 test khoá + 2 test health) |
| 1.2 | Khoá in ra đúng dạng `.env` | `npm.cmd run keys:jwt --workspace=user-svc` | 2 dòng `JWT_PRIVATE_KEY="-----BEGIN PRIVATE KEY-----\n…"` và `JWT_PUBLIC_KEY="…"` |
| 1.3 | `.env.example` khớp compose + schema (T003) | `npm.cmd run test:scripts` | 18 pass |
| 1.4 | Compose nhận đủ biến, PEM thành nhiều dòng (T004) | `docker compose -f compose.yml --env-file .env.example config --quiet` (không cần Docker chạy) | không lỗi |
| 1.5 | Không phá gì của feature 001 | CI https://github.com/ThienNguyen1992/echo-lingo/actions/runs/47342170595 | 5 job xanh |

**Checkpoint:** (phase Setup không có checkpoint riêng). Đã chạy ngày 2026-12-04: 1.1–1.5 pass.

---

## Sẽ test gì

| Phase | Test độc lập (quickstart) | Checkpoint |
|---|---|---|
| 2 | — | Đã migrate schema; contract và ký token sẵn sàng |
| 3 · US1 | bước 1–2 (chưa có onboarding) | Người học đăng ký và đăng nhập được |
| 4 · US2 | bước 3 | Tải lại trang vẫn còn phiên; đăng xuất thì phiên chết |
| 5 · US5 | bước 4 | Route không công khai đều bắt đăng nhập; danh tính chỉ lấy từ token |
| 6 · US3 | bước 1 (phần onboarding) | Người học mới luôn phải chọn level + mục tiêu trước |
| 7 · US4 | bước 5 | Mọi tuỳ chọn hồ sơ sửa được và được lưu |
| 8 · US6 | bước 6 (+ e2e với provider giả trong CI) | Google sign-in chạy; gộp tài khoản an toàn có test |

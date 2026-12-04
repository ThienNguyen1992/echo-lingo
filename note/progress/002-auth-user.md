# 002 · auth-user

> Spec: `specs/002-auth-user/` · Backlog: `tasks/03-auth-user.md`
> Mục tiêu: đăng ký, đăng nhập (email + mật khẩu và Google), giữ phiên đăng nhập an toàn, hồ sơ
> học viên (trình độ CEFR, mục tiêu), gateway bảo vệ mọi API.
> Phụ thuộc: feature 001.
> Xong khi: đăng ký → onboarding → vào dashboard; đăng nhập Google vào đúng tài khoản cùng email;
> gọi API khi chưa đăng nhập bị chặn; token hết hạn tự làm mới.
> Trạng thái: ⚪ đã có spec, plan, tasks; chưa code (0/71 task).

## Các phase

| Phase | Nội dung | Task | Branch | Commit | Trạng thái |
|---|---|---:|---|---|---|
| 1 | Setup | 4 | — | — | ⚪ |
| 2 | Foundational: schema, contracts, ký token | 11 | — | — | ⚪ |
| 3 | US1: đăng ký + đăng nhập email/mật khẩu (MVP) | 8 | — | — | ⚪ |
| 4 | US2: giữ phiên 7 ngày, xoay token, đăng xuất | 9 | — | — | ⚪ |
| 5 | US5: chỉ thấy dữ liệu của mình | 8 | — | — | ⚪ |
| 6 | US3: chọn trình độ + mục tiêu lần đầu | 6 | — | — | ⚪ |
| 7 | US4: sửa hồ sơ, tuỳ chọn | 7 | — | — | ⚪ |
| 8 | US6: đăng nhập Google | 11 | — | — | ⚪ |
| 9 | Polish | 7 | — | — | ⚪ |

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

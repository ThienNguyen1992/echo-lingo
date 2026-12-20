# 015 · account-deletion

> Spec: `specs/015-account-deletion/` (spec, plan, research, data-model, contracts, quickstart, tasks; thư mục `specs/` không nằm trong git) · Nguồn: `note/FEATURES.md` mục 20, `note/PLAN.md` dòng "Xoá dữ liệu người học" và 015.
> Mục tiêu: người học xoá tài khoản trong Cài đặt (gõ lại mật khẩu, hoặc gõ lại e-mail nếu chỉ đăng nhập Google); mọi dữ liệu bị xoá ở từng service qua sự kiện `user.deleted`, token cũ bị chặn ngay.
> Trạng thái: 🟡 specify ✅ clarify ✅ plan ✅ tasks ✅ (19 task, 3 phase) · implement: phase 1 đã commit, chưa push; còn phase 2–3 và T018–T019 của owner.

## Các phase

| Phase | Nội dung | Task | Branch | Commit | Trạng thái |
|---|---|---:|---|---|---|
| 01 | Hợp đồng và user-svc: xoá tài khoản, outbox | T001–T006 | `feature-15-account-deletion-phase-01-user-svc-delete` | `PHASE1HASH` | 🟡 đã commit, chưa push |
| 02 | conversation-svc xoá dữ liệu, gateway chặn token cũ | T007–T010 | — | — | ⚪ chưa làm |
| 03 | Web, smoke, ADR, ảnh, cổng chất lượng, việc của owner | T011–T019 | — | — | ⚪ chưa làm |

## Hướng dẫn test phase 1

1. **Hợp đồng (T001)**: `packages/contracts/src/account.ts` có `DeleteAccountRequest` (đúng một trong `password` hoặc `confirmEmail`), `ACCOUNT_ERROR_CODES.ACCOUNT_CONFIRMATION_INVALID`; `user.deleted` (payload chỉ có `userId`) đã vào `ROUTING_KEYS`, `EVENT_PAYLOADS`, bản sao Python trong `py-common`, fixture hợp lệ và không hợp lệ. Chạy `npx vitest run` trong `packages/contracts` (243 đạt) và `uv run pytest -q` trong `packages/py-common`.
2. **Outbox (T002–T003)**: migration `0007_outbox_events` thêm bảng `outbox_events` (không có khoá ngoại tới `users`, để sự kiện còn lại sau khi người dùng bị xoá). Relay trong `apps/user-svc/src/events/` phát theo thứ tự cũ nhất trước, dừng vòng khi broker lỗi, không phát lại sau khi thành công. Chạy `npm test --workspace=user-svc -- outbox-relay migration`.
3. **Xoá tài khoản (T004–T005)**: `DELETE /users/me` (gateway: `DELETE /api/users/me`) nhận `{ "password": "…" }` hoặc `{ "confirmEmail": "…" }`.
   - Đúng: 204, xoá cookie `el_rt`, một dòng `user.deleted` nằm trong outbox cùng giao dịch.
   - Sai xác nhận (kể cả gửi nhầm trường so với loại tài khoản): 403 `ACCOUNT_CONFIRMATION_INVALID`, cùng một thông điệp, không xoá gì.
   - Thiếu trường, đủ cả hai, trường lạ: 400 `VALIDATION_FAILED`. Không có tài khoản (gọi lần hai): 401. Cookie refresh cũ không dùng được; e-mail đăng ký lại được với hồ sơ trống.
   - Mật khẩu và e-mail không xuất hiện ở log nào (có test). Chạy `npm test --workspace=user-svc -- account-deletion`.
4. **Cascade trên PostgreSQL thật (T006)**: đặt `USER_DB_TEST_URL` từ `.env`, chạy `npm run db:migrate:local` rồi `npm run test:int` trong `apps/user-svc`: xoá một người học làm sạch cả 9 bảng của họ, giữ nguyên người khác, ghi sự kiện đúng payload, và lỗi ghi outbox làm giao dịch xoá bị huỷ.
5. **Kết quả các cổng đã chạy**: typecheck 0 lỗi; eslint 0 lỗi / 31 cảnh báo; prettier và secretlint sạch; contracts 243; conversation-svc 111 suite / 1087; api-gateway 132; user-svc 31 suite / 209 (+ 5 suite / 25 test tích hợp); web 282; py-common 72 đạt, 1 bỏ qua (thiếu ffmpeg).
6. **Chưa chạy / lệch so với tasks.md**:
   - Chưa chạy relay với RabbitMQ thật (chỉ publisher giả); chưa có service nào nghe `user.deleted` (phase 2).
   - `OutboxRepository` đặt ở `apps/user-svc/src/persistence/` (như conversation-svc) thay vì `src/events/`, vì `PrismaService` chỉ dùng chung được trong `PersistenceModule`.
   - Hạn chế đã biết: bản sao relay giữa hai service, chưa tách thư viện dùng chung (sẽ ghi trong ADR 0020).

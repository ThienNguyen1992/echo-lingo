# 015 · account-deletion

> Spec: `specs/015-account-deletion/` (spec, plan, research, data-model, contracts, quickstart, tasks; thư mục `specs/` không nằm trong git) · Nguồn: `note/FEATURES.md` mục 20, `note/PLAN.md` dòng "Xoá dữ liệu người học" và 015.
> Mục tiêu: người học xoá tài khoản trong Cài đặt (gõ lại mật khẩu, hoặc gõ lại e-mail nếu chỉ đăng nhập Google); mọi dữ liệu bị xoá ở từng service qua sự kiện `user.deleted`, token cũ bị chặn ngay.
> Trạng thái: 🟡 specify ✅ clarify ✅ plan ✅ tasks ✅ (19 task, 3 phase) · implement: 3 phase đã push 2026-12-20; T018 (test tay) xong 2026-12-22; còn T019 của owner (review và merge).

## Các phase

| Phase | Nội dung | Task | Branch | Commit | Trạng thái |
|---|---|---:|---|---|---|
| 01 | Hợp đồng và user-svc: xoá tài khoản, outbox | T001–T006 | `feature-15-account-deletion-phase-01-user-svc-delete` | `ea2b14d` | 🟢 đã push 2026-12-20 |
| 02 | conversation-svc xoá dữ liệu, gateway chặn token cũ | T007–T010 | `feature-15-account-deletion-phase-02-consumers-gateway` | `04aed09` | 🟢 đã push 2026-12-20 |
| 03 | Web, smoke, ADR, ảnh, cổng chất lượng | T011–T017 | `feature-15-account-deletion-phase-03-web-verification` | `7bed43f` | 🟢 đã push 2026-12-20 |
| — | Việc của owner: review và merge (test tay T018 đã xong 2026-12-22) | T019 | — | — | ⚪ chờ owner |

## Hướng dẫn test phase 3

1. **Giao diện (T011–T012)**: vào `/settings`, kéo xuống mục đỏ "Xoá tài khoản". Bấm "Xoá tài khoản của tôi" thì mới hiện ô xác nhận (tài khoản có mật khẩu: nhập mật khẩu; tài khoản chỉ Google: nhập đúng e-mail của mình). Nút "Xoá vĩnh viễn" tắt khi ô trống; "Huỷ" đóng ô và không gửi gì. Sai xác nhận: báo "Mật khẩu chưa đúng." hoặc "Email chưa khớp với tài khoản." và vẫn đăng nhập; đúng: về `/login?deleted=1` với dòng "Tài khoản của bạn đã được xoá." và đã đăng xuất.
2. **Chạy tự động**: `npm test --workspace=web` (luật thuần trong `src/lib/account/deletion.ts`) và, từ `apps/web`, `npx playwright test e2e/account-deletion.spec.ts` (gateway giả: sai mật khẩu, đúng mật khẩu, huỷ, tài khoản Google, quá nhiều lần, lỗi máy chủ).
3. **Smoke trên stack thật (T014)**: `node scripts/smoke-account-deletion.mjs` khi `docker compose up -d --wait` (có bước trong CI): đăng ký hai người, xoá một người (sai mật khẩu 403, hai trường 400, không token 401, đúng 204 và cookie `el_rt` bị xoá), token cũ bị từ chối 401, đăng nhập lại 401, đăng ký lại cùng e-mail 201, người kia không bị ảnh hưởng, lần xoá thứ 6 trong một phút 429. **Chưa chạy trên stack thật ở máy này** (cần Docker đầy đủ); CI sẽ chạy.
4. **Tài liệu và ảnh (T015–T016)**: `docs/adr/0020-account-deletion.md` (quyết định, phương án loại, hạn chế đã biết), ba dòng mới trong `docs/patterns.md` (Observer, Transactional Outbox, Adapter), ảnh `docs/report/figures/015-delete-account-confirm.png` và `015-login-after-delete.png` (chụp lại bằng `CAPTURE_FIGURES=1 npx playwright test e2e/account-deletion.spec.ts -g figures` từ `apps/web`).
5. **Cổng chất lượng của cả feature** (chạy sau phase 3): eslint 0 lỗi, typecheck 0 lỗi, prettier và secretlint sạch, contracts 243, conversation-svc 1093, api-gateway 144, user-svc 209 và int 25, web 289 + Playwright, py-common 72.
6. **Việc của owner (T019)**: review và merge. T018 đã chạy, xem nhật ký ở cuối file.

## Hướng dẫn test phase 2

1. **conversation-svc xoá dữ liệu (T007–T008)**: khi nhận `user.deleted`, `UserDeletedConsumer` (hàng đợi `conversation-svc.user.deleted`) gọi `UserDataEraser`: xoá trong một giao dịch `sessions` (kéo theo tin nhắn, báo cáo, lỗi, từ vựng, video, ảnh), chủ đề có `owner_id` của người đó và bộ đếm sinh chủ đề, rồi xoá bản ghi giọng theo tiền tố `<userId>/`.
   - Giữ nguyên chủ đề thư viện và dữ liệu của người khác; chạy hai lần không lỗi; lỗi kho ghi âm hoặc database làm consumer ném lỗi để RabbitMQ chuyển sang hàng đợi chết, thử lại thì thành công.
   - Log chỉ có số lượng, không có id người học hay nội dung. Worker báo cáo gặp phiên đã bị xoá thì dừng êm, không tạo báo cáo.
   - Chạy `npm test --workspace=conversation-svc -- user-deleted`.
2. **Gateway chặn token cũ (T009)**: `DeletedUserConsumer` (hàng đợi `api-gateway.user.deleted`) ghi khoá Redis `deleted-user:<id>` sống 15 phút + 5 phút; `JwtAuthGuard.verify` (dùng cho cả HTTP và WebSocket) từ chối token của người đã xoá bằng 401 `UNAUTHENTICATED`, không chạm service nào. Redis lỗi thì cho qua (cảnh báo trong log): hạn chế đã biết, token hết hạn trong tối đa 15 phút. Chạy `npm test --workspace=api-gateway -- deleted-user`.
3. **Giới hạn và định tuyến (T010)**: `DELETE /api/users/me` bị giới hạn 5 lần mỗi phút mỗi địa chỉ (đếm riêng), thân JSON và id người học đi tới user-svc nguyên vẹn, 204 và cookie xoá `el_rt` trả về nguyên. Chạy `npm test --workspace=api-gateway -- account-route`.
4. **Kết quả các cổng đã chạy**: xem mục cuối của phase 3 (chạy lại toàn bộ khi xong).
5. **Chưa chạy**: chưa chạy với RabbitMQ, Redis, MinIO thật (chỉ bản giả trong bộ nhớ); media-svc không đổi (bộ đếm ngân sách theo giờ tự hết hạn).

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

## Nhật ký chạy quickstart (2026-12-22)

Trình duyệt Chromium trên trang thật (`next dev`), gateway và các service bản build, PostgreSQL, Redis, RabbitMQ và MinIO tạm trống, `LLM_PROVIDER=fake`. **Cả 8 bước của mục 2 đạt** (T018) sau khi sửa, và `smoke-account-deletion.mjs` đạt.

| Bước | Kiểm tra | Kết quả |
|---|---|---|
| 1–3 | Tài khoản có buổi nói, chủ đề riêng, thẻ ôn đã chấm, bản ghi; xoá trong Cài đặt → trang đăng nhập có thông báo | Đạt |
| 4–5 | Đăng nhập lại bị từ chối; tab khác quay về đăng nhập | Đạt |
| 6 | Tìm theo id trong hai database và MinIO: hết sau 0,5 giây, chỉ còn dòng `user.deleted` trong outbox của user-svc (chỉ có id ngẫu nhiên, đã ghi ở ADR 0020) | Đạt sau khi sửa |
| 7 | Đăng ký lại cùng e-mail: tài khoản trống | Đạt |
| 8 | Tắt RabbitMQ, xoá tài khoản, bật lại sau 1 phút: dữ liệu mất 5 giây sau khi bật | Đạt |

**Lỗi riêng tư đã sửa (bước 6):** sau khi xoá tài khoản, bảng `outbox_events` của conversation-svc vẫn giữ các câu người học đã nói (sự kiện `session.review_items_ready`). Giờ `deleteAllOf` xoá cả các dòng này; có test tích hợp trên PostgreSQL thật. Bản sửa chỉ áp dụng cho lần xoá từ nay về sau: database nào đã có tài khoản bị xoá trước đó thì các dòng cũ vẫn còn.

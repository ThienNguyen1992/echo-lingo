# 002 · auth-user

> Spec: `specs/002-auth-user/` · Backlog: `tasks/03-auth-user.md`
> Mục tiêu: đăng ký, đăng nhập (email + mật khẩu và Google), giữ phiên đăng nhập an toàn, hồ sơ
> học viên (trình độ CEFR, mục tiêu), gateway bảo vệ mọi API.
> Phụ thuộc: feature 001.
> Xong khi: đăng ký → onboarding → vào dashboard; đăng nhập Google vào đúng tài khoản cùng email;
> gọi API khi chưa đăng nhập bị chặn; token hết hạn tự làm mới.
> Trạng thái: 🟡 10/10 phase đã push, 73/76 task. Còn lại: T052 (chờ spike Kokoro), T069 (Google thật), T070 (quickstart bước 2, 6). Cập nhật 2026-12-05.

## Các phase

| Phase | Nội dung | Task | Branch | Commit | Trạng thái |
|---|---|---:|---|---|---|
| 1 | Setup | 4 | `feature-02-auth-user-phase-01-setup` | `583da57` | ✅ pushed, CI xanh |
| 2 | Foundational: schema, contracts, ký token | 11 | `feature-02-auth-user-phase-02-foundational` | `4c1bf6e` | ✅ pushed, CI xanh |
| 3 | US1: đăng ký + đăng nhập email/mật khẩu (MVP) | 8 | `feature-02-auth-user-phase-03-us1-register-login` | `dcb4460` | ✅ pushed, CI xanh |
| 4 | US2: giữ phiên 7 ngày, xoay token, đăng xuất | 9 | `feature-02-auth-user-phase-04-us2-sessions` | `def3015` | ✅ pushed, CI xanh |
| 5 | US5: chỉ thấy dữ liệu của mình | 8 | `feature-02-auth-user-phase-05-us5-privacy` | `e408e2c` | ✅ pushed, CI xanh |
| 6 | US3: chọn trình độ + mục tiêu lần đầu | 6 | `feature-02-auth-user-phase-06-us3-onboarding` | `490013b` | ✅ pushed, CI xanh |
| 7 | US4: sửa hồ sơ, tuỳ chọn | 7 (6 xong, T052 chờ) | `feature-02-auth-user-phase-07-us4-settings` | `7a7e4c9` | ✅ pushed, CI xanh (T052 chờ) |
| 8 | US6: đăng nhập Google | 11 | `feature-02-auth-user-phase-08-us6-google` | `b5ad53c` | ✅ pushed, CI xanh |
| 9 | Polish | 7 (5 xong; T069, T070 chờ) | `feature-02-auth-user-phase-09-polish` | `5d7b583` | ✅ pushed, CI xanh |
| 10 | Convergence (do `/speckit-converge` thêm) | 5 | `feature-02-auth-user-phase-10-convergence` | `0762fc9` | ✅ pushed, CI xanh |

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

## Phase 2 — Foundational ✅

**Đã làm:**
- `@echo-lingo/contracts` có thêm `auth.ts`: luật email, mật khẩu (≥ 8), tên hiển thị (1–50),
  mục tiêu (1–6, không trùng), các request (đăng ký, đăng nhập, sửa hồ sơ, đặt mật khẩu), shape `Me`,
  mã lỗi auth và hằng số token (15 phút, 7 ngày, cookie `el_rt`/`el_oidc`). Web và user-svc dùng chung.
- Prisma 7: `apps/user-svc/prisma/schema.prisma` với 4 bảng `users`, `profiles`, `refresh_tokens`,
  `auth_identities` và các unique index; migration `prisma/migrations/0001_init/migration.sql`.
  Client Prisma được sinh tự động trước `build`/`test`/`typecheck` (không commit).
- Value object `Email` (chuẩn hoá chữ thường, bỏ khoảng trắng) và `CefrLevel` (có thứ tự A1 < … < C2);
  4 repository (interface + bản Prisma) gắn qua `PersistenceModule`.
- `TokenService` ký access token EdDSA 15 phút với claim `sub/iss/aud/iat/exp/onb`.
- user-svc giờ **bắt buộc** `JWT_PRIVATE_KEY`, `JWT_PUBLIC_KEY` (phải là khoá Ed25519),
  `OIDC_COOKIE_SECRET` (≥ 32 ký tự), `GOOGLE_*`, `WEB_ORIGIN`; thiếu/sai thì không khởi động và
  báo đúng tên biến, không in giá trị khoá.

**Chuẩn bị:** `.env` của bạn phải có khoá thật — chạy `npm.cmd run keys:jwt --workspace=user-svc`
và thay 2 dòng `JWT_PRIVATE_KEY=change-me…`/`JWT_PUBLIC_KEY=change-me…` bằng 2 dòng in ra.

**Test những gì → cách test → kết quả mong đợi**

| # | Kiểm tra gì (yêu cầu) | Lệnh | Mong đợi |
|---|---|---|---|
| 2.1 | Luật request dùng chung: email, mật khẩu < 8, goals 0/1/7, tên 0/1/51 ký tự (T005–T006) | `npm.cmd test --workspace=@echo-lingo/contracts` | `Tests 49 passed` |
| 2.2 | Value object `Email`, `CefrLevel` (T009–T011) | `npm.cmd test --workspace=user-svc -- domain` | 16 passed |
| 2.3 | Token: đủ claim, hết hạn đúng 15 phút, sai khoá/sửa payload/sai `aud`/`iss` bị từ chối (T014–T015) | `npm.cmd test --workspace=user-svc -- token` | 6 passed |
| 2.4 | Khoá JWT không phải Ed25519, secret ngắn → user-svc không chạy, không lộ khoá (T013) | `npm.cmd test --workspace=user-svc -- health` | 3 passed |
| 2.5 | Schema Prisma hợp lệ, client sinh được (T007) | `cd apps/user-svc; npx prisma validate; npx prisma generate` | `The schema … is valid`, `Generated Prisma Client (7.10.1)` |
| 2.6 | Migration `0001_init` đúng bằng SQL sinh từ schema, đủ 4 bảng + unique index (T008) | `npm.cmd test --workspace=user-svc -- migration` | 2 passed (không cần DB) |
| 2.7 | Migration chạy thật trên Postgres bằng role `user_svc`, chạy lần 2 không đổi gì (checkpoint) | CI job `docker`, bước "user_db migrates as role user_svc" | đủ 5 bảng `_prisma_migrations`, `auth_identities`, `profiles`, `refresh_tokens`, `users`; lần 2 "No pending migrations" |
| 2.8 | Toàn repo vẫn xanh | `npm.cmd run lint; npm.cmd run typecheck; npm.cmd test` | không lỗi; user-svc 30 passed |

Khi có Docker (WSL), test 2.7 tại máy: `docker compose up -d postgres`, rồi
`npm.cmd run db:migrate --workspace=user-svc` (dùng `USER_DB_URL` trong `.env`).

**Checkpoint:** "Đã migrate schema; contract và ký token sẵn sàng". Đã chạy ngày 2026-12-04:
2.1–2.6 và 2.8 pass tại máy; 2.7 chạy trong CI — pass, https://github.com/ThienNguyen1992/echo-lingo/actions/runs/47373119197 (5 job xanh).

**Chưa làm / chưa kiểm tra:** user-svc chưa tự chạy migration khi stack khởi động (làm ở phase 3,
khi có API đăng ký đầu tiên); repository chưa có test với DB thật (phase 3 có test tích hợp).
→ Cả hai đã làm ở phase 3.

## Phase 3 — US1: đăng ký + đăng nhập email/mật khẩu ✅

**Đã làm:**
- API `POST /api/auth/register` (201) và `POST /api/auth/login` (200) trả `{ accessToken, user }`
  và đặt cookie `el_rt` (HttpOnly, SameSite=Lax, Path=/api/auth, 7 ngày; DB chỉ lưu SHA-256).
- Mật khẩu băm Argon2id (19 MiB, t=2, p=1). Email trùng (kể cả khác hoa/thường, có khoảng trắng)
  → 409 `EMAIL_TAKEN`. Sai mật khẩu, email không tồn tại, tài khoản chỉ có Google → **cùng một**
  401 `INVALID_CREDENTIALS` (email lạ vẫn chạy Argon2 với hash giả để thời gian như nhau).
- Trang web `/register` và `/login` (react-hook-form + schema trong contracts, thông báo tiếng
  Việt); đăng nhập xong vào `/dashboard`, tên hiện ở góc phải. Gateway cho phép CORS kèm cookie.
- Stack tự chạy migration: service một lần `user-db-migrate` chạy `prisma migrate deploy`, user-svc
  chỉ khởi động sau khi nó xong.
- Học viên demo (`DEMO_EMAIL`/`DEMO_PASSWORD`) được tạo khi user-svc khởi động, đã onboarding (B1).
  Khác task: không dùng `prisma/seed.ts` vì image chạy không có Prisma CLI.
- Hook pre-commit chia nhỏ danh sách file (`--max-arg-length 4000`): commit squash cả repo trên
  Windows trước đó lỗi "The command line is too long".

**Test những gì → cách test → kết quả mong đợi**

| # | Kiểm tra gì (yêu cầu) | Lệnh | Mong đợi |
|---|---|---|---|
| 3.1 | Argon2id: hash ≠ mật khẩu, có salt, verify đúng/sai (T016, T018) | `npm.cmd test --workspace=user-svc -- password-hasher` | 4 passed |
| 3.2 | Đăng ký 201 + cookie, trùng email 409 (3 kiểu viết), mật khẩu ngắn 400, đăng nhập 200, 3 kiểu lỗi đăng nhập giống hệt nhau, mật khẩu không có trong response/log (T017, T019, T020) | `npm.cmd test --workspace=user-svc -- auth-password` | 9 passed |
| 3.3 | Học viên demo tạo 1 lần, đã onboarding, DB tắt không làm sập service (T023) | `npm.cmd test --workspace=user-svc -- demo-learner` | 4 passed |
| 3.4 | Repository Prisma trên Postgres thật: tạo user + profile, 2 người đăng ký cùng email cùng lúc chỉ 1 thành công, xoay token 1 lần, 1 Google/1 tài khoản | CI job `docker`, bước "user-svc repositories on PostgreSQL" | 5 passed |
| 3.5 | Checkpoint qua gateway trên stack thật: đăng ký → trùng 409 → đăng nhập → 401 giống nhau → demo đăng nhập | CI job `docker`, bước "Register and sign in through the gateway" (`npm run smoke:auth`) | mọi dòng `ok`, "auth smoke test passed" |
| 3.6 | Trang đăng ký báo lỗi tiếng Việt | `npm.cmd run dev --workspace=web`, mở http://localhost:3000/register, gõ email sai + mật khẩu `123` rồi Tab | "Email không hợp lệ.", "Mật khẩu cần ít nhất 8 ký tự." |
| 3.7 | Gateway không chạy → trang báo lỗi kết nối | như 3.6, nhập hợp lệ rồi bấm "Tạo tài khoản" | "Không kết nối được tới máy chủ. Vui lòng thử lại." |
| 3.8 | Toàn repo xanh | `npm.cmd run build; npm.cmd run lint; npm.cmd run typecheck; npm.cmd test` | không lỗi; user-svc 47 passed, gateway 18 passed |

Khi có Docker (WSL), test tay toàn bộ luồng: `docker compose up -d --wait`, mở
http://localhost:3000/register, tạo tài khoản → vào `/dashboard`, tên hiện ở góc phải; đăng nhập
`demo@echolingo.test` với `DEMO_PASSWORD` trong `.env`. Hoặc `npm.cmd run smoke:auth`.

**Checkpoint:** "Người học đăng ký và đăng nhập được". Đã chạy ngày 2026-12-04: 3.1–3.3 và
3.6–3.8 pass tại máy (3.6–3.7 xem bằng trình duyệt); 3.4–3.5 chạy trong CI — pass, https://github.com/ThienNguyen1992/echo-lingo/actions/runs/47376959328 (5 job xanh).
Lần push đầu CI đỏ: test tích hợp Prisma 7 cần Jest chạy với `--experimental-vm-modules` (đã sửa trong `test:int`).

**Chưa làm / chưa kiểm tra:** tải lại trang thì mất đăng nhập (token chỉ nằm trong bộ nhớ; phase 4
làm refresh/logout); người mới chưa bị chuyển sang onboarding (phase 6); giới hạn 5 lần/phút cho
login chưa làm; luồng web → gateway → user-svc chưa thử bằng trình duyệt vì máy không có Docker.

## Phase 4 — US2: giữ phiên, xoay token, đăng xuất ✅

**Đã làm:**
- `POST /api/auth/refresh`: dùng cookie `el_rt` lấy access token mới và **xoay** cookie (token cũ bị
  đánh dấu đã thay, hạn mới = lúc refresh + 7 ngày → dùng thường xuyên thì không bao giờ hết phiên).
- `POST /api/auth/logout`: 204 và xoá cookie, kể cả khi cookie đã hết hạn hoặc không có.
- Dùng lại một token đã xoay hoặc đã đăng xuất → coi là bị đánh cắp: **mọi** phiên của người học
  bị thu hồi, trả 401 `SESSION_REUSED`. Hết hạn/không có cookie → 401 `SESSION_EXPIRED`.
- Refresh/logout chỉ nhận request có `Origin` đúng `WEB_ORIGIN` (chống CSRF), sai → 403
  `ORIGIN_NOT_ALLOWED`.
- Web: khi mở/tải lại trang tự refresh một lần (chỉ 1 request cùng lúc); API client gắn
  `Authorization: Bearer`, gặp 401 thì refresh rồi thử lại 1 lần; góc phải có tên + nút "Đăng xuất".

**Test những gì → cách test → kết quả mong đợi**

| # | Kiểm tra gì (yêu cầu) | Lệnh | Mong đợi |
|---|---|---|---|
| 4.1 | Phát token, xoay (hạn +7 ngày từ lúc refresh), hết hạn → `SESSION_EXPIRED`, dùng lại/đã thu hồi → thu hồi tất cả + `SESSION_REUSED`, 2 refresh cùng lúc chỉ 1 thắng (T024, T026) | `npm.cmd test --workspace=user-svc -- session.service` | 8 passed |
| 4.2 | Refresh xoay cookie; logout 204 rồi cookie cũ 401; Origin lạ/không có → 403; logout với cookie hết hạn vẫn 204; token không vào log (T025, T027) | `npm.cmd test --workspace=user-svc -- session.e2e` | 8 passed |
| 4.3 | Gateway chuyển nguyên `Cookie`, `Origin`, `Set-Cookie` (Path vẫn `/api/auth`) (T029) | `npm.cmd test --workspace=api-gateway -- proxy` | pass (gateway 19 passed) |
| 4.4 | Checkpoint trên stack thật qua gateway: refresh → 200 + cookie mới, logout → 204, refresh lại → 401 | CI job `docker`, bước "Register, sign in, refresh and sign out through the gateway" | mọi dòng `ok` |
| 4.5 | Web tự khôi phục phiên khi mở trang, không lặp request | `npm.cmd run dev --workspace=web`, mở http://localhost:3000, tab Network của DevTools | đúng 1 `POST /api/auth/refresh`; không có gateway thì header hiện "Đăng nhập / Đăng ký" |
| 4.6 | Toàn repo xanh | `npm.cmd run build; npm.cmd run lint; npm.cmd run typecheck; npm.cmd test` | không lỗi; user-svc 63 passed |

Khi có Docker (WSL), test tay theo quickstart bước 3: `docker compose up -d --wait`, đăng nhập ở
http://localhost:3000/login, bấm F5 → vẫn thấy tên ở góc phải; bấm "Đăng xuất" → về trang đăng
nhập, F5 → vẫn là khách.

**Checkpoint:** "Tải lại trang vẫn còn phiên; đăng xuất thì phiên chết". Đã chạy ngày 2026-12-04:
4.1–4.3, 4.5–4.6 pass tại máy (4.5 xem bằng trình duyệt, không có gateway); 4.4 chạy trong CI — pass, https://github.com/ThienNguyen1992/echo-lingo/actions/runs/47378943561 (5 job xanh).

**Chưa làm / chưa kiểm tra:** hai tab refresh đúng cùng một lúc có thể làm người học bị đăng xuất
mọi nơi (coi là dùng lại token); trang chưa chặn khách vào `/dashboard` (đã làm ở phase 5); luồng
F5/đăng xuất trên trình duyệt với stack thật chưa thử vì máy không có Docker.

---

## Phase 5 — US5: chỉ thấy dữ liệu của mình ✅

**Đã làm:**
- Gateway kiểm tra access token (EdDSA, `iss`, `aud`, hạn) bằng `JWT_PUBLIC_KEY` cho **mọi** route
  `/api/*` trừ `/api/health`, `/api/auth/*` và preflight CORS; thiếu/sai/hết hạn → 401
  `UNAUTHENTICATED` (+ `www-authenticate: Bearer`), không gọi tới service.
- `x-user-id` client gửi luôn bị bỏ; gateway tự gắn `x-user-id` = `sub` của token đã xác minh.
- Giới hạn riêng 5 lần/phút/IP cho `POST /api/auth/login` và `GET /api/auth/google/callback` → 429
  `RATE_LIMITED` + `retry-after` (tính riêng với giới hạn chung 100/phút).
- user-svc: `GET /api/users/me` (lấy sớm từ T044) đọc id qua `@CurrentUserId()` (nest-common); không
  route nào nhận user id trong URL/body.
- Web: khách mở `/dashboard`, `/talk`, … → chuyển tới `/login?returnTo=…`, đăng nhập xong quay lại
  đúng trang (`src/proxy.ts` của Next 16 + `RequireSession` phía client, cookie gợi ý `el_session`).

**Chuẩn bị:** `.env` của gateway cần `JWT_PUBLIC_KEY` (cùng khoá công khai với user-svc, đã có từ
phase 1 — compose truyền sẵn). Thiếu/sai khoá → gateway không chạy và báo tên biến.

**Test những gì → cách test → kết quả mong đợi**

| # | Kiểm tra gì (yêu cầu) | Lệnh | Mong đợi |
|---|---|---|---|
| 5.1 | 7 route không công khai → 401 khi không token; token rác/sai khoá/hết hạn/sai `iss`/sai `aud`/`sub` không phải UUID → 401; `x-user-id` giả bị thay bằng `sub`; route công khai không có `x-user-id`; lần login thứ 6 trong 1 phút → 429 (T033, T035–T039) | `npm.cmd test --workspace=api-gateway -- auth` | 11 passed (gateway tổng 30 passed) |
| 5.2 | Học viên A không đọc/sửa được B: `/users/me` chỉ trả của mình, `?userId=B` bị bỏ qua, `/users/<B>` → 404, thiếu/sai id → 401, không lộ hash (T034) | `npm.cmd test --workspace=user-svc -- isolation` | 4 passed (user-svc tổng 67 passed) |
| 5.3 | Khoá Ed25519 dùng chung + `@CurrentUserId()` | `npm.cmd test --workspace=@echo-lingo/nest-common -- auth` | 4 passed (nest-common 72 passed) |
| 5.4 | Trang nào cần đăng nhập, `returnTo` không cho chuyển ra site khác (T040) | `npm.cmd test --workspace=web` | 9 test route-guard pass |
| 5.5 | Khách mở `/talk?topic=1` → `/login?returnTo=…` → đăng nhập → quay lại `/talk?topic=1`; cookie gợi ý cũ nhưng hết phiên → về login và cookie bị xoá; `/`, `/register`, `/status` vẫn mở (T040) | `npm.cmd run test:e2e --workspace=web` (gateway giả lập) | 6 passed |
| 5.6 | Checkpoint trên stack thật qua gateway: `/api/users/me` không token → 401, token giả → 401, token thật + `x-user-id` giả → đúng email của mình, login quá nhiều → 429 | CI job `docker`, bước "Sign-in, sessions, privacy and login limit through the gateway" | mọi dòng `ok` |
| 5.7 | Toàn repo xanh | `npm.cmd run build; npm.cmd run lint; npm.cmd run typecheck; npm.cmd test` | không lỗi |

Khi có Docker (WSL), test tay theo quickstart bước 4: `docker compose up -d --wait`, rồi
`curl.exe -i http://localhost:4000/api/users/me` → 401; mở http://localhost:3000/dashboard khi chưa
đăng nhập → bị chuyển sang trang đăng nhập.

**Checkpoint:** "Route không công khai đều bắt đăng nhập; danh tính chỉ lấy từ token". Đã chạy ngày
2026-12-05: 5.1–5.5, 5.7 pass tại máy; 5.6 chạy trong CI — pass, https://github.com/ThienNguyen1992/echo-lingo/actions/runs/47382115140.

**Chưa làm / chưa kiểm tra:** chưa có `PATCH /users/me` (phase 6) nên test "không sửa được của
người khác" mới kiểm tra route không tồn tại, sẽ kiểm tra lại khi có PATCH; chưa chuyển người học
chưa onboarding sang `/onboarding` (phase 6); chưa thử trên trình duyệt với stack thật (không có Docker).

---

## Phase 6 — US3: chọn trình độ + mục tiêu lần đầu ✅

**Đã làm:**
- `PATCH /api/users/me` (một phần các trường hồ sơ, sai → 400 `VALIDATION_FAILED`); đủ trình độ + ≥ 1
  mục tiêu thì `onboardingCompleted=true` và trả **token mới** (`onb=true`) trong header
  `x-access-token` (gateway cho trình duyệt đọc header này).
- Web: tài khoản mới đăng ký/đăng nhập xong vào thẳng `/onboarding`; 6 thẻ CEFR mô tả tiếng Việt, A2
  có nhãn "Gợi ý" nhưng không chọn sẵn; chọn mục tiêu (≥ 1); nút "Bắt đầu luyện nói" chỉ bật khi đủ.
- Chưa xong onboarding mà mở trang khác/tải lại → quay về `/onboarding`; xong rồi thì `/onboarding`
  chuyển về `/dashboard`.
- Chạy local không cần Docker Desktop: `npm run env:local` (thêm key thiếu vào `.env`, tự sinh khoá
  JWT), `npm run db:migrate:local` (Postgres cài trên máy), `npm run infra:up` (Redis, RabbitMQ, MinIO
  bằng Docker trong WSL), `npm run dev:local`.

**Chuẩn bị (chạy local):** một lần trong Ubuntu (WSL): `sudo usermod -aG docker $USER`, rồi
`wsl --shutdown` trong PowerShell. Sau đó `npm run env:local`, `npm run db:migrate:local`,
`npm run infra:up`.

**Test những gì → cách test → kết quả mong đợi**

| # | Kiểm tra gì (yêu cầu) | Lệnh | Mong đợi |
|---|---|---|---|
| 6.1 | Tài khoản mới `onboardingCompleted=false`; chỉ level → vẫn false, không token mới; level + goals → true + token `onb=true`; goals rỗng/trùng, level lạ, trường chỉ-đọc → 400 (T041, T043, T044) | `npm.cmd test --workspace=user-svc -- onboarding` | 6 passed |
| 6.2 | PATCH chỉ đổi hồ sơ của chính mình, gửi id người khác trong body → 400 (US5 bổ sung) | `npm.cmd test --workspace=user-svc -- isolation` | 5 passed (user-svc tổng 74) |
| 6.3 | Luật chuyển trang onboarding, sau đăng nhập đi đâu (T045) | `npm.cmd test --workspace=web` | 12 test route-guard pass |
| 6.4 | Đăng ký → `/onboarding` → A2 "Gợi ý", nút tắt tới khi chọn level + mục tiêu → B1 + Du lịch → `/dashboard`; bỏ dở rồi mở `/talk` hoặc F5 → quay lại `/onboarding` (T042, T046) | `npm.cmd run test:e2e --workspace=web` (gateway giả lập) | 8 passed |
| 6.5 | Trên stack local thật (Postgres máy + user-svc + gateway): toàn bộ smoke auth, kể cả onboarding | `npm.cmd run build`, chạy user-svc + gateway, `node scripts/smoke-auth.mjs` | mọi dòng `ok`, trừ 429 khi Redis chưa chạy (giới hạn tạm bỏ qua khi Redis tắt) |
| 6.6 | Trên trình duyệt với backend local: đăng ký → onboarding → chọn → dashboard, F5 ở `/onboarding` → về dashboard | `npm.cmd run dev:local`, mở http://localhost:3000/register | như mô tả |
| 6.7 | Checkpoint trên stack Docker trong CI: PATCH level + goals → onboarded, token `onb=true` | CI job `docker`, bước "Sign-in, sessions, privacy, onboarding and login limit…" | mọi dòng `ok` |
| 6.8 | Toàn repo xanh | `npm.cmd run build; npm.cmd run lint; npm.cmd run typecheck; npm.cmd test` | không lỗi |

**Checkpoint:** "Người học mới luôn phải chọn level + mục tiêu trước". Đã chạy ngày 2026-12-05:
6.1–6.4, 6.6, 6.8 pass tại máy; 6.5 pass trừ dòng 429 (Redis chưa chạy vì WSL Docker chưa cấp quyền);
6.7 chạy trong CI — pass, https://github.com/ThienNguyen1992/echo-lingo/actions/runs/47479739287.

**Chưa làm / chưa kiểm tra:** `npm run infra:up` chưa chạy được trên máy vì user `ad` chưa thuộc nhóm
`docker` trong WSL (cần sudo, bạn tự chạy); trang Cài đặt để đổi level/mục tiêu sau là phase 7.

## Phase 7 — US4: sửa hồ sơ, tuỳ chọn ✅

**Đã làm:**
- `PATCH /api/users/me` kiểm tra đủ: tên hiển thị 1–50 ký tự (Unicode, bỏ khoảng trắng hai đầu), 1–6
  mục tiêu không trùng, level CEFR, giọng AI trong danh sách, tốc độ `slow`/`normal`, bật/tắt lưu bản
  ghi; sai → 400 `VALIDATION_FAILED` kèm trường lỗi, không lưu gì.
- `POST /api/users/me/password` (mới): đặt mật khẩu mới (cả tài khoản chỉ có Google); hai ô không
  khớp → 400; thành công → 204, phiên hiện tại vẫn dùng được, đăng nhập bằng mật khẩu mới được.
- Web: trang `/settings` — tên, level, mục tiêu, chọn giọng có nút nghe thử (mẫu lỗi thì báo nhẹ nhàng,
  vẫn chọn được), tốc độ, lưu bản ghi (giải thích giữ 30 ngày), đổi/tạo mật khẩu, đăng xuất. Chỉ gửi
  các trường đã đổi; lỗi hiện ngay dưới từng trường; tên mới hiện ngay trên thanh đầu trang.

**Test những gì → cách test → kết quả mong đợi**

| # | Kiểm tra gì (yêu cầu) | Lệnh | Mong đợi |
|---|---|---|---|
| 7.1 | Từng trường sửa được; tên rỗng / 51 ký tự, không mục tiêu, level/giọng lạ → 400 không lưu (T047, T050) | `npm.cmd test --workspace=user-svc -- profile` | pass |
| 7.2 | Đặt mật khẩu: không khớp → 400; đúng → 204, phiên cũ còn, đăng nhập mật khẩu mới được (T048, T051) | `npm.cmd test --workspace=user-svc -- set-password` | 3 passed (user-svc tổng 94) |
| 7.3 | Đổi mọi tuỳ chọn → Lưu → F5 → giá trị giữ nguyên; giá trị sai bị chặn ở trang; mẫu giọng lỗi vẫn chọn được; đổi mật khẩu (T049, T053) | `npm.cmd run test:e2e --workspace=web` (gateway giả lập) | 12 passed |
| 7.4 | Trên stack local thật: smoke auth thêm bước sửa tuỳ chọn, đặt mật khẩu, đăng nhập lại | `npm.cmd run build`, chạy user-svc + gateway, `node scripts/smoke-auth.mjs` | mọi dòng `ok`, trừ 429 khi Redis chưa chạy |
| 7.5 | Trên trình duyệt với backend local: `/settings` chọn tốc độ "Chậm" → Lưu → F5 → vẫn "Chậm" | `npm.cmd run dev:local`, mở http://localhost:3000/settings | như mô tả |
| 7.6 | Checkpoint trong CI (stack Docker) | CI job `docker`, bước "Sign-in, sessions, privacy, onboarding, settings and login limit…" | mọi dòng `ok` |
| 7.7 | Toàn repo xanh | `npm.cmd run build; npm.cmd run lint; npm.cmd run typecheck; npm.cmd test` | không lỗi |

**Checkpoint:** "Mọi tuỳ chọn hồ sơ sửa được và được lưu". Đã chạy ngày 2026-12-05: 7.1–7.3, 7.5, 7.7
pass tại máy; 7.4 pass trừ dòng 429 (Redis chưa chạy); 7.6 chạy trong CI — pass, https://github.com/ThienNguyen1992/echo-lingo/actions/runs/47480933400.

**Chưa làm / chưa kiểm tra:** T052 (file mẫu giọng `/voices/<id>.ogg`) chưa làm — cần spike Kokoro TTS
(feature 004); hiện nút nghe thử báo "chưa nghe thử được" thay vì phát. `npm run infra:up` vẫn chờ
bạn thêm user vào nhóm `docker` trong WSL.

## Phase 8 — US6: đăng nhập Google ✅

**Đã làm:**
- Nút "Đăng nhập bằng Google" / "Đăng ký bằng Google" (đúng hướng dẫn thương hiệu Google) trên trang
  đăng nhập và đăng ký, giữ `returnTo`.
- `GET /api/auth/google/start` → Google (PKCE S256, `state`, `nonce`, cookie ký `el_oidc` 10 phút, chỉ
  gửi tới `/api/auth/google`). `GET /api/auth/google/callback` kiểm tra cookie + state, đổi code, để
  `openid-client` kiểm tra ID token (chữ ký, `iss`, `aud`, `exp`, `nonce`), chỉ nhận
  `email_verified=true`; callback dùng lại lần hai bị từ chối. Không có token nào trên URL: phiên nằm
  trong cookie `el_rt`, trang web gọi refresh.
- Gộp tài khoản an toàn (research R5): tìm theo `sub` của Google trước, rồi theo email đã xác minh.
  Liên kết lần đầu với tài khoản mật khẩu: giữ nguyên dữ liệu học, chỉ điền tên (nếu còn là tên mặc
  định) và ảnh còn trống, **tắt mật khẩu cũ, đăng xuất mọi thiết bị khác**, đánh dấu email đã xác minh —
  tất cả trong một transaction. Email đã gắn với Google khác → từ chối `GOOGLE_IDENTITY_CONFLICT`.
- Trang `/auth/callback`: báo lỗi tiếng Việt (huỷ, hết hạn, email chưa xác minh, xung đột, Google
  không kết nối được); tài khoản mới → onboarding; vừa liên kết → thông báo + nút "Tạo mật khẩu mới".
- Khác thiết kế (có lý do): (1) phiên của thiết bị khác bị **xoá** thay vì đánh dấu thu hồi — nếu chỉ thu
  hồi, thiết bị cũ tự refresh sẽ bị coi là dùng lại token và đăng xuất luôn phiên vừa tạo; giờ thiết bị cũ
  chỉ nhận `SESSION_EXPIRED`. (2) `start` khi Google không kết nối được chuyển về trang web với
  `error=GOOGLE_UNAVAILABLE` thay vì trả JSON 503 (là trang trình duyệt mở trực tiếp).
  (3) Test user-svc chạy Jest với `--experimental-vm-modules` vì `openid-client` 6 chỉ có bản ESM;
  `oauth2-mock-server` chạy ở process riêng vì không chạy được trong sandbox của Jest.

**Chuẩn bị (thử với Google thật):** tạo OAuth client (Web) trên Google Cloud, redirect URI
`http://localhost:4000/api/auth/google/callback`, thêm Gmail của bạn làm test user; điền
`GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` vào `.env` (task SU-48 / T069, làm ở phase 9).

**Test những gì → cách test → kết quả mong đợi**

| # | Kiểm tra gì (yêu cầu) | Lệnh | Mong đợi |
|---|---|---|---|
| 8.1 | Luật gộp tài khoản: tạo mới; đăng nhập lại theo `sub` khi email Google đổi; liên kết giữ dữ liệu, tắt mật khẩu, xoá phiên khác, giữ tên đã sửa; email gắn Google khác → từ chối; 2 lần đăng nhập đầu cùng lúc → 1 liên kết (T054) | `npm.cmd test --workspace=user-svc -- account-linking` | 10 passed |
| 8.2 | Cookie `el_oidc`: sửa chữ ký/nội dung, hết hạn, sai `state`, `returnTo` tuyệt đối → từ chối (T055) | `npm.cmd test --workspace=user-svc -- oidc-transaction` | 6 passed |
| 8.3 | Luồng đầy đủ với provider giả: tạo tài khoản; dùng lại callback; thiếu cookie/sai state; email chưa xác minh; sai nonce/aud/iss, token hết hạn; huỷ → `CANCELLED`; liên kết làm thiết bị kia bị đăng xuất (`SESSION_EXPIRED`) và mật khẩu cũ → 401; xung đột; Google không kết nối được (T056) | `npm.cmd test --workspace=user-svc -- google` | 15 passed (user-svc tổng 125) |
| 8.4 | Repository Prisma trên Postgres thật: tạo tài khoản kèm identity, liên kết trong 1 transaction, liên kết trùng không đổi gì | `npm.cmd run test:int --workspace=user-svc` (cần `USER_DB_TEST_URL`, CI chạy) | 7 passed |
| 8.5 | Web: nút Google giữ `returnTo`; callback `created` → onboarding, `signed_in` → trang đã muốn, `linked` → thông báo + "Tạo mật khẩu mới", lỗi → tiếng Việt (T062, T063) | `npm.cmd test --workspace=web` và `npm.cmd run test:e2e --workspace=web` | 16 unit, 17 Playwright passed |
| 8.6 | Stack local thật: smoke auth thêm `GET /api/auth/google/start` → 302 tới accounts.google.com kèm `el_oidc` | build, chạy user-svc + gateway, `node scripts/smoke-auth.mjs` | mọi dòng `ok`, trừ 429 khi Redis chưa chạy |
| 8.7 | Trình duyệt, backend local + provider giả (`apps/user-svc/test/support/mock-oidc-provider.mjs`, chạy user-svc với `GOOGLE_ISSUER` của nó): bấm nút Google → tài khoản mới → onboarding; đăng xuất, Google với email của tài khoản mật khẩu → thông báo "Đã liên kết…" → Tiếp tục → dashboard | xem cột trái | như mô tả |
| 8.8 | Checkpoint trong CI (stack Docker) | CI job `docker`, bước "…Google start and login limit…" | mọi dòng `ok` |
| 8.9 | Toàn repo xanh | `npm.cmd run build; npm.cmd run lint; npm.cmd run typecheck; npm.cmd test` | không lỗi |

**Checkpoint:** "Google sign-in chạy; gộp tài khoản an toàn có test". Đã chạy ngày 2026-12-05: 8.1–8.5,
8.7, 8.9 pass tại máy (8.4 trên Postgres máy, database riêng `user_db_test`); 8.6 pass trừ dòng 429
(Redis chưa chạy); 8.8 chạy trong CI — pass, https://github.com/ThienNguyen1992/echo-lingo/actions/runs/47484654588.

**Chưa làm / chưa kiểm tra:** chưa thử với tài khoản Google thật (cần OAuth client — T069, phase 9).
T052 (mẫu giọng) vẫn chờ spike Kokoro. `npm run infra:up` vẫn chờ bạn thêm user vào nhóm `docker`
trong WSL.

---

## Phase 9 — Polish 🟡 (4/7 task)

**Đã làm:**
- ADR-0009 `docs/adr/0009-google-sign-in.md`: vì sao chọn OIDC + PKCE và luật gộp tài khoản an toàn,
  các phương án đã loại, hệ quả (T065).
- `docs/patterns.md` thêm Strategy (`PasswordHasher`, `ExternalIdentityProvider`), Adapter
  (`GoogleOidcProvider`), Repository + Adapter (repository Prisma), Value Object (`Email`,
  `CefrLevel`) (T066).
- Log audit (T067): mỗi sự kiện tài khoản một dòng JSON `{ audit, userId?, reason?, requestId }` —
  `register`, `login.success`, `login.failure` (chỉ mã lỗi, không email), `logout`, `refresh.reuse`,
  `google.signin|created|linked|refused`. Không bao giờ có email, mật khẩu, token.
- Test quét bí mật (T068, SC-006) `no-secrets.e2e-spec.ts`: chạy hết các luồng (đăng ký, sai mật
  khẩu, đăng nhập, refresh, đổi mật khẩu, đăng xuất, dùng lại token, Google liên kết) rồi kiểm tra
  không dòng log / dòng dữ liệu nào chứa mật khẩu, token, code Google, cookie.
- **Lỗi thật test này tìm ra và đã sửa:** log request ghi cả URL callback Google kèm `code` và
  `state` (ở user-svc và gateway). Logger chung (`nest-common`) giờ che `code`, `state`, `token`,
  `access_token`, `id_token` trong `url` và `query`.
- `/speckit-converge` (T071) chạy lần 1: thêm **Phase 10 Convergence** 5 task — T072 tạo
  `docs/refactoring-log.md` (hiến pháp bắt buộc), T073 đo coverage ≥ 70 % cho user-svc trong CI,
  T074 đưa giá trị `result`/`error` của callback Google vào `packages/contracts`, T075–T076 sửa tài
  liệu hợp đồng/research cho khớp code (start chuyển trang thay vì 503; liên kết xoá token).

**Test những gì → cách test → kết quả mong đợi**

| # | Kiểm tra gì (yêu cầu) | Lệnh | Mong đợi |
|---|---|---|---|
| 9.1 | Không bí mật nào trong log/dữ liệu; mỗi sự kiện một dòng audit có `requestId`, không email (T067, T068) | `npm.cmd test --workspace=user-svc -- no-secrets` | 4 passed (user-svc tổng 129) |
| 9.2 | Logger che `code`/`state` trong query | `npm.cmd test --workspace=@echo-lingo/nest-common -- logger` | 5 passed (nest-common tổng 73) |
| 9.3 | Trên stack local thật: smoke auth, và log user-svc có dòng `"audit"` | build, chạy user-svc + gateway, `node scripts/smoke-auth.mjs`, xem log user-svc | mọi dòng `ok` trừ 429 khi Redis chưa chạy; có dòng `register`, `login.*`, `logout`, `refresh.reuse` |
| 9.4 | Quickstart bước 1 và 3 trên trình duyệt: đăng ký → onboarding (B1 + Du lịch) → dashboard; tải lại Cài đặt vẫn B1/Du lịch; đăng xuất → mở `/dashboard` bị đưa về `/login?returnTo=/dashboard` (T070 một phần) | `npm.cmd run dev:local`, mở http://localhost:3000/register | như mô tả |
| 9.5 | Đọc ADR-0009 và `docs/patterns.md` | mở file | đủ bối cảnh, quyết định, phương án khác, hệ quả; 5 dòng pattern mới có đường dẫn file |
| 9.6 | Checkpoint trong CI | CI job `node` + `docker` | xanh |
| 9.7 | Toàn repo xanh | `npm.cmd run build; npm.cmd run lint; npm.cmd run typecheck; npm.cmd test` | không lỗi |

**Checkpoint:** đã chạy ngày 2026-12-05: 9.1–9.5, 9.7 pass tại máy; 9.3 trừ dòng 429; 9.6 chạy trong
CI: [run 47485960301](https://github.com/ThienNguyen1992/echo-lingo/actions/runs/47485960301) xanh.

**Chưa làm / chưa kiểm tra:**
- T069: thử với tài khoản Google thật + chụp màn hình vào `docs/report/figures/` — cần bạn tạo
  OAuth client (Google Cloud → Credentials → OAuth client ID loại Web, redirect URI
  `http://localhost:4000/api/auth/google/callback`, thêm Gmail làm test user) rồi điền
  `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` vào `.env`.
- T070: quickstart bước 2 (429 cần Redis → chờ quyền Docker trong WSL) và bước 6 (Google thật) chưa
  chạy; bước 5 phần nghe thử giọng chờ T052.
- T071: xong ở Phase 10 (chạy converge lại: không còn khoảng trống mới).

---

## Phase 10 — Convergence ✅ (5/5 task)

**Đã làm:**
- T072: tạo `docs/refactoring-log.md` (hiến pháp IV) — 9 lần refactor của feature 002, mỗi dòng có
  code smell, vị trí, kỹ thuật + link refactoring.guru, commit trước → sau.
- T073: `npm run test:coverage --workspace=user-svc` đo coverage tầng domain + service
  (`src/domain`, `src/auth`, `src/profile`, `src/users`), dưới 70 % là fail; CI job `node` có bước
  mới chạy lệnh này. Hiện tại: 98 % dòng, 79 % nhánh.
- T074: giá trị `result` (`signed_in`, `created`, `linked`) và mã `error` của trang
  `/auth/callback` giờ khai báo **một lần** trong `packages/contracts` (`GOOGLE_CALLBACK_PAGE`,
  `GoogleSignInResult`, `GoogleSignInError`); user-svc và web đều dùng chung. Câu thông báo tiếng
  Việt chuyển từ `switch` sang bảng tra theo kiểu — thiếu mã nào là lỗi type.
- T075: hợp đồng `contracts/auth-api.md` sửa cho khớp code: `/google/start` lỗi thì chuyển trang về
  `/auth/callback?error=GOOGLE_UNAVAILABLE` (không trả JSON 503); thêm `INTERNAL_ERROR`.
- T076: research R5 sửa "thu hồi" thành "xoá" refresh token khi liên kết, kèm lý do (ADR-0009).
- T071: chạy converge lại — 5 điểm đã đóng, không có việc mới. T052, T069, T070 còn mở vì cần thứ
  bên ngoài (spike Kokoro, OAuth client Google, Docker trong WSL), không phải thiếu code.

**Test những gì → cách test → kết quả mong đợi**

| # | Kiểm tra gì (yêu cầu) | Lệnh | Mong đợi |
|---|---|---|---|
| 10.1 | Coverage domain + service ≥ 70 % (T073) | `npm.cmd run test:coverage --workspace=user-svc` | 129 passed, `Lines : 98.29%`, không báo "threshold not met" |
| 10.2 | Giá trị callback Google khai báo một lần (T074) | `npm.cmd test --workspace=@echo-lingo/contracts` | 51 passed (2 test mới "Google callback values") |
| 10.3 | Web đọc `result`/`error` từ contracts (T074) | `npm.cmd run build --workspace=@echo-lingo/contracts; npm.cmd test --workspace=web; npm.cmd run test:e2e --workspace=web` | 16 passed; Playwright 17 passed |
| 10.4 | Trên trình duyệt: mở http://localhost:3000/auth/callback?error=CANCELLED và `?result=abc` | `npm.cmd run dev:local` | câu "Bạn đã huỷ đăng nhập bằng Google." / câu lỗi chung; không vào dashboard |
| 10.5 | Đọc `docs/refactoring-log.md` (T072) | mở file | 9 dòng R-001…R-009, đủ smell, kỹ thuật, link, commit |
| 10.6 | Checkpoint trong CI (có bước coverage user-svc mới) | CI job `node` + `docker` | xanh |
| 10.7 | Toàn repo xanh | `npm.cmd run build; npm.cmd run lint; npm.cmd run typecheck; npm.cmd test` | không lỗi |

**Checkpoint:** đã chạy ngày 2026-12-05: 10.1–10.3, 10.5, 10.7 pass tại máy; 10.4 chưa mở trình
duyệt (đã có Playwright `google.spec.ts` phủ); 10.6 chạy trong CI: [run 47486757688](https://github.com/ThienNguyen1992/echo-lingo/actions/runs/47486757688) xanh.

**Chưa làm:** T052, T069, T070 (xem Phase 9).

---

## Sẽ test gì

| Phase | Test độc lập (quickstart) | Checkpoint |
|---|---|---|

## Nhật ký chạy quickstart (2026-12-22)

Trình duyệt Chromium trên trang thật (`next dev`), gateway và các service bản build, PostgreSQL, Redis, RabbitMQ và MinIO tạm trống, `LLM_PROVIDER=fake`. **7/7 kiểm tra đạt** cho mục 1–5; không phải sửa mã của feature này, trừ danh sách trang cần đăng nhập.

| Mục | Kiểm tra | Kết quả |
|---|---|---|
| 1 | Đăng ký → chọn B1 + Du lịch → bảng tổng quan; tải lại vẫn còn hồ sơ | Đạt |
| 2 | Sai mật khẩu: năm lần 401 cùng một câu, lần thứ sáu 429 | Đạt |
| 3 | Mở lại trình duyệt vẫn đăng nhập; đăng xuất rồi dùng lại cookie cũ → 401 `SESSION_REUSED`; thiếu `Origin` → 403 `ORIGIN_NOT_ALLOWED` | Đạt |
| 4 | Không token → 401; giả `x-user-id` vẫn chỉ thấy hồ sơ của mình | Đạt |
| 5 | Sửa tên, trình độ, mục tiêu, giọng, tốc độ, tắt lưu bản ghi; tải lại vẫn giữ | Đạt |
| 6 | Google thật | **Chưa chạy**, cần tài khoản Google của owner |

Đã sửa: `/review` và `/weaknesses` thiếu trong danh sách trang cần đăng nhập, nên người chưa đăng nhập không được chuyển về `/login` ngay từ máy chủ. Có test so danh sách này với các thư mục của `app/(routes)`.

T070 để mở vì mục 6; T069 cũng cần Google thật.

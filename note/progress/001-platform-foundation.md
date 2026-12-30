# 001 · platform-foundation

> Spec: `specs/001-platform-foundation/` · Backlog: `tasks/02-platform-foundation.md`
> Mục tiêu: khung monorepo, thư viện dùng chung, 6 service có `/health`, hạ tầng Docker, gateway,
> web khung, CI.
> Trạng thái: ✅ 10/10 phase, 120/120 task. T113, T115, T116 xong 2026-12-11 (chạy full stack bằng Docker Engine trong WSL, converge: Converged); phần sửa/ảnh chưa commit.

## Các phase

| Phase | Nội dung | Task | Branch | Commit | Trạng thái |
|---|---|---|---|---|---|
| 1 | Setup: monorepo, tooling | T001–T008 (8) | `feature-01-platform-foundation-phase-01-setup` | `e279193` | ✅ pushed |
| 2 | Foundational: 6 service có `/health` | T009–T023 (15) | `feature-01-platform-foundation-phase-02-foundational` | `dd86170` | ✅ pushed |
| 3 | US1: chạy cả hệ thống bằng 1 lệnh | T024–T037 (14) | `feature-01-platform-foundation-phase-03-user-story-1` | `c68332a` | ✅ pushed |
| 4 | US2: health tổng hợp + trang `/status` | T038–T056 (19) | `feature-01-platform-foundation-phase-04-user-story-2` | `2e3fba7` | ✅ pushed |
| 5 | US3: trace `x-request-id`, lỗi đồng nhất, proxy | T057–T078 (22) | `feature-01-platform-foundation-phase-05-user-story-3` | `6998a8b` | ✅ pushed |
| 6 | US4: dừng ngay khi config sai | T079–T090 (12) | `feature-01-platform-foundation-phase-06-user-story-4` | `769688d` | ✅ pushed |
| 7 | US5: contract dùng chung TS ↔ Python | T091–T103 (13) | `feature-01-platform-foundation-phase-07-user-story-5` | `7040559` | ✅ pushed |
| 8 | US6: CI GitHub + git hooks | T104–T109 (6) | `feature-01-platform-foundation-phase-08-user-story-6` | `462da18` | ✅ pushed, CI xanh |
| 9 | Polish: docs, coverage, quickstart, converge | T110–T116 (7) | `feature-01-platform-foundation-phase-09-polish` | `d2002ea` | ✅ pushed, CI xanh; T113/T115/T116 xong 2026-12-11 (chưa commit) |
| 10 | Convergence (từ `/speckit-converge`) | T117–T120 (4) | (cùng commit phase 9) | `d2002ea` | ✅ pushed |

Chưa có PR nào được mở; chưa merge gì vào `main`.

Python: `uv sync --all-packages --all-extras`. Nếu antivirus khoá file thì dùng pip venv như
trong README của repo.

---

## Cách start, chạy dự án & config database

*(Trên PowerShell nếu bị chặn `npm.ps1`, dùng `npm.cmd` thay cho `npm`; trong CMD / Git Bash dùng `npm` bình thường.)*

### 1. Config `.env` & Database (`user_db`, `conversation_db`)

- **Dùng cho Docker Compose**:
  1. Tạo `.env`: `Copy-Item .env.example .env`
  2. Thay các giá trị `change-me-…` (các biến `USER_DB_PASSWORD`, `CONVERSATION_DB_PASSWORD`, `RABBITMQ_PASSWORD`, `MINIO_*` dùng trong URL/JSON của `compose.yml` chỉ nên dùng chữ, số, `-` và `_`).
  3. Khi chạy `docker compose up`, `infra/postgres/init.sql` tự khởi tạo 2 database riêng: `user_db` (role `user_svc`) và `conversation_db` (role `conversation_svc`).

- **Dùng cho PostgreSQL cài sẵn trên máy (chạy local không Docker)**:
  1. Tạo 2 database trên PostgreSQL (port `5432`; lưu ý nếu máy cài song song nhiều bản PostgreSQL thì kiểm tra đúng port, ví dụ bản 18 dùng `5432`, bản 17 dùng `5433`):
     ```powershell
     psql -h 127.0.0.1 -p 5432 -U postgres -d postgres -c "CREATE DATABASE user_db OWNER postgres;"
     psql -h 127.0.0.1 -p 5432 -U postgres -d postgres -c "CREATE DATABASE conversation_db OWNER postgres;"
     ```
  2. Thêm vào `.env` ở thư mục gốc (nếu mật khẩu có ký tự đặc biệt như `@` thì URL-encode thành `%40` trong connection string):
     ```env
     POSTGRES_USER=postgres
     POSTGRES_PASSWORD=<mat-khau-postgres>
     # secretlint-disable-next-line -- placeholder password
     USER_DB_URL=postgresql://postgres:<mat-khau-url-encoded>@127.0.0.1:5432/user_db
     # secretlint-disable-next-line -- placeholder password
     CONVERSATION_DB_URL=postgresql://postgres:<mat-khau-url-encoded>@127.0.0.1:5432/conversation_db
     ```

### 2. Cách chạy bằng Docker (khuyến nghị — đủ Postgres, Redis, RabbitMQ, MinIO)

```powershell
npm.cmd run doctor                         # kiểm tra Docker, RAM ≥ 8 GB, disk ≥ 15 GB, port 3000/4000
docker compose up -d --wait                # chạy tất cả ở chế độ dev hot reload (compose.override.yml)
docker compose -f compose.yml up -d --wait # hoặc chạy bằng production image (không mount src)
docker compose ps --all                    # xem trạng thái container
docker compose down                        # dừng (giữ volume dữ liệu; thêm -v để xoá cả volume)
```

- Truy cập web: `http://localhost:3000` · trạng thái hệ thống: `http://localhost:3000/status` ·
  health tổng hợp (JSON): `http://localhost:4000/api/health` · health riêng gateway:
  `http://localhost:4000/health`.

### 3. Cách chạy thường trên máy (live watch & reload realtime, không cần Docker)

1. Cài dependencies 1 lần:
   ```powershell
   npm.cmd install
   uv sync --all-packages --all-extras
   ```
2. Chạy toàn bộ **bằng 1 lệnh** (`scripts/dev-local.mjs` tự nạp `.env`, build sẵn `packages/*`, rồi chạy `tsup --watch` cho `contracts`/`nest-common`, `next dev` cho `web`, `nest start --watch` cho 4 NestJS services, `uvicorn --reload` cho 2 Python services theo dõi cả `packages/py-common/src`):
   ```powershell
   npm.cmd run dev:local
   ```
   - Nhấn `Ctrl+C` để dừng toàn bộ các service (nếu `npm.cmd` hỏi `Terminate batch job (Y/N)?` thì bấm `Y` + Enter; chạy thẳng `node scripts/dev-local.mjs` sẽ thoát ngay không hỏi).
   - Lưu ý: nếu chưa bật Redis, RabbitMQ, MinIO ở local thì `api-gateway` (`4000`), `web` (`3000`), `speech-svc` (`8001`) trả `200`, còn các service cần Redis/RabbitMQ/MinIO sẽ báo `503` ở `/health` cho đến khi các dịch vụ hạ tầng đó chạy.
3. Hoặc chạy lẻ từng service (thêm `PORT=...` nếu muốn đổi port):
   - NestJS watch: `npm.cmd run dev --workspace=api-gateway` (tương tự `user-svc`, `conversation-svc`, `media-svc`)
   - Web Next.js: `npm.cmd run dev --workspace=web`
   - Python reload: `.\.venv\Scripts\uvicorn.exe speech_svc.main:create_app --factory --reload --reload-dir apps/speech-svc/src --reload-dir packages/py-common/src --port 8001` (tương tự `pronunciation_svc.main:create_app --factory` ở port `8002`; từ phase 6 phải dùng `--factory` vì settings được kiểm tra khi tạo app)

### 4. Bảng port mặc định

| Thành phần | Port | Ghi chú |
|---|---|---|
| `web` | `3000` | Next.js frontend |
| `api-gateway` | `4000` | Điểm vào API công khai duy nhất |
| `user-svc` | `4001` | Dùng `user_db`, RabbitMQ |
| `conversation-svc` | `4002` | Dùng `conversation_db`, RabbitMQ, MinIO |
| `media-svc` | `4003` | Dùng Redis |
| `speech-svc` | `8001` | FastAPI STT/TTS |
| `pronunciation-svc` | `8002` | FastAPI chấm phát âm, RabbitMQ |
| Hạ tầng (`postgres` / `redis` / `rabbitmq` / `minio`) | `5432` / `6379` / `5672` / `9000` | Trong Docker chỉ mở nội bộ mạng `backend` |

### 5. Ý nghĩa từng package trong monorepo

#### A. Shared packages (`packages/` — thư viện nội bộ dùng chung, không chạy độc lập)

| Package | Vai trò & trách nhiệm |
|---|---|
| `packages/contracts` (`@echo-lingo/contracts`) | **Nguồn schema dùng chung (Single Source of Truth)**: định nghĩa schema Zod và TypeScript types cho toàn hệ thống (`ComponentName`, `RequestId`, `DependencyCheck`, `ServiceHealth`, `ComponentHealth`, `AggregatedHealth`, `ErrorResponse`, `ERROR_CODES`, và sau này là event/socket payloads). Build dual ESM + CJS bằng `tsup`, test bằng `vitest`. |
| `packages/nest-common` (`@echo-lingo/nest-common`) | **Khối dùng chung cho 4 service NestJS**: cài đặt theo mẫu **Facade** (`CommonModule.forRoot`), gồm `bootstrapService`, đọc config (`readBaseConfig`, `readPackageVersion`), `HealthModule` / `HealthController` (`GET /health`), `HealthService` và các health indicator cho PostgreSQL (`pg`), Redis (`ioredis`), RabbitMQ (`amqplib`), MinIO. Các phase sau bổ sung correlation id, JSON logger, exception filter, HTTP client và RabbitMQ messaging. |
| `packages/py-common` (`py-common`) | **Khối dùng chung cho 2 service Python FastAPI**: chứa Pydantic models (`ServiceHealth`, `DependencyCheck`) khớp với `@echo-lingo/contracts` cùng `create_health_router`, `run_check`, `describe_error`. Các phase sau bổ sung JSON logging, correlation middleware và RabbitMQ publisher. |

#### B. Deployable apps & services (`apps/` — từng thành phần chạy độc lập)

| Package / App | Vai trò & trách nhiệm |
|---|---|
| `apps/web` (`web`) | **Frontend Next.js (App Router, React 19, Tailwind, TanStack Query)**: giao diện người dùng (tiếng Việt), chỉ gọi backend qua `api-gateway`, không gọi thẳng service nội bộ. |
| `apps/api-gateway` (`api-gateway`) | **Cổng vào công khai duy nhất của backend (API Gateway / Facade)**: tổng hợp `/api/health`, verify JWT, rate limit, reverse proxy theo prefix tới các service nội bộ và giữ WebSocket (Socket.IO). Không chứa nghiệp vụ và không kết nối DB. |
| `apps/user-svc` (`user-svc`) | **Quản lý người dùng**: đăng ký/đăng nhập (JWT, Google OAuth), hồ sơ học viên (CEFR, mục tiêu, cấu hình lưu ghi âm) và tiến độ/streak; sở hữu `user_db`. |
| `apps/conversation-svc` (`conversation-svc`) | **Điều phối hội thoại**: chủ đề, phiên trò chuyện, tin nhắn, mode luyện tập, MC ảo, gọi Gemini + tools, tạo báo cáo cuối phiên và quản lý ghi âm; sở hữu `conversation_db` và bucket MinIO `voice-recordings`. |
| `apps/media-svc` (`media-svc`) | **Tìm kiếm media**: tìm video YouTube và ảnh Unsplash/Pexels kèm cache & quản lý quota trên Redis; không có DB riêng. |
| `apps/speech-svc` (`speech-svc`) | **Xử lý giọng nói (Python FastAPI)**: chuyển giọng nói → chữ (STT) và chữ → giọng nói (TTS); stateless. |
| `apps/pronunciation-svc` (`pronunciation-svc`) | **Chấm phát âm (Python FastAPI)**: chấm điểm phát âm, phân tích pitch/IPA, gợi ý lỗi cho người Việt và phát event qua `aio-pika`; stateless. |

#### C. Công cụ & thư viện chính ở root (`package.json`, `pyproject.toml`)

- **Build & TypeScript**: `typescript` (strict check), `tsup` + `@swc/core` (đóng gói thư viện TS dual ESM/CJS và giữ `emitDecoratorMetadata` cho NestJS DI).
- **Lint & Format**: `eslint` + `typescript-eslint` + `eslint-plugin-import-x` (kiểm tra `complexity ≤ 10`, độ dài hàm, thứ tự import), `prettier` (định dạng code JS/TS/JSON), `ruff` (lint + format Python).
- **Testing**: `vitest` (`contracts`), `jest` + `ts-jest` + `supertest` (`nest-common` & NestJS e2e), `@playwright/test` (`web` e2e), `pytest` + `httpx` (Python).
- **Runtime chính**: `@nestjs/*` (framework backend Node), `zod` (validate schema), `pg` / `ioredis` / `amqplib` (kết nối Postgres/Redis/RabbitMQ), `fastapi` + `uvicorn` + `pydantic` + `aio-pika` (backend Python).

---

## Phase 1 — Setup ✅

**Đã làm:** `package.json` gốc (npm workspaces `packages/*`, `apps/*`, Node 24), uv workspace
`pyproject.toml` (ruff, pytest), `tsconfig.base.json` strict, ESLint flat config (complexity ≤ 10,
max-lines-per-function ≤ 60, import order), Prettier, `.editorconfig`, `.nvmrc`, `.gitignore`.

**Test những gì → cách test → kết quả mong đợi**

| # | Kiểm tra gì | Lệnh | Mong đợi |
|---|---|---|---|
| 1.1 | Cài đặt sạch theo lockfile | `npm ci` | không lỗi |
| 1.2 | Đúng phiên bản Node | `node -v` | `v24.x` |
| 1.3 | ESLint chạy được trên toàn repo | `npx eslint .` | không lỗi |
| 1.4 | Định dạng code | `npx prettier --check .` | "All matched files use Prettier code style!" |
| 1.5 | Ruff cấu hình đúng | `uvx ruff check .` | "All checks passed!" |
| 1.6 | File bí mật bị bỏ qua | `git check-ignore .env` | in ra `.env` |

---

## Phase 2 — Foundational ✅

**Đã làm:** package `@echo-lingo/contracts` (zod: `ServiceHealth`, `AggregatedHealth`,
`ErrorResponse`…), `@echo-lingo/nest-common` (`CommonModule` = Facade, `/health`), `py-common`
(router `/health`), khung 4 service NestJS + 2 service FastAPI, mỗi service trả `GET /health`.

**Test những gì → cách test → kết quả mong đợi**

| # | Kiểm tra gì | Lệnh | Mong đợi |
|---|---|---|---|
| 2.1 | Build theo đúng thứ tự (packages trước apps) | `npm run build` | không lỗi |
| 2.2 | Kiểu TypeScript | `npm run typecheck` | không lỗi |
| 2.3 | Unit test + e2e | `npm test` | Vitest contracts 10 pass; Jest nest-common 6 pass; 4 service × 1 e2e `/health` pass |
| 2.4 | Test Python | `uv run pytest` | 4 passed |
| 2.5 | Lint Python | `uvx ruff check .` | All checks passed |
| 2.6 | Mỗi service tự chạy được | `npm start --workspace=user-svc` rồi `curl.exe http://localhost:4001/health` (tương tự 4000, 4002, 4003; Python: `.venv\Scripts\speech-svc` → 8001, `pronunciation-svc` → 8002) | JSON `{"service":"user-svc","status":"up","version":"0.1.0","uptimeSec":…,"checks":[],"timestamp":"…Z"}` |

**Checkpoint:** cả 6 service backend đều khởi động và trả lời `/health`.

---

## Phase 3 — US1: chạy cả hệ thống bằng 1 lệnh ✅

**Đã làm:**
- Dockerfile Node dùng chung (multi-stage, non-root) và Dockerfile Python (ffmpeg, espeak-ng, uv,
  non-root).
- Postgres: mỗi service có database và role riêng.
- RabbitMQ: `english.events`, DLX `english.events.dlx`, queue `english.events.dead`.
- MinIO: bucket `voice-recordings`, objects hết hạn sau 30 ngày, tài khoản riêng cho
  conversation-svc.
- `compose.yml` (12 container, chỉ mở 3000/4000) và `compose.override.yml` (hot reload).
- Web Next.js: header, sidebar tiếng Việt, 9 trang placeholder.
- `npm run doctor`, `npm run smoke:compose`, README.

**Chuẩn bị:** Docker Desktop đang chạy, tạo `.env` một lần:

```powershell
Copy-Item .env.example .env      # rồi thay mọi giá trị change-me-… (chỉ chữ, số, - và _)
```

**Test những gì → cách test → kết quả mong đợi**

| # | Kiểm tra gì (yêu cầu) | Lệnh | Mong đợi |
|---|---|---|---|
| 3.1 | Unit test doctor (T025) | `npm run test:scripts` | 11 pass |
| 3.2 | Môi trường đủ điều kiện | `npm run doctor` | ✓ Docker, memory ≥ 8 GB, disk ≥ 15 GB, port 3000/4000 free |
| 3.3 | Một lệnh khởi động (FR-002) | `docker compose -f compose.yml up -d --wait` | exit 0; lần đầu build image vài phút, khi đã có image ~30 s |
| 3.4 | Mọi container healthy | `docker compose ps --all` | 11 container `healthy`, `minio-init` `exited (0)` |
| 3.5 | Chỉ web + gateway công khai (FR-003, T024) | `npm run smoke:compose` | "Compose smoke test passed…"; nếu máy có PostgreSQL cài sẵn sẽ có cảnh báo `!` port 5432, không phải lỗi |
| 3.6 | Service nội bộ không vào được từ host | `curl.exe -s -o NUL -w "%{http_code}" http://localhost:4001/health` | `000` |
| 3.7 | Gateway và web trả lời | `curl.exe http://localhost:4000/health` · mở http://localhost:3000 | JSON `api-gateway` `up` · trang chủ tiếng Việt, sidebar 6 mục, 9 trang placeholder (`/login`, `/register`, `/onboarding`, `/dashboard`, `/talk`, `/topics`, `/pronunciation`, `/history`, `/settings`) |
| 3.8 | RabbitMQ được provision (FR-019) | `docker compose exec rabbitmq rabbitmqctl list_exchanges name type` · `… list_queues name type` | `english.events topic`, `english.events.dlx topic`; `english.events.dead quorum` |
| 3.9 | MinIO bucket + 30 ngày (FR-020) | `docker compose logs minio-init` | "MinIO ready: bucket voice-recordings…" và bảng rule `DAYS TO EXPIRE 30` |
| 3.10 | Postgres tách dữ liệu theo service (Principle I) | `docker compose exec postgres psql -U postgres -c "\l"` | `user_db` thuộc `user_svc`, `conversation_db` thuộc `conversation_svc`; `user_svc` vào `conversation_db` bị từ chối "does not have CONNECT privilege" |
| 3.11 | Hot reload chế độ dev (T032) | `docker compose up -d --wait`, sửa một file trong `apps/user-svc/src`, rồi `docker compose logs -f user-svc` | "File change detected… Nest application successfully started" (Python: "WatchFiles detected changes… Reloading") |
| 3.12 | Model cache không mất khi restart (FR-018) | `docker compose exec speech-svc sh -c "echo ok > /models/probe.txt"` → `docker compose down` → `up -d --wait` → `docker compose exec pronunciation-svc cat /models/probe.txt` | in `ok`; khởi động lại < 3 phút (đo được 10 s) |
| 3.13 | Dừng hệ thống (FR-002) | `docker compose down` | mọi container bị xoá, volume dữ liệu vẫn còn |

**Checkpoint:** clone mới → 1 lệnh → mọi container healthy, các cổng nội bộ đóng (T024 pass).
Đã chạy toàn bộ bảng trên ngày 2026-12-03: pass.

---

## Phase 4 — US2: health tổng hợp + trang `/status` ✅

**Đã làm:**
- `/health` của mỗi service giờ có check thật: user-svc (postgres, rabbitmq), conversation-svc
  (postgres, rabbitmq, minio), media-svc (redis), speech-svc (models + warm-up), pronunciation-svc
  (rabbitmq). Dependency nào hỏng thì trả **503**, `status: down`, lỗi ngắn không lộ mật khẩu.
- Gateway `GET /api/health`: gọi song song 5 service (mỗi lần tối đa 3 s) + chính nó, trả
  `healthy` / `degraded` / `down`, luôn dưới 5 s. Bật CORS cho `WEB_ORIGIN` (kéo sớm từ T078).
- Trang web `/status` (mục "Trạng thái hệ thống" ở sidebar): badge từng thành phần, check từng
  dependency, độ trễ, tự cập nhật mỗi 5 s.
- Kèm theo (bạn yêu cầu): `npm run dev:local` chạy mọi thành phần trên máy, không cần Docker.

**Chuẩn bị:** như phase 3 (Docker, `.env`). Test Playwright cần tải Chromium một lần:
`npx playwright install chromium` (chạy trong `apps/web`).

**Test những gì → cách test → kết quả mong đợi**

| # | Kiểm tra gì (yêu cầu) | Lệnh | Mong đợi |
|---|---|---|---|
| 4.1 | Luật tính trạng thái tổng (T038) + gateway trả lời < 5 s khi 1 service treo, 1 service từ chối kết nối (T039, FR-005) | `npm test --workspace=api-gateway` | 8 passed |
| 4.2 | Indicator postgres/redis/rabbitmq/minio: down có lỗi ngắn, không lộ mật khẩu; 503 khi down (T040, T047) | `npm test --workspace=@echo-lingo/nest-common` | 19 passed |
| 4.3 | Mỗi service đăng ký đúng dependency (T048–T050) | `npm test --workspace=user-svc` (tương tự `conversation-svc`, `media-svc`) | 1 passed mỗi service |
| 4.4 | Python: `starting` khi chưa warm-up, 503 khi RabbitMQ lỗi (T041, T051, T052) | `uv run pytest` | 11 passed |
| 4.5 | Trang `/status` hiện đủ badge, trạng thái degraded, lỗi mất kết nối (T042) | `npm run test:e2e --workspace=web` | 3 passed (tự build web, gateway được giả lập) |
| 4.6 | Health tổng hợp trên stack thật (FR-005, SC-002) | `docker compose -f compose.yml up -d --build --wait` rồi `curl.exe http://localhost:4000/api/health` | `"status":"healthy"`, 6 thành phần `up`, 9 dependency check `up`, `durationMs` ~50 |
| 4.7 | Dừng 1 service → degraded ≤ 10 s, bật lại → healthy (SC-003) | `docker compose stop media-svc` → `curl.exe http://localhost:4000/api/health` → `docker compose start media-svc` | `degraded`, media-svc `down` (đo được sau ~3 s); bật lại → `healthy` sau ~1,3 s |
| 4.8 | Dependency hỏng làm service down | `docker compose stop redis` → xem `/api/health` → `docker compose start redis` | media-svc `down`, check `redis` lỗi `timed out after 2000 ms`; overall `degraded` |
| 4.9 | Mọi backend dừng → down | `docker compose stop user-svc conversation-svc media-svc speech-svc pronunciation-svc` | overall `down` (gateway vẫn trả lời) |
| 4.10 | Trang web tự cập nhật (FR-014) | mở http://localhost:3000/status, rồi làm 4.7 | "Hoạt động tốt" → sau vài giây "Một phần gặp sự cố", media-svc "Không hoạt động" |

**Checkpoint:** dừng bất kỳ service nào thì thấy `degraded` trong 10 s; bật lại thì về `healthy`.
Đã chạy ngày 2026-12-03: pass.

**Lưu ý khi chạy lại:**
- Hôm 2026-12-03, 4.6–4.10 chạy với gateway ở cổng **14000** và web ở **13000**, qua một file
  override tạm, vì `npm run dev:local` đang chiếm 3000/4000. Vì thế `npm run smoke:compose`
  (kiểm tra cổng 3000/4000) **chưa chạy lại** ở phase này, và chế độ dev `docker compose up`
  (có override) cũng chưa chạy lại.
- Nếu đổi mật khẩu DB trong `.env` sau lần chạy đầu, user-svc/conversation-svc báo
  `password authentication failed` → xem mục trong README (ALTER ROLE hoặc `down -v`).
- Với `npm run dev:local`, gateway mặc định gọi tên host Docker (`http://user-svc:4001`…) nên
  `/api/health` báo mọi service `down`, trừ khi `.env` đặt `USER_SVC_URL=http://localhost:4001`,
  `CONVERSATION_SVC_URL=http://localhost:4002`, `MEDIA_SVC_URL=http://localhost:4003`,
  `SPEECH_SVC_URL=http://localhost:8001`, `PRONUNCIATION_SVC_URL=http://localhost:8002`.
- `npm run smoke:compose` và chế độ dev đã được chạy lại ở phase 5 (xem 5.12, 5.13): pass.

---

## Phase 5 — US3: trace một request qua nhiều service ✅

**Đã làm:**
- Mỗi request có một `x-request-id` (giữ id hợp lệ của client, nếu không thì tạo UUID), trả lại
  trong header, gateway chuyển tiếp cho service; **mọi** thành phần (Nest + Python) ghi log JSON
  một dòng/sự kiện có `time`, `level`, `service`, `requestId`, `msg`; che `authorization`/`cookie`.
- Lỗi ở mọi service có cùng dạng `{ code, message, requestId, details? }`, không lộ stack trace.
- Gateway proxy theo bảng route SD-27 (`/api/auth/*` → user-svc `/auth/*`, `/api/media/*` →
  media-svc `/*`…), luôn bỏ `x-user-id` của client; service không với tới → 503, quá chậm → 504.
- Giới hạn 100 request/phút mỗi client (đếm trên Redis) → 429 `RATE_LIMITED` + `retry-after`;
  helmet + CORS cho web.
- HTTP client dùng chung (`HTTP_CLIENT`): timeout 5 s, retry tối đa 2 lần cho call idempotent,
  tự gắn `x-request-id` (Decorator pattern).

**Test những gì → cách test → kết quả mong đợi**

| # | Kiểm tra gì (yêu cầu) | Lệnh | Mong đợi |
|---|---|---|---|
| 5.1 | Request id, error filter, HTTP client (retry/timeout), log JSON + che header (T057–T059, T063) | `npm test --workspace=@echo-lingo/nest-common` | 52 passed |
| 5.2 | Proxy (bỏ prefix, bỏ `x-user-id`, chuyển `x-request-id`, 503/504/404, helmet) + rate limit 429 (T061, T062) | `npm test --workspace=api-gateway` | 18 passed |
| 5.3 | Python: correlation middleware, log JSON, error handler (T060) | `uv run pytest` | 19 passed |
| 5.4 | Stack production + chỉ mở 3000/4000 | `docker compose -f compose.yml up -d --build --wait` → `npm run smoke:compose` | 12 container OK, "Compose smoke test passed" (có thể có cảnh báo `!` 5432 nếu máy cài PostgreSQL) |
| 5.5 | Một id xuyên mọi thành phần (FR-007/008, SC-004) | `curl.exe -s -D - -H "x-request-id: demo-trace-0001" http://localhost:4000/api/health` rồi `docker compose logs --no-log-prefix \| Select-String "demo-trace-0001"` | header `x-request-id: demo-trace-0001`; log "request completed" của **api-gateway, user-svc, conversation-svc, media-svc, speech-svc, pronunciation-svc** |
| 5.6 | Id sai bị thay | `curl.exe -s -D - -o NUL -H "x-request-id: bad id!" http://localhost:4000/api/health` | `x-request-id:` là một UUID mới |
| 5.7 | Lỗi đồng nhất qua proxy (FR-009) | `curl.exe -s -H "x-request-id: demo-error-0001" http://localhost:4000/api/media/does-not-exist` | `{"code":"NOT_FOUND","message":"Cannot GET /does-not-exist","requestId":"demo-error-0001"}` |
| 5.8 | Route không tồn tại ở gateway | `curl.exe -s http://localhost:4000/api/nothing` | `NOT_FOUND` + `requestId` |
| 5.9 | Rate limit (FR-013) | `1..120 \| ForEach-Object { curl.exe -s -o NUL -w "%{http_code}`n" http://localhost:4000/api/health } \| Group-Object` | ~100 × `200`, phần còn lại `429`; header `retry-after` (vd `42`) |
| 5.10 | Service bị dừng → 503 qua proxy | `docker compose stop media-svc` → (đợi hết cửa sổ rate limit) `curl.exe -s http://localhost:4000/api/media/videos/search` → `docker compose start media-svc` | `{"code":"UPSTREAM_UNAVAILABLE",…}` HTTP 503 |
| 5.11 | Log không lộ bí mật (Principle VIII) | `docker compose logs api-gateway \| Select-String "Bearer\|el_rt="` | không có dòng nào |
| 5.12 | Chế độ dev vẫn chạy | `docker compose up -d --build --wait` → `npm run smoke:compose` | 11 container healthy + smoke pass; trace 5.5 cũng chạy |
| 5.13 | Dừng | `docker compose down` | — |

**Checkpoint:** lọc `docker compose logs` theo một request id thấy dòng của gateway và các
service. Đã chạy ngày 2026-12-03: pass (5.4–5.12).

**Chưa kiểm tra trên stack thật:** 504 `UPSTREAM_TIMEOUT` (chỉ có e2e test với upstream treo,
vì service thật trả lời nhanh); proxy POST có body (chỉ e2e). Playwright (`/status`) không chạy
lại vì web không đổi ở phase này.

---

## Phase 6 — US4: dừng ngay khi config sai ✅

**Đã làm:**
- Mỗi service kiểm tra settings của mình **trước khi khởi động**: thiếu key bắt buộc hoặc sai kiểu
  (không phải URL, sai giao thức `amqp://`/`postgresql://`…, không phải số, port ngoài 1–65535)
  → in **một dòng JSON** `level: fatal` nêu từng key sai (không bao giờ in giá trị) và thoát mã 1.
  `KEY=` (rỗng) tính là chưa đặt.
- Schema riêng cho gateway, user-svc, conversation-svc, media-svc (zod) và speech-svc,
  pronunciation-svc (pydantic-settings); code đọc settings đã kiểm tra thay vì `process.env`.
- Gateway nghe trên `GATEWAY_PORT`; mọi URL service và `REDIS_URL` của gateway là bắt buộc.
- `.env.example` đầy đủ: phần secret hạ tầng (Docker dùng) + URL `localhost` từng service (chạy
  ngoài Docker); một test bảo đảm `.env.example` khớp mọi schema và `compose.yml`.
- Container Node chỉ in log JSON của app (tắt banner/thông báo của npm).

**Chuẩn bị:** `.env` cần thêm các key mới nếu chạy `npm run dev:local` (copy từ `.env.example` —
mỗi service giờ dừng ngay nếu thiếu key của nó, ví dụ `RABBITMQ_URL`, `REDIS_URL`, các
`*_SVC_URL`, `WEB_ORIGIN`). Docker không cần thêm gì.

**Test những gì → cách test → kết quả mong đợi**

| # | Kiểm tra gì (yêu cầu) | Lệnh | Mong đợi |
|---|---|---|---|
| 6.1 | Thiếu/sai key → một lỗi nêu đủ các key, thoát mã 1, không in giá trị (T079) | `npm test --workspace=@echo-lingo/nest-common` | 59 passed |
| 6.2 | Mỗi service: không khởi động khi thiếu key; URL không tới được → `/health` 503 | `npm test --workspace=user-svc` (tương tự `conversation-svc`, `media-svc`, `api-gateway`) | 2 / 2 / 2 / 18 passed |
| 6.3 | Python: thiếu key, sai kiểu, chuỗi rỗng (T080) | `uv run pytest` | 23 passed |
| 6.4 | `.env.example` khớp mọi schema + `compose.yml` (T081) | `npm run test:scripts` | 14 pass (11 doctor + 3 env) |
| 6.5 | Stack vẫn chạy với settings hợp lệ | `docker compose -f compose.yml up -d --build --wait` → `npm run smoke:compose` | 12 container OK, "Compose smoke test passed"; `/api/health` `healthy` |
| 6.6 | Container dừng ngay khi config sai (T082, FR-010, SC-005) | `npm run smoke:config` | 4 dòng ✓ (user-svc `USER_DB_URL=`, api-gateway `GATEWAY_PORT=abc`, conversation-svc `MINIO_ENDPOINT=not-a-url`, pronunciation-svc `RABBITMQ_URL=`), mỗi cái exit 1 trong ~1–2 s |
| 6.7 | Quickstart bước 6 | `docker compose -f compose.yml run --rm --no-deps -e USER_DB_URL= user-svc` | đúng một dòng `{"level":"fatal","service":"user-svc","msg":"Invalid configuration for user-svc (see .env.example): USER_DB_URL is required but not set",…}`, exit 1 |
| 6.8 | Nhiều key sai cùng lúc | `docker compose -f compose.yml run --rm --no-deps -e USER_DB_URL= -e RABBITMQ_URL=nope user-svc` | một dòng nêu cả `USER_DB_URL` và `RABBITMQ_URL` |
| 6.9 | Python cũng vậy | `docker compose -f compose.yml run --rm --no-deps -e RABBITMQ_URL=http://x:1 pronunciation-svc` | `RABBITMQ_URL is invalid: URL scheme should be 'amqp' or 'amqps'`, exit 1 |
| 6.10 | Chế độ dev vẫn chạy (uvicorn `--factory`) | `docker compose up -d --build --wait` → `npm run smoke:compose` → `docker compose down` | 11 container healthy, smoke pass |

**Checkpoint:** bỏ bất kỳ key bắt buộc nào thì service đó dừng với thông báo nêu đúng key.
Đã chạy ngày 2026-12-03: pass (6.5–6.10).

**Ghi chú:** chữ trong thông báo URL đổi thành "must be a URL starting with amqp:// or amqps://"
sau lần chạy Docker cuối — đã kiểm bằng unit test (6.1), chưa rebuild image để xem lại trên
container. `npm run dev:local` chưa chạy lại với `.env` mới.

---

## Phase 7 — US5: contract dùng chung TS ↔ Python ✅

> Làm **không có Docker** (theo yêu cầu): mọi kiểm tra dưới đây chạy trên máy, trừ 7.9.

**Đã làm:**
- `@echo-lingo/contracts` có thêm: envelope event (strict), 3 event của SD-08 (`session.ended`,
  `session.report_ready`, `pronunciation.assessed`), tên + payload socket SD-10, `VideoResult`,
  `ImageResult`, `CefrLevel`, `ConversationMode`.
- Bộ file mẫu dùng chung `packages/contracts/fixtures/events/` (3 hợp lệ, 11 không hợp lệ): Vitest
  và pytest (pydantic + JSON Schema) cùng kiểm tra.
- `npm run contracts:gen`: xuất JSON Schema (`schemas/`, không commit) và sinh type TS từ OpenAPI
  của speech-svc, pronunciation-svc (`generated/`, có commit) — không cần chạy server.
- Publish/consume event: Nest `@echo-lingo/nest-common/messaging` (`EventPublisher`,
  `@EventSubscriber` → lỗi thì vào `english.events.dead`, `handleOnce` chống xử lý trùng),
  Python `py_common.messaging.EventPublisher`. Chưa service nào dùng (bắt đầu từ feature 003).

**Test những gì → cách test → kết quả mong đợi**

| # | Kiểm tra gì (yêu cầu) | Lệnh | Mong đợi |
|---|---|---|---|
| 7.1 | Sinh JSON Schema + type OpenAPI (T098, T100) | `npm run contracts:gen` | in 7 file `schemas/…` và `generated/speech-svc.ts`, `generated/pronunciation-svc.ts` |
| 7.2 | Fixture TS: hợp lệ thì parse, `invalid/` thì bị từ chối (T091) | `npm test --workspace=@echo-lingo/contracts` | 27 passed |
| 7.3 | Cùng fixture bên Python, cả pydantic và JSON Schema (T092) | `uv run pytest packages/py-common/tests/test_contract_fixtures.py` | 29 passed (không có skipped — nếu thấy skipped thì chạy 7.1 trước) |
| 7.4 | Publisher Python: envelope hợp lệ, có `x-request-id`, từ chối payload sai (T103) | `uv run pytest packages/py-common/tests/test_messaging.py` | 2 passed |
| 7.5 | Publisher/subscriber Nest: queue có DLX, sai envelope → ném lỗi, `handleOnce` (T101, T102) | `npm test --workspace=@echo-lingo/nest-common` | 65 passed |
| 7.6 | **Checkpoint**: đổi tên 1 field trong fixture → cả hai bên fail | sửa `"turnCount"` thành `"turns"` trong `packages/contracts/fixtures/events/session.ended.json`, chạy 7.2 và 7.3, rồi `git checkout -- packages/contracts/fixtures` | Vitest: 1 failed; pytest: 2 failed (pydantic + JSON Schema); sau khi trả lại: pass hết |
| 7.7 | Service không dùng messaging thì không nạp RabbitMQ client | `node -e "require('@echo-lingo/nest-common'); console.log(Object.keys(require.cache).some(k => k.includes('amqp-connection-manager')))"` | `false` |
| 7.8 | Toàn bộ test còn lại không bị ảnh hưởng | `npm test`; `uv run pytest`; `npm run lint`; `npm run typecheck` | gateway 18, mỗi service 2, scripts 14, Python 54 passed; lint/typecheck sạch |
| 7.9 | Integration: publish → consumer từ chối → nằm trong `english.events.dead` (T093) | (cần Docker + mở cổng 5672) `$env:RABBITMQ_TEST_URL="amqp://echo:<mật khẩu>@localhost:5672"; npm run test:int --workspace=@echo-lingo/nest-common` | 1 passed (không có URL thì 1 skipped) |

**Checkpoint:** đổi tên một field trong một fixture làm fail cả test TypeScript lẫn Python.
Đã chạy ngày 2026-12-03: pass (7.1–7.8).

**Chưa kiểm tra (vì không mở Docker):** 7.9 (integration RabbitMQ) chưa chạy; chưa rebuild image
Docker — `py-common` thêm `aio-pika`, `nest-common` thêm `@golevelup/nestjs-rabbitmq`, cần
`docker compose up -d --build --wait` + `npm run smoke:compose` lần tới mở Docker.
→ **Đã kiểm ở phase 8 (CI job `docker`, 2026-12-04):** build lại mọi image, stack healthy,
smoke test và 7.9 đều pass.

---

## Phase 8 — US6: CI GitHub + git hooks ✅

**Đã làm:**
- Git hook (cài tự động khi `npm install`): `pre-commit` chặn commit có secret (secretlint) và
  tự sửa lint/format các file được stage (eslint, prettier, ruff); `commit-msg` chặn message
  không theo Conventional Commits (commitlint, vẫn nhận định dạng commit của từng phase).
- GitHub Actions `.github/workflows/ci.yml`: 5 job `node`, `python`, `contracts`, `docker`,
  `secrets` chạy ở mọi push/PR; push mới trên cùng branch huỷ lần chạy cũ.
- Job `docker` build mọi image, chạy stack, smoke test, kiểm tra config sai và chạy integration
  RabbitMQ (T093) — thay cho việc phải mở Docker Desktop ở máy.
- Tài liệu `docs/quality-gates.md`; link CI trong README.

**Test những gì → cách test → kết quả mong đợi**

| # | Kiểm tra gì (yêu cầu) | Lệnh | Mong đợi |
|---|---|---|---|
| 8.1 | Hook chặn secret + message sai, nhận message đúng (T104, FR-016) | `npm run test:scripts` | 18 pass (4 test hook) |
| 8.2 | Commit message sai bị từ chối (quickstart bước 10) | `git commit --allow-empty -m "bad message"` | `subject may not be empty` / `type may not be empty`, không tạo commit |
| 8.3 | Không có secret trong repo đang track | `npx secretlint "**/*"` | không có lỗi (ngoài `note/` nếu bạn còn giữ ví dụ connection string) |
| 8.4 | CI chạy đủ 5 job và xanh < 15 phút (T108, T109, SC-006) | mở https://github.com/ThienNguyen1992/echo-lingo/actions/runs/47330802561 | 5 job xanh, tổng 2 phút 44 giây (node 1m41, python 10s, contracts 34s, docker 2m41, secrets 6s) |
| 8.5 | Integration RabbitMQ: publish → consumer từ chối → `english.events.dead` (T093) | trong CI job `docker`, bước "RabbitMQ round trip" | success |
| 8.6 | Một test hỏng làm job đỏ (checkpoint) | đã thấy thật: bản đầu của integration test thiếu `CorrelationModule` → job `docker` đỏ, lỗi hiện ở mục Annotations | job đỏ, các job khác vẫn xanh |

**Checkpoint:** một test hỏng ở bất kỳ thành phần nào làm job CI của nó đỏ; commit message sai bị
từ chối. Đã chạy ngày 2026-12-04: pass.

**Ghi chú:** CI đã tìm ra một lỗi thật ở integration test (thiếu `CorrelationModule`, khiến lần
chạy đầu treo tới hết giờ); đã sửa và gộp vào commit của phase (force-push với sự đồng ý của
bạn: `5176e54` → `2f08d29` → `462da18`). Xem log chi tiết trên GitHub cần đăng nhập; khi bước
RabbitMQ lỗi, phần cuối output hiện ở mục Annotations (xem được không cần đăng nhập).

---

## Phase 9 — Polish (+ Phase 10 Convergence) 🟡 còn 3 task cần Docker

> Commit không mở Docker (theo lựa chọn của bạn). Xong: T110–T112, T114, T117–T120. Còn mở:
> T113, T115, T116 (xem bảng cuối mục).

**Đã làm:**
- Tài liệu: `docs/architecture.md` (sơ đồ thành phần, cổng, mạng, routing, event, cấu hình),
  `docs/patterns.md` (Facade, Decorator), `docs/adr/0000-template.md`,
  `docs/adr/0001-local-dev-without-docker.md` (lý do có `npm run dev:local`).
- Coverage ≥ 70 % thành luật: `npm run test:coverage --workspace=@echo-lingo/nest-common` và
  pytest `--cov-fail-under=70` cho py-common, chạy trong CI.
- `/speckit-converge` lần 1 tìm 4 gap → Phase 10 (T117–T120), đã làm hết:
  - web dừng ngay nếu thiếu/sai `NEXT_PUBLIC_API_URL` (lúc build và lúc start);
  - container web in log JSON (`service: web`) qua `apps/web/scripts/start.mjs`;
  - speech-svc có test settings; ADR cho `dev:local`.

**Test những gì → cách test → kết quả mong đợi**

| # | Kiểm tra gì (yêu cầu) | Lệnh | Mong đợi |
|---|---|---|---|
| 9.1 | Coverage nest-common ≥ 70 % (T114) | `npm run test:coverage --workspace=@echo-lingo/nest-common` | 68 passed; Lines 95.79 %, Branches 73.36 % |
| 9.2 | Coverage py-common ≥ 70 % (T114) | `npm run contracts:gen; uv run pytest packages/py-common --cov=py_common --cov-fail-under=70` | "Required test coverage of 70% reached. Total coverage: 95.68%" |
| 9.3 | Web dừng khi thiếu gateway URL (T117, FR-010) | `$env:NEXT_PUBLIC_API_URL=""; npx next typegen` (trong `apps/web`), rồi `Remove-Item Env:NEXT_PUBLIC_API_URL` | exit 1, "NEXT_PUBLIC_API_URL is required but not set" |
| 9.4 | Log web là JSON (T118, FR-007) | `npm test --workspace=web`; `npm run build --workspace=web` rồi `$env:PORT=3155; node apps/web/scripts/start.mjs` | 3 pass; mỗi dòng `{"time":…,"level":"info","service":"web","msg":"✓ Ready in …"}` |
| 9.5 | Settings speech-svc (T119) | `uv run pytest apps/speech-svc` | 5 passed |
| 9.6 | Toàn bộ chạy trong CI (5 job) | mở https://github.com/ThienNguyen1992/echo-lingo/actions/runs/47334218403 | 5 job xanh; có bước "Coverage of nest-common/py-common ≥ 70 %", "Start the platform", "RabbitMQ round trip" success |
| 9.7 | Tài liệu đọc được | mở `docs/architecture.md` trên GitHub | sơ đồ mermaid hiển thị |

**Checkpoint:** đạt. Ngày 2026-12-04: 9.1–9.6 pass. Ngày 2026-12-11: chạy hết quickstart trên stack Docker trong WSL (bảng dưới) và `/speckit-converge` báo Converged.

**CI bắt được lỗi thật lần nữa:** bản đầu (`b573eec`) để phần validate web trong `src/`, mà
image runtime xoá `src/` → container web không khởi động (job `docker` đỏ ở "Start the
platform"). Đã chuyển sang `apps/web/env.config.ts`, kiểm bằng cách mô phỏng thư mục image, rồi
force-push `d2002ea` (bạn đồng ý).

**Đã làm thêm 2026-12-11 (T113, T115, T116)** — chạy bằng Docker Engine trong WSL Ubuntu, engine STT/TTS giả
(`STT_ENGINE=fake TTS_ENGINE=fake`, không tải model). Cần user `ad` thuộc group `docker`, và giữ một phiên
WSL mở (máy ảo WSL tự tắt khi rảnh, container bị khởi động lại).

| # | Kiểm tra gì | Lệnh (PowerShell, trong WSL: thêm `wsl -d Ubuntu --` trước `docker`) | Kết quả đã thấy |
|---|---|---|---|
| 9.8 | Một lệnh bật cả hệ thống (US1, SC-001) | `docker compose up -d --wait` | 11 container `healthy`; chỉ 3000 và 4000 được publish; bật lại sau `down` mất 26 giây |
| 9.9 | Cổng nội bộ không vào được (FR-003) | `curl.exe -s -o NUL -w "%{http_code}" http://localhost:4001/health` (cũng 9000, 5432) | `000` |
| 9.10 | Health gộp (US2, SC-002/003) | `curl.exe -s http://localhost:4000/api/health`; `docker compose stop media-svc` | `healthy`, 6 component `up`, 79 ms; dừng media-svc → `degraded` 85 ms, bật lại → `healthy` sau 2–4 s |
| 9.11 | Trace request id trên 3 đường (SC-004) | `curl.exe -H "x-request-id: demo-trace-0001" …/api/health`; 404 qua proxy có Bearer; 429 | `/api/health`: log từ cả 6 service; 404: api-gateway + media-svc; 429: api-gateway (không tới service) |
| 9.12 | Lỗi thống nhất (FR-009) | `curl.exe -s http://localhost:4000/nope` | `404 {"code":"NOT_FOUND",…,"requestId"}`; `/api/media/…` không token → `401 UNAUTHENTICATED` |
| 9.13 | Fail-fast (US4) | `docker compose -f compose.yml run --rm --no-deps -e USER_DB_URL= user-svc` | 1 dòng `fatal` nêu `USER_DB_URL`, exit 1 (cũng `GATEWAY_PORT=abc`) |
| 9.14 | Rate limit (FR-013) | 120 lần `curl.exe …/api/health` | 100 lần `200`, rồi `429` kèm `retry-after` |
| 9.15 | Broker và storage (FR-019/020) | `docker compose exec rabbitmq rabbitmqctl list_exchanges name type`; `mc ilm rule ls` | `english.events`, `english.events.dlx`; rule `expire-after-30-days` |
| 9.16 | Ảnh cho báo cáo (T115) | mở `docs/report/figures/001-*.png` | 5 ảnh: status healthy/degraded, compose ps, rabbitmq, CI run #5 |
| 9.17 | Converge (T116) | `/speckit-converge` (feature 001) | Converged, không thêm task |

**Chỗ quickstart lệch (đã sửa trong `specs/…/quickstart.md`, không nằm trong git):** §5 (từ feature 002, `/api/*` cần token nên trả 401),
§6 (dùng `-f compose.yml`; chế độ dev giữ container sống; hai chế độ dùng chung tên image nên sau đó build lại `--build user-svc api-gateway`),
§9 (`minio-init` chạy một lần nên dùng `run`, không dùng `exec`).

**Chưa đo / ghi nhận:** SC-001 lần đầu với model thật (đã dùng engine giả). Trang `/status` hiện "không kết nối được gateway" khi gateway trả 429
(chưa sửa). Chưa commit: ảnh và file này cần đi cùng commit tiếp theo (hoặc amend phase 9 + force-push nếu bạn muốn).

## Thêm sau — test có database riêng (2026-12-30) ✅

Nhánh `final`.

- `npm run test:int` tạo mới `user_db_test` và `conversation_db_test` trong PostgreSQL cổng 5434, áp migration rồi chạy test của
  `user-svc` và `conversation-svc`. Trước đây test chạy trên database của app và để lại 236 tài khoản giả.
- `jest.int.config.cjs` của hai dịch vụ từ chối database không có đuôi `_test` (trừ CI). Các lệnh cũ trong thư mục này trỏ
  `USER_DB_TEST_URL` / `CONVERSATION_DB_TEST_URL` vào `.env` vì vậy không còn chạy được: dùng lệnh trên.
- Script `measure-*`, `smoke-*`, `eval-*` tự xoá tài khoản thử khi kết thúc (`scripts/test-accounts.mjs`), kể cả khi lỗi hoặc bấm Ctrl+C.
  Tối đa khoảng 10 tài khoản mỗi lần, vì gateway chỉ cho xoá 5 cái một phút.

| # | Kiểm tra gì | Lệnh | Mong đợi |
|---|---|---|---|
| T.1 | Test trên PostgreSQL thật | `npm.cmd run test:int` | `user-svc` 26 pass, `conversation-svc` 104 pass; database của app không đổi |
| T.2 | Script tự dọn | `node --test scripts/test-accounts.test.mjs` | 6 pass |

# 014 · weakness-practice (luyện điểm yếu)

> Spec: `specs/014-weakness-practice/` (spec, plan, research, data-model, contracts, quickstart, tasks; thư mục `specs/` không nằm trong git) · Backlog: `tasks/14-stretch.md`
> Mục tiêu: tổng hợp các lỗi lặp lại qua nhiều buổi gần đây thành danh sách "điểm yếu" kèm dẫn chứng nguyên văn và xu hướng, rồi đề xuất buổi luyện tập trung theo các điểm yếu đó.
> Thuộc nhóm nâng cao (*Could*), xây dựng trên 005, 008, 010, 011, 012, 013 và 015.
> Trạng thái: 🟡 specify ✅ clarify ✅ (2 câu) plan ✅ tasks ✅ analyze ✅ (34 task, 4 phase; T033–T034 là việc của chủ dự án) · implement: phase 1–2 đã commit, chưa push.

## Các phase

| Phase | Nội dung | Task | Branch | Commit | Trạng thái |
|---|---|---:|---|---|---|
| 01 | Hợp đồng, migration, bộ tính điểm yếu | T001–T006 | `feature-14-weakness-practice-phase-01-contracts-calculator` | `2f8695d` | 🟡 đã commit, chưa push |
| 02 | API danh sách, gateway, trang Điểm yếu, thẻ dashboard | T007–T013 | `feature-14-weakness-practice-phase-02-weaknesses-page` | `PHASE2HASH` | 🟡 đã commit, chưa push |
| 03 | Generator, prompt v15, preview và start | T014–T022 | — | — | ⚪ chưa làm |
| 04 | Web preview, báo cáo, riêng tư, tài liệu, gates | T023–T032 | — | — | ⚪ chưa làm |

## Hướng dẫn test phase 1

Phase 1 chưa có endpoint API, chưa có giao diện web và chưa gọi model: chỉ có hợp đồng dùng chung, cột `sessions.weakness_focus`, hàm thuần `calculateWeaknesses` và `WeaknessHistoryRepository`.

1. **Hợp đồng dùng chung (`packages/contracts/src/weakness.ts`, T001–T002)**:
   - `WEAKNESS_LIMITS` (`5 / 3 / 2 / 5 / 5`), `WeaknessKey` (khoá trần: 13 `MistakeCategory` trừ `other` cộng `'pronunciation'`), `WeaknessListKey` (`cat:<category>` hoặc `pron:<từ>`, từ chối `other`), `WEAKNESS_NAMES_VI`, `WEAKNESS_HINTS_VI`, `WeaknessProfile`, `PracticePreview`, `StartWeaknessPracticeRequest` (strict), `WeaknessPracticeReport`.
   - `CONVERSATION_ERROR_CODES` thêm `NO_WEAKNESS`; `ReadySessionReport` / `SessionReportResponse` thêm trường tuỳ chọn `weaknessPractice` (payload cũ thiếu trường này vẫn parse bình thường).
   - Chạy `npm.cmd run test --workspace=@echo-lingo/contracts` → **16 file, 270 test đạt** (`weakness.test.ts`: 9, `report.test.ts`: 14, `conversation.test.ts`: 11).
2. **Migration `0013_weakness_focus` & `SessionRecord` (T003)**:
   - `apps/conversation-svc/prisma/migrations/0013_weakness_focus/migration.sql` thêm cột `sessions.weakness_focus jsonb` kèm CHECK chỉ cho phép `NULL` hoặc mảng JSON có 1–2 phần tử (`sessions_weakness_focus_check`).
   - Áp migration lên PostgreSQL cổng 5432 và chạy test ràng buộc DB:
     ```powershell
     cd apps/conversation-svc
     npm.cmd run db:migrate:local
     $env:CONVERSATION_DB_TEST_URL = ((Get-Content ../../.env | Where-Object { $_ -like 'CONVERSATION_DB_URL=*' } | Select-Object -First 1) -split '=', 2)[1]
     npm.cmd run test:int -- weakness-focus
     Remove-Item Env:CONVERSATION_DB_TEST_URL
     ```
   - Kết quả mong đợi: **2/2 đạt** (mặc định `null`, nhận mảng `1` và `2` phần tử, từ chối mảng `0` phần tử, `3` phần tử và JSON không phải mảng). `migration.spec.ts` kiểm khớp schema từ `0001_init` đến `0013_weakness_focus`.
3. **Hàm thuần `calculateWeaknesses` (T004–T005)**:
   - Chạy `npm.cmd run test --workspace=conversation-svc -- weakness` → **2 suite, 15 test đạt** (`weakness-calculator.spec.ts`: 14, `weakness-history.fake.spec.ts`: 1):
     - Cửa sổ 30 ngày, tối đa 20 buổi mới nhất; `< 3` buổi trả `status: 'not_enough'` kèm `needed = 3 - historySize`.
     - Kịch bản SC-001 (5 buổi, `tense` ở 4 buổi, `article` ở 1 buổi): liệt kê `cat:tense` đứng đầu (`4` / `5` buổi), không có `article`, dẫn chứng giữ nguyên văn bản đã lưu.
     - Đủ điều kiện khi xuất hiện ở `≥ 3` buổi hoặc ở cả `2` buổi mới nhất; `other` luôn bị loại; nhiều lỗi cùng loại trong 1 buổi tính 1 buổi khi xét điều kiện/sắp xếp nhưng cộng đủ vào xu hướng.
     - Xu hướng (`better` / `worse` / `same`): so sánh trung bình lỗi/buổi của 3 buổi mới nhất với phần còn lại (chênh `≥ 1`, dưới 4 buổi luôn `same`).
     - `improved`: các điểm yếu đủ điều kiện ở phần sau 5 buổi mới nhất và vắng mặt trong 5 buổi mới nhất rời khỏi `weaknesses` sang `improved` (tối đa 3, `< 6` buổi luôn rỗng); quay lại `3` buổi thì thành điểm yếu trở lại.
     - Nửa lỗi phát âm (`pron:<từ>`) xây dựng và kiểm thử bằng dữ liệu giả (hiện chưa có nguồn sinh trong hội thoại).
4. **Repository lịch sử điểm yếu (`WeaknessHistoryRepository`, T006)**:
   - Chạy `npm.cmd run test:int -- weakness-history` (cùng `CONVERSATION_DB_TEST_URL` ở trên) → **2/2 đạt**: chỉ trả các buổi `ended` có báo cáo `ready` trong 30 ngày gần nhất của đúng chủ sở hữu, tối đa 20 buổi mới nhất trước, hỗ trợ tham số `before`, bỏ qua báo cáo `short`/`unavailable`/`pending`, người học khác và lỗi phát âm đã gạt (`dismissed_at`).
5. **Kết quả các cổng đã chạy**:
   - `npm.cmd run build --workspace=@echo-lingo/contracts` & `npm.cmd run typecheck`: **0 lỗi** trên mọi workspace.
   - `npx.cmd eslint .`: **0 lỗi, 32 cảnh báo** (đúng baseline feature 009).
   - `npx.cmd prettier --check apps packages scripts docs .github compose.yml note/progress` & `npx.cmd secretlint "note/**/*"`: đạt sạch.
   - `packages/contracts`: **16 file, 270 test đạt**.
   - `apps/conversation-svc`: **122 suite, 1212 test đạt** (7 snapshot).
   - `apps/api-gateway`: **31 suite, 156 test đạt**.
   - `apps/conversation-svc` (`test:int -- weakness`): **2 suite, 4 test đạt**.
6. **Chưa chạy / ngoài phạm vi phase 1**:
   - Chưa có endpoint REST (`/api/weaknesses/*`), giao diện web hay gọi LLM (phase 2–4).
   - Chưa chạy lại các suite `web`, `user-svc`, `speech-svc`, `pronunciation-svc`, `py-common`, Playwright hay Docker stack do phase 1 chỉ đụng `packages/contracts` và `apps/conversation-svc`.

## Hướng dẫn test phase 2

Phase 2 thêm `GET /api/weaknesses`, trang **Điểm yếu** và thẻ "Điểm yếu" trên dashboard. Chưa có nút luyện tập, preview hay gọi model (phase 3–4).

1. **API (T007–T008)**: `WeaknessPracticeService.list` đọc lịch sử của đúng chủ sở hữu, gọi hàm thuần `calculateWeaknesses`, không có model nào được tiêm vào; log chỉ có số đếm (`weaknesses=1 improved=0 history=5`).
   - `npm.cmd run test --workspace=conversation-svc -- weakness` → kiểm SC-001 (thì ở 4/5 buổi, mạo từ 1 buổi không được liệt kê), trạng thái trống `needed = 1`, hai người học không thấy dữ liệu của nhau, buổi cũ hơn 30 ngày bị bỏ, 401 khi thiếu người học, `cache-control: no-store`, log không chứa câu của người học.
   - Điểm cần nhớ: repository Prisma được gắn trong `PersistenceModule` (như các repository khác), test dùng bản in-memory qua `createTestApp` (`t.weaknessHistory.replace(...)`).
2. **Gateway (T009)**: `/api/weaknesses/*` → conversation-svc `/weaknesses/*`; `npm.cmd run test --workspace=api-gateway` → có test `weaknesses-route.e2e-spec.ts` (401 khi chưa đăng nhập; id người học lấy từ token, không phải header giả).
3. **Web (T010–T012)**: `npm.cmd run test --workspace=web` (có thêm `src/lib/weakness/copy.test.mjs`); trang `/weaknesses` hiện tên điểm yếu, "4 trong 5 buổi", xu hướng, 1–2 câu của chính bạn kèm câu đã sửa, dòng "Đã cải thiện"; trạng thái trống nói còn thiếu bao nhiêu buổi và có nút "Bắt đầu luyện nói". Thẻ "Điểm yếu" trên dashboard luôn hiện, kể cả khi chưa có lịch sử hoặc API lỗi.
4. **Playwright (T013)**: `cd apps/web; npx.cmd playwright test e2e/weakness.spec.ts --workers=1` → 3 đạt (trạng thái trống từ dashboard, danh sách thì 4/5 + dòng đã cải thiện, thẻ vẫn còn khi API lỗi). Chạy thêm `dashboard.spec.ts` và `review.spec.ts` để chắc dashboard không hỏng.
5. **Thử tay**: cần người học có ít nhất 3 buổi đã kết thúc có báo cáo `ready`; mở `/dashboard` → bấm "Xem điểm yếu".
6. **Cổng đã chạy**: typecheck 0 lỗi; eslint 0 lỗi / 32 cảnh báo; prettier, secretlint sạch; contracts 270; conversation-svc 125 suite / 1228 test (+ `test:int` 80 đạt / 3 bỏ qua); api-gateway 158; web `npm test` 345; Playwright (weakness, dashboard, review) 8 đạt / 9 bỏ qua (figure).
7. **Chưa làm**: nút "Luyện điểm yếu", preview, start (phase 3–4); chưa chạy user-svc, speech-svc, pronunciation-svc, py-common.

# 014 · weakness-practice (luyện điểm yếu)

> Spec: `specs/014-weakness-practice/` (spec, plan, research, data-model, contracts, quickstart, tasks; thư mục `specs/` không nằm trong git) · Backlog: `tasks/14-stretch.md`
> Mục tiêu: tổng hợp các lỗi lặp lại qua nhiều buổi gần đây thành danh sách "điểm yếu" kèm dẫn chứng nguyên văn và xu hướng, rồi đề xuất buổi luyện tập trung theo các điểm yếu đó.
> Thuộc nhóm nâng cao (*Could*), xây dựng trên 005, 008, 010, 011, 012, 013 và 015.
> Trạng thái: 🟡 specify ✅ clarify ✅ (2 câu) plan ✅ tasks ✅ analyze ✅ (34 task, 4 phase; T033–T034 là việc của chủ dự án) · implement: cả 4 phase đã push 2026-12-22; còn T033–T034 của chủ dự án.

## Các phase

| Phase | Nội dung | Task | Branch | Commit | Trạng thái |
|---|---|---:|---|---|---|
| 01 | Hợp đồng, migration, bộ tính điểm yếu | T001–T006 | `feature-14-weakness-practice-phase-01-contracts-calculator` | `2f8695d` | 🟡 đã push 2026-12-22 |
| 02 | API danh sách, gateway, trang Điểm yếu, thẻ dashboard | T007–T013 | `feature-14-weakness-practice-phase-02-weaknesses-page` | `c83b0aa` | 🟡 đã push 2026-12-22 |
| 03 | Generator, prompt v15, preview và start | T014–T022 | `feature-14-weakness-practice-phase-03-practice-server` | `8405ab2` | 🟡 đã push 2026-12-22 |
| 04 | Web preview, báo cáo, riêng tư, tài liệu, gates | T023–T032 | `feature-14-weakness-practice-phase-04-web-report-gates` | `8b610a1` | 🟡 đã push 2026-12-22 |

Sửa CI cho cả chồng nhánh: nhánh `fix-ci-unstable-tests`, 2 commit trên phase 4. Commit 1 (`accc9bf`) đã push 2026-12-22: job `node` xanh, job `docker` dừng ở smoke hội thoại vì hai test tích hợp để lại sự kiện giả trong outbox. Commit 2 (`bef683a`, đã push 2026-12-22, CI xanh cả 5 job) dọn sự kiện giả, sửa lỗi 500 của media-svc khi Redis vừa khởi động, sửa `smoke-images.mjs` và nâng giới hạn request cho CI; 13 script smoke đạt trên stack tạm ở máy (service chạy ngoài Docker).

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

## Hướng dẫn test phase 3

Phase 3 thêm phần server của buổi luyện: `GET /api/weaknesses/practice/preview` và `POST /api/weaknesses/practice`. Chưa có màn hình web (phase 4), nên thử qua API hoặc test tự động.

1. **Che dữ liệu liên hệ và prompt v15 (T014–T016)**: `redactContactData` thay email và số điện thoại bằng `[removed]`; `prompts/topic-weakness.v15.md` (`PROMPT_VERSION = 15`); `TopicGenerator.generateForWeakness` chỉ đưa tên điểm yếu cố định ra ngoài khối dữ liệu, câu của người học luôn nằm trong khối `"""`; `ensureReviewWords` bảo đảm mọi từ ôn là từ mục tiêu (6–10 từ).
   - `npm.cmd run test --workspace=conversation-svc -- topic-generator contact-data prompt-builder`.
   - `quoteData` được sửa: chuỗi từ 5 dấu nháy kép liền nhau trước đây có thể để lọt `"""` ra khỏi khối dữ liệu.
2. **Từ ôn, lưu topic, đánh dấu phiên (T017–T019)**: `ReviewWordsClient` chỉ gửi `GET /review/queue` sang user-svc, lỗi thì bỏ phần từ ôn; `TopicsService.saveGenerated`; `SessionsService.create(..., { weaknessFocus })` và `findRecentPractice`.
   - `npm.cmd run test --workspace=conversation-svc -- review-words weakness-session`; DB thật: `npm.cmd run test:int -- weakness` (cần `CONVERSATION_DB_TEST_URL`, xem phase 1) → 5 đạt.
   - Chỉ lấy từ ôn dùng được làm từ mục tiêu (1–3 từ tiếng Anh), để màn hình xem trước không hứa từ mà buổi luyện không có.
3. **Preview và start (T020–T022)**:
   - `npm.cmd run test --workspace=conversation-svc -- weakness` → kiểm: preview không tạo gì và không gọi model; bấm hai lần chỉ ra một topic và một phiên; gọi lại trong 60 giây trả 200 với phiên cũ; hết lượt (429), bị từ chối (422), model lỗi (503) đều không để lại topic hay phiên; tạo phiên lỗi thì topic bị xoá.
   - Gateway chờ `POST /api/weaknesses/practice` tối đa 45 giây (mặc định 10 giây sẽ trả 504 trong khi phiên vẫn được tạo): `npm.cmd run test --workspace=api-gateway -- proxy`.
4. **Thử tay** (cần người học có ít nhất 3 buổi có báo cáo `ready` và một điểm yếu; `$token` là access token):
   ```powershell
   Invoke-RestMethod http://localhost:4000/api/weaknesses/practice/preview -Headers @{ Authorization = "Bearer $token" }
   Invoke-RestMethod http://localhost:4000/api/weaknesses/practice -Method Post -ContentType application/json -Body '{"lengthMin":5}' -Headers @{ Authorization = "Bearer $token" }
   ```
   Mong đợi: lệnh đầu trả `canStart = true` và 1–2 trọng tâm; lệnh sau trả phiên `mode = custom` có câu mở đầu, topic mới nằm trong "Chủ đề của tôi" với dòng "Luyện điểm yếu: …".
5. **Cổng đã chạy**: typecheck 0 lỗi; eslint 0 lỗi / 32 cảnh báo; prettier, secretlint sạch; contracts 270; conversation-svc 128 suite / 1279 test (+ `test:int` 81 đạt / 3 bỏ qua); api-gateway 166; user-svc 212; web `npm test` 345.
6. **Lưu ý**: ở một lần chạy `test:int`, test cũ `topic-repository` ("newest first") fail một lần rồi đạt ở các lần chạy lại; nhiều khả năng do hai topic được tạo trong cùng một mili giây.
7. **Chưa làm / chưa kiểm**: chất lượng chủ đề với Gemini thật và SC-006 (20 lượt với model thật) chưa chạy; màn hình preview, nút trong báo cáo và khối `weaknessPractice` là phase 4; speech-svc, pronunciation-svc, py-common và Playwright không chạy lại vì không đụng tới.

## Hướng dẫn test phase 4

Phase 4 hoàn thiện vòng luyện trên web: nút **Luyện điểm yếu**, trang xem trước, và khối **Điểm yếu đã luyện** trong báo cáo.

1. **Khối trong báo cáo (T023)**: `weakness-practice-report.ts` đếm số lỗi còn lại của từng trọng tâm từ các lỗi đã lưu trong báo cáo, không gọi model; `0` vẫn được ghi là 0. "Đã cải thiện" khi số lỗi thấp hơn trung bình mỗi buổi của các buổi **trước** buổi luyện (30 ngày, tối đa 20 buổi).
   - `npm.cmd run test --workspace=conversation-svc -- weakness-practice-report` → 7 đạt.
   - Buổi thường không có khối này. Buổi luyện quá ngắn (báo cáo `short`) cũng không có, vì lỗi của buổi đó chưa được phân tích nên số 0 sẽ gây hiểu nhầm.
2. **Web (T024–T026)**: trang `/weaknesses/practice` hiện trọng tâm kèm gợi ý, từ ôn, câu phát âm (mở trang Phát âm), nút **Bắt đầu** và **Để sau**. Hết lượt, bị từ chối hay model lỗi thì dùng lại câu tiếng Việt của màn hình tạo chủ đề và giữ nguyên trang.
   - `npm.cmd run test --workspace=web` → 348 đạt.
3. **Playwright (T027)**: `cd apps/web; npx.cmd playwright test e2e/weakness.spec.ts --workers=1` → 9 đạt, 1 bỏ qua (hình): "Để sau" không gửi yêu cầu tạo nào, bấm đúp chỉ gửi một yêu cầu, hết lượt và model lỗi vẫn giữ trang và thử lại được, báo cáo buổi luyện có số 0, báo cáo thường không có khối.
4. **Riêng tư và xoá tài khoản (T028)**: `npm.cmd run test --workspace=conversation-svc -- weakness-privacy` → 3 đạt: log không có câu của người học, từ ôn hay id người học; model chỉ nhận văn bản; xoá tài khoản thì phiên luyện và chủ đề luyện của người đó biến mất, của người khác còn nguyên.
5. **Hình cho báo cáo môn học (T030)**: `014-weaknesses.png`, `014-preview.png`, `014-report-block.png` trong `docs/report/figures/`; chụp lại bằng `$env:CAPTURE_FIGURES = '1'` rồi `npx.cmd playwright test e2e/weakness.spec.ts --workers=1 -g "figure"`.
6. **Thử tay** (chạy `npm.cmd run dev:local`, người học có ít nhất 3 buổi có báo cáo và một điểm yếu):
   - `/dashboard` → **Xem điểm yếu** → **Luyện điểm yếu** → **Để sau**: "Chủ đề của tôi" và "Lịch sử" không đổi.
   - Vào lại, bấm **Bắt đầu**: mở phòng nói với chủ đề mới; "Chủ đề của tôi" có thêm đúng một chủ đề.
   - Nói ít nhất 3 lượt, kết thúc, mở báo cáo: có **Điểm yếu đã luyện** và nút **Luyện điểm yếu** ở cuối.
7. **Cổng đã chạy**: typecheck 0 lỗi; eslint 0 lỗi / 32 cảnh báo; prettier, secretlint sạch; contracts 270; conversation-svc 130 suite / 1289 test (+ `test:int` 81 đạt / 3 bỏ qua); api-gateway 166; user-svc 212; web 348; Playwright (weakness, report, dashboard) 21 đạt / 9 bỏ qua (hình).
8. **Chưa kiểm**: Gemini thật (chất lượng chủ đề, SC-006), chạy tay trên stack thật, speech-svc, pronunciation-svc, py-common và các file Playwright khác. Mã nguồn và bảng của user-svc không đổi; phase 3 chỉ thêm một kiểm tra vào `review.e2e-spec.ts`.

## Nhật ký chạy quickstart (2026-12-22)

Trình duyệt Chromium trên trang thật (`next dev`), gateway và các service bản build, PostgreSQL, Redis, RabbitMQ và MinIO tạm trống, `LLM_PROVIDER=fake`. **10/10 kiểm tra đạt** sau khi sửa.

- Chưa đủ buổi thì hiện trạng thái trống; đủ rồi thì xếp đúng thứ tự, "4 trong 5 buổi" đứng đầu.
- **Để sau** không tạo gì. Bấm đúp và mở tab thứ hai chỉ tạo một chủ đề và một buổi. Hàng đợi ôn tập không đổi.
- Báo cáo buổi luyện có số 0 và "đã cải thiện".
- Model tắt: danh sách và trang xem trước vẫn mở, có câu báo rõ; hết lượt trong ngày cũng có câu báo.
- Người học khác nhận 404/409. Xoá tài khoản thì điểm yếu mất theo.

Lỗi đã sửa: một câu nói ở nhiều buổi bị hiện hai lần làm ví dụ; giờ mỗi câu chỉ hiện một lần. Trang `/weaknesses` cũng được thêm vào danh sách trang cần đăng nhập.

Chưa kiểm được bằng tay: §6.2 (câu ví dụ chứa e-mail hoặc câu lệnh) vì model giả không phản ứng với nội dung; phần này chỉ có unit test. Chất lượng chủ đề với Gemini thật là T033. T034 để mở vì còn phần xem lại và gộp nhánh.

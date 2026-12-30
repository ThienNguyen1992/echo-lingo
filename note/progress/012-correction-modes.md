# 012 · correction-modes

> Spec: `specs/012-correction-modes/` (gitignored) · Backlog: `note/FEATURES.md` mục 16, 17
> Mục tiêu: người học chọn 3 chế độ sửa lỗi (Fluency First, Balanced, Accuracy First); thẻ sửa lỗi 4 dòng; mọi lỗi được lưu theo buổi để feature 010 dùng; nút "Nói lại" chấm phát âm câu đã sửa.
> Phụ thuộc: 002 (hồ sơ), 003–005 (hội thoại, `StructuredLlm`), 008 (chấm phát âm). Phải xong trước 010.
> Xong khi: Balanced chỉ hiện thẻ cho lỗi đổi nghĩa hoặc lặp lại (tối đa 1/lượt); Fluency First không hiện thẻ nhưng lưu hết; Accuracy First hiện thẻ cho mọi lỗi (tối đa 3/lượt); chế độ được nhớ; đo độ chính xác sửa lỗi trên bộ 100 câu có đáp án.
> Trạng thái: 🟡 specify ✅ clarify ✅ (2 câu) plan ✅ tasks ✅ analyze ✅ · implement: phase 1–9 đã push; converge 2026-12-25 ra 7 việc (phase 10), đã sửa hết và kiểm lại; SC-001, SC-003 đạt bằng Gemini thật. Còn SC-009 (thử với người dùng).

## Các phase

72 task, 10 phase (`specs/012-correction-modes/tasks.md`). MVP = phase 1, 2, 3, 4.

| Phase | Nội dung | Task | Branch | Commit | Trạng thái |
|---|---|---:|---|---|---|
| 01 | Setup: contracts, biến môi trường, khung bộ câu có đáp án | T001–T004 | `feature-12-correction-modes-phase-01-setup` | `1d1076e` | 🟢 đã push |
| 02 | Nền: cột `correctionMode` (user-svc), bảng `mistakes`, bộ phân tích | T005–T014 | `feature-12-correction-modes-phase-02-foundational` | `e02fd51` | 🟢 đã push |
| 03 | US2: chọn và nhớ chế độ sửa lỗi (web, đọc chế độ mỗi lượt) | T015–T021 | `feature-12-correction-modes-phase-03-us2-choose-mode` | `2d660af` | 🟢 đã push |
| 04 | US1: thẻ sửa lỗi chế độ Cân bằng (policy, hai bước, sự kiện, web) | T022–T034 | `feature-12-correction-modes-phase-04-us1-balanced-card` | `f14792c` | 🟢 đã push |
| 05 | US3: Ưu tiên trôi chảy (không thẻ, lưu mọi lỗi) | T035–T038 | `feature-12-correction-modes-phase-05-us3-fluency` | `da8d625` | 🟢 đã push |
| 06 | US5: danh sách lỗi của buổi và "Đây không phải lỗi" | T039–T044 | `feature-12-correction-modes-phase-06-us5-saved-list` | `715517a` | 🟢 đã push |
| 07 | US4: Ưu tiên chính xác (tối đa 3 thẻ, dòng "còn N lỗi đã lưu") | T045–T048 | `feature-12-correction-modes-phase-07-us4-accuracy` | `1b09fa7` | 🟢 đã push |
| 08 | US6: "Nói lại" (chấm câu đã sửa) | T049–T053, T055–T056 (T054 xong 2026-12-22) | `feature-12-correction-modes-phase-08-us6-say-again` | `127a13f` | 🟢 đã push |
| 09 | Hoàn thiện: bộ 100 câu, script đo, ADR, smoke | T057–T065 (T058, T059 đo 2026-12-24; T065 converge 2026-12-25) | `feature-12-correction-modes-phase-09-polish` | `058a821` | 🟢 đã push |
| 10 | Converge: lưu lỗi khi ngắt lời, thẻ ra sớm, giới hạn chờ | T066–T072 | `final` | `9fb5289` | 🟢 đã push |

## Phase 1 — Setup 🟡 (T001–T004)

**Đã làm:**
- `packages/contracts/src/corrections.ts`: `CorrectionMode` (3 chế độ, mặc định `balanced`), `MistakeKind`, `MistakeCategory` (14 loại), `Correction` (thẻ), `Mistake`, `MistakeList`, `CorrectionsEvent`; fixture dùng chung `fixtures/corrections/corrections-event.json`.
- `CORRECTION_ANALYSIS_TIMEOUT_MS` (1000–10000, mặc định 4000) trong `env.schema.ts`, `.env.example`, `compose.yml`.
- Khung `apps/conversation-svc/test/fixtures/correction-set.json` (chưa có câu nào; điền ở phase 9) và test hình dạng của nó.

**Test những gì → cách test → kết quả mong đợi**

| # | Kiểm tra gì (yêu cầu) | Lệnh | Mong đợi |
|---|---|---|---|
| 1.1 | Hình dạng contracts (T001, T002) | `npm run test --workspace=@echo-lingo/contracts` | 136 test pass, trong đó `corrections.test.ts` 14 test |
| 1.2 | Biến timeout có mặc định và giới hạn (T003) | `npm run test --workspace=conversation-svc -- env-schema` | 5 test pass (mặc định 4000; 999, 10001, `soon` bị từ chối) |
| 1.3 | Khung bộ câu có đáp án (T004) | `npm run test --workspace=conversation-svc -- correction-set` | 3 test pass |
| 1.4 | Toàn bộ conversation-svc không hỏng | `npm run test --workspace=conversation-svc` | 49 suite, 449 test pass |

**Checkpoint:** contracts build được và export `corrections`; chưa có hành vi nào thay đổi cho người dùng. Đã chạy ngày 2026-12-15: pass (eslint 0 lỗi, prettier sạch, typecheck web sạch).

## Phase 2 — Foundational 🟡 (T005–T014)

**Đã làm:**
- `user-svc`: cột `profiles.correction_mode` (migration `0003_correction_mode`, mặc định `balanced`); `GET` và `PATCH /users/me` đọc và ghi `correctionMode`; contracts `Me.correctionMode` (thiếu thì coi là `balanced`) và `UpdateProfileRequest.correctionMode`.
- `conversation-svc`: bảng `mistakes` (migration `0004_corrections`: 3 enum, khoá ngoại xoá theo buổi và theo tin nhắn, unique `(message_id, position)`, các ràng buộc độ dài); `MistakeRepository` (Prisma và bản in-memory cho test).
- `LearnerProfileClient` đọc thêm `correctionMode` ở mỗi lượt (không cache).
- `MistakeAnalyser`: gọi `StructuredLlm` với mục đích mới `correction_analysis`, hạn 4 giây (`CORRECTION_ANALYSIS_TIMEOUT_MS`), bỏ mục không hợp lệ hoặc bịa (phần sai không có trong tin nhắn), tối đa 5 lỗi theo thứ tự trong câu, không gọi model nếu tin nhắn dưới 2 từ; prompt `correction-analysis.v1.md`; fake có bảng câu mẫu.
- Hợp đồng thẻ có thêm `said` (câu người học nói, lấy từ tin nhắn, không có cột riêng); `corrected` là tin nhắn chỉ sửa đúng lỗi của thẻ đó.

**Chuẩn bị:** áp migration vào DB local: `npm run db:migrate:local --workspace=user-svc` và `--workspace=conversation-svc` (đã chạy trên máy này).

**Test những gì → cách test → kết quả mong đợi**

| # | Kiểm tra gì (yêu cầu) | Lệnh | Mong đợi |
|---|---|---|---|
| 2.1 | Chế độ trong hồ sơ: mặc định, đổi, giá trị sai, không đụng người khác (T005–T007, FR-001, FR-003) | `cd apps/user-svc; node --experimental-vm-modules ../../node_modules/jest/bin/jest.js --forceExit` | 20 suite, 149 test pass |
| 2.2 | Migration khớp schema (T005, T008) | `npm run test --workspace=conversation-svc -- migration` | pass, gồm `0004 adds exactly the mistake statements` |
| 2.3 | Repository trên PostgreSQL thật (T010, FR-019–FR-021) | `cd apps/conversation-svc; $env:CONVERSATION_DB_TEST_URL = (Select-String -Path ../../.env -Pattern '^CONVERSATION_DB_URL=').Line.Split('=',2)[1]; npm run test:int -- mistake` | 9 test pass (cascade, unique, chủ sở hữu, đếm loại lỗi, bỏ lỗi đã bỏ qua) |
| 2.4 | Schema và bộ phân tích (T011–T014, FR-009, FR-011, FR-026, FR-028) | `npm run test --workspace=conversation-svc -- analysis-schema mistake-analyser prompt-builder structured-llm` | pass: lỗi bịa bị bỏ, `pronunciation` bị từ chối, timeout, log không có nội dung tin nhắn |
| 2.5 | Toàn bộ không hỏng | `npm run test --workspace=conversation-svc` | 51 suite, 503 test pass |
| 2.6 | Contracts, gateway, web | `npm run test --workspace=@echo-lingo/contracts; npm run test --workspace=api-gateway; npm run test --workspace=web` | 139, 78, 159 test pass |

**Checkpoint:** chọn chế độ lưu được ở hồ sơ, bảng `mistakes` và bộ phân tích sẵn sàng; chưa có bước nào trong lượt hội thoại gọi bộ phân tích nên người dùng chưa thấy thẻ. Đã chạy ngày 2026-12-15: pass (eslint 0 lỗi, prettier sạch, typecheck sạch, 3 spec Playwright settings/onboarding/conversation 13 pass). Chưa chạy: Gemini thật, Docker CI.

## Phase 3 — US2: chọn và nhớ chế độ sửa lỗi 🟡 (T015–T021)

**Đã làm:**
- Web: ba chế độ "Ưu tiên trôi chảy", "Cân bằng" (mặc định), "Ưu tiên chính xác" với mô tả tiếng Việt (`lib/corrections/mode-copy.ts`); chọn xong lưu ngay vào hồ sơ qua `PATCH /api/users/me` (`lib/corrections/api.ts`), thẻ đã chọn hiện ngay và quay về chế độ cũ nếu lưu lỗi.
- Ba chỗ chọn: trang Cài đặt (mục "Cách sửa lỗi"), màn "Luyện nói" trước khi bắt đầu, và nút trên đầu khung trò chuyện luôn ghi chế độ đang dùng ("Sửa lỗi: Cân bằng") để đổi giữa buổi.
- conversation-svc: bước mới `ResolveCorrectionModeStep` đọc chế độ từ hồ sơ ở mỗi lượt (không cache) và đặt vào `context.correctionMode`; không đọc được hồ sơ thì lượt đó không có chế độ (không sửa lỗi) nhưng vẫn trả lời bình thường.

**Chuẩn bị:** `npm run build --workspace=@echo-lingo/contracts`; DB local đã migrate ở phase 2.

**Test những gì → cách test → kết quả mong đợi**

| # | Kiểm tra gì (yêu cầu) | Lệnh | Mong đợi |
|---|---|---|---|
| 3.1 | Tên và mô tả ba chế độ, mặc định Cân bằng (T015, FR-001, FR-003) | `cd apps/web; node --test src/lib/corrections/mode-copy.test.mjs` | 6 test pass |
| 3.2 | Chọn, lưu, giữ sau khi tải lại; đổi ở Cài đặt, màn bắt đầu, đầu khung chat; lỗi lưu (T016, FR-002, FR-004, FR-005) | `cd apps/web; npx playwright test e2e/corrections-mode.spec.ts --workers=1` | 5 test pass |
| 3.3 | Mỗi lượt đọc chế độ mới, đổi giữa hai lượt có hiệu lực ngay (T017, FR-004, FR-006) | `npm run test --workspace=conversation-svc -- correction-mode` | 7 test pass |
| 3.4 | Thử tay | Mở `/settings`, chọn "Ưu tiên chính xác", tải lại: vẫn chọn. Vào một buổi trò chuyện: nút đầu khung ghi "Sửa lỗi: Ưu tiên chính xác", đổi sang "Cân bằng" ngay trong buổi | Giá trị được nhớ; chưa có thẻ sửa lỗi nào hiện (phase 4 mới làm) |

**Checkpoint:** chọn được và nhớ được chế độ ở cả ba chỗ, mỗi lượt đọc đúng chế độ; chưa ảnh hưởng nội dung hội thoại. Đã chạy ngày 2026-12-15: conversation-svc 52 suite 510 test pass; web unit 165 pass; Playwright 113 pass, 1 test của voice.spec (thông báo không nghe rõ) lỗi một lần khi chạy 2 luồng song song và pass 2 lần khi chạy riêng; eslint 0 lỗi, prettier và typecheck sạch. Chưa chạy: Gemini thật, Docker CI.

## Phase 4 — US1: thẻ sửa lỗi chế độ Cân bằng 🟡 (T022–T034)

**Đã làm:**
- conversation-svc: `BalancedPolicy` (Strategy, một lớp mỗi chế độ, `PolicyRegistry` thay cho `switch`): chỉ hiện thẻ khi lỗi đổi nghĩa hoặc cùng loại lỗi đã có trước đó trong buổi (không tính lỗi đã bỏ qua, `other` không bao giờ tính là lặp), tối đa 1 thẻ mỗi tin nhắn.
- Hai bước mới trong lượt: `StartAnalysisStep` (chạy phân tích ngay sau khi lưu tin nhắn, không chờ) và `DeliverCorrectionsStep` (sau phần chữ trả lời, chờ nốt phân tích tối đa 4 giây, lưu mọi lỗi kèm `cardShown`, gửi sự kiện `corrections` trước `done`). Phân tích lỗi, quá hạn hoặc bấm Dừng thì không có thẻ và lượt vẫn kết thúc bình thường. Có giọng nói thì thẻ được giữ lại và gửi sau âm thanh cuối, ngay trước `done`.
- `GET /sessions/:id` trả thẻ đã hiện trên từng tin nhắn của người học nên tải lại vẫn còn thẻ.
- Contracts: `Message.corrections`, sự kiện luồng lượt `corrections`, sự kiện socket `reply:corrections`; gateway chuyển tiếp cho mọi tab.
- Web: thẻ 4 dòng dưới tin nhắn của bạn (Bạn nói với phần sai được đánh dấu / Đúng là / Tự nhiên hơn / Vì sao; dòng tiếng Anh có `lang="en"`), không chặn ô nhập.
- Mới chỉ có chính sách của Cân bằng: chế độ Ưu tiên trôi chảy và Ưu tiên chính xác chưa phân tích lỗi (phase 5 và 7).

**Chuẩn bị:** `npm run build --workspace=@echo-lingo/contracts`; DB local đã migrate ở phase 2. Chạy ứng dụng với `LLM_PROVIDER=fake` thì bộ phân tích trả các câu mẫu (ví dụ "Yesterday I go to the supermarket.").

**Test những gì → cách test → kết quả mong đợi**

| # | Kiểm tra gì (yêu cầu) | Lệnh | Mong đợi |
|---|---|---|---|
| 4.1 | Chính sách Cân bằng (T022, FR-014) | `npm run test --workspace=conversation-svc -- policy-balanced` | 15 test pass |
| 4.2 | Hai bước, thứ tự thẻ trước `done`, hết hạn/lỗi/Dừng không ra thẻ (T023, FR-009, FR-026) | `npm run test --workspace=conversation-svc -- correction-steps` | 11 test pass |
| 4.3 | Luồng SSE, tải lại còn thẻ, người khác 404, 10 tin nhắn sai tối đa 1 thẻ mỗi tin (T024, SC-002) | `npm run test --workspace=conversation-svc -- corrections.e2e` | 9 test pass |
| 4.4 | Gateway chuyển `reply:corrections` đúng thứ tự (T025) | `npm run test --workspace=api-gateway -- conversation-corrections` | 1 test pass |
| 4.5 | Trạng thái thẻ và bốn dòng (T026) | `cd apps/web; node --test src/lib/corrections/cards.test.mjs` | 15 test pass |
| 4.6 | Thẻ hiện, tin đúng không có thẻ, tải lại còn thẻ (T026) | `cd apps/web; npx playwright test e2e/corrections.spec.ts --workers=1` | 4 test pass |
| 4.7 | Thử tay | Trò chuyện, gõ "Yesterday I go to the supermarket." | Thẻ dưới tin nhắn của bạn với "I go" được đánh dấu; gõ "I like music." thì không có thẻ |

**Checkpoint:** chế độ Cân bằng cho thẻ 4 dòng ở lỗi quan trọng mà không làm chậm câu trả lời; mọi lỗi được lưu. Đã chạy ngày 2026-12-16: conversation-svc 55 suite 545 test pass; test tích hợp repository 9 pass; gateway 79 pass; user-svc 149 pass; contracts 142 pass; web unit 180 pass; Playwright 118 pass; eslint 0 lỗi, prettier và typecheck sạch. Chưa chạy: Gemini thật, Docker CI.

## Phase 5 — US3: Ưu tiên trôi chảy 🟡 (T035–T038)

**Đã làm:**
- `FluencyFirstPolicy` (đăng ký trong `PolicyRegistry`): không bao giờ hiện thẻ, kể cả lỗi đổi nghĩa; không báo số lỗi bị ẩn. Lượt vẫn phân tích tin nhắn và lưu mọi lỗi với `cardShown` false, `mode` `fluency_first` để dành cho báo cáo cuối buổi.
- Câu trả lời của bạn AI viết từ cùng một hướng dẫn ở cả ba chế độ: vẫn nói lại đúng (recast) và không liệt kê lỗi. Đổi chế độ giữa hai lượt có hiệu lực ở lượt sau.
- Web: có test Fluency First không hiện thẻ (mock gateway thêm điều khiển `/__mode`) và test lời mô tả chế độ.

**Chuẩn bị:** như phase 4 (không có migration mới).

**Test những gì → cách test → kết quả mong đợi**

| # | Kiểm tra gì (yêu cầu) | Lệnh | Mong đợi |
|---|---|---|---|
| 5.1 | Chính sách không bao giờ hiện thẻ (T035, FR-013) | `npm run test --workspace=conversation-svc -- policy-fluency` | 6 test pass |
| 5.2 | 5 lượt sai: 0 sự kiện `corrections`, 5 lỗi được lưu; đổi chế độ giữa hai lượt (T035, FR-004, FR-019) | `npm run test --workspace=conversation-svc -- corrections.e2e` | 11 test pass |
| 5.3 | Câu trả lời không đổi theo chế độ, không liệt kê lỗi (T036, FR-007, FR-012) | `npm run test --workspace=conversation-svc -- level-and-recast` | pass (4 test mới) |
| 5.4 | Web không hiện thẻ ở Ưu tiên trôi chảy, mô tả chế độ (T038) | `cd apps/web; npx playwright test e2e/corrections.spec.ts --workers=1` và `node --test src/lib/corrections/mode-copy.test.mjs` | 5 test Playwright pass; mode-copy pass |
| 5.5 | Thử tay | Cài đặt chọn "Ưu tiên trôi chảy", trò chuyện và gõ "Yesterday I go to the supermarket." | Không có thẻ; câu trả lời vẫn nói lại "went" |

**Checkpoint:** Ưu tiên trôi chảy hoạt động trọn vẹn: không ngắt lời, mọi lỗi nằm trong bảng `mistakes` chờ báo cáo (phase 6 mới cho xem trong lịch sử). Đã chạy ngày 2026-12-16: conversation-svc 56 suite 557 test pass; web unit 181 pass; Playwright 119 pass; eslint 0 lỗi; prettier và typecheck sạch. Chưa chạy: Gemini thật, Docker CI.

## Phase 6 — US5: danh sách lỗi của buổi 🟡 (T039–T044)

**Đã làm:**
- conversation-svc: `GET /sessions/:id/mistakes` trả mọi lỗi của buổi ở mọi chế độ (theo thứ tự tin nhắn, kể cả lỗi chưa hiện thẻ) kèm loại lỗi, chế độ lúc gửi, đã hiện thẻ hay chưa; buổi không có lỗi trả danh sách rỗng; buổi của người khác hoặc không có thì 404.
- `POST /sessions/:id/mistakes/:mistakeId/dismiss` ("Đây không phải lỗi"): ghi `dismissedAt` một lần, gọi lại vẫn 204 và không đổi gì; id lạ, sai dạng hoặc của buổi khác thì 404. Lỗi đã bỏ qua không còn tính là "cùng loại lặp lại" ở chế độ Cân bằng.
- Web: nút "Đây không phải lỗi" trên thẻ (thẻ mờ đi, hiện "Đã đánh dấu: không phải lỗi."); trong Lịch sử, buổi đã kết thúc có liên kết "Lỗi trong buổi này" tới trang `/history/<id>` liệt kê mọi lỗi với nhãn loại (Ngữ pháp / Cách dùng từ / Phát âm), lỗi đã bỏ qua mờ và có nhãn "Không phải lỗi", có thông báo thân thiện khi chưa có lỗi nào.
- Quyền riêng tư: log của bước phân tích (kể cả khi lỗi hoặc trả sai dạng) và của hai route trên không chứa nội dung tin nhắn, câu đã sửa hay lời giải thích.

**Chuẩn bị:** như phase 4 (không có migration mới).

**Test những gì → cách test → kết quả mong đợi**

| # | Kiểm tra gì (yêu cầu) | Lệnh | Mong đợi |
|---|---|---|---|
| 6.1 | Danh sách theo thứ tự, rỗng, 404, bỏ qua một lần và lặp lại, 404 id lạ (T039, FR-019–FR-021) | `npm run test --workspace=conversation-svc -- mistakes-list` | 9 test pass |
| 6.2 | Log không chứa nội dung (T041, FR-028) | `npm run test --workspace=conversation-svc -- no-message-text` | pass (4 test, 1 test mới) |
| 6.3 | Danh sách trong Lịch sử, trạng thái rỗng, lỗi đã bỏ qua mờ (T040) | `cd apps/web; npx playwright test e2e/corrections-history.spec.ts --workers=1` | 5 test pass |
| 6.4 | Nút "Đây không phải lỗi" trên thẻ (T040) | `cd apps/web; npx playwright test e2e/corrections.spec.ts --workers=1` | 6 test pass |
| 6.5 | Thử tay | Chế độ Ưu tiên trôi chảy: nói 3 câu sai, kết thúc buổi, vào Lịch sử, bấm "Lỗi trong buổi này" | 3 lỗi theo thứ tự; vào lại cuộc trò chuyện, bấm "Đây không phải lỗi" trên một thẻ thì thẻ mờ đi và cũng mờ trong danh sách |

**Checkpoint:** mọi lỗi của mọi chế độ xem lại được trong Lịch sử; đây là dữ liệu feature 010 sẽ đọc. Đã chạy ngày 2026-12-16: conversation-svc 57 suite 567 test pass; test tích hợp repository 9 pass; gateway 79 pass; web unit 181 pass; Playwright 125 pass; eslint 0 lỗi; prettier và typecheck sạch. Chưa chạy: Gemini thật, Docker CI.

## Phase 7 — US4: Ưu tiên chính xác 🟡 (T045–T048)

**Đã làm:**
- `AccuracyFirstPolicy` (đăng ký trong `PolicyRegistry`): hiện thẻ cho mọi lỗi của tin nhắn, tối đa 3. Nếu nhiều hơn, giữ 3 lỗi nghiêm trọng nhất (lỗi đổi nghĩa trước, rồi lỗi nằm sớm hơn) nhưng hiện theo thứ tự trong câu; phần còn lại được lưu không thẻ và tính vào `hiddenCount`. Cả ba chế độ giờ đều có chính sách.
- Web: nhiều thẻ dưới một tin nhắn và dòng "Còn N lỗi đã lưu" ngay dưới các thẻ (giữ trong trạng thái cuộc trò chuyện từ sự kiện `corrections`; sau khi tải lại trang vẫn còn thẻ nhưng không còn dòng này).
- Lỗi phát âm: chính sách cho qua lỗi loại phát âm nếu có, nhưng phân tích phát âm của lượt nói chưa được nối vào (chưa có lỗi phát âm nào được tạo).

**Chuẩn bị:** như phase 4 (không có migration mới).

**Test những gì → cách test → kết quả mong đợi**

| # | Kiểm tra gì (yêu cầu) | Lệnh | Mong đợi |
|---|---|---|---|
| 7.1 | Chính sách: mọi lỗi, thứ tự câu, giới hạn 3, hiddenCount, lỗi phát âm đi qua, không lỗi thì không thẻ (T045, FR-014) | `npm run test --workspace=conversation-svc -- policy-accuracy` | 11 test pass |
| 7.2 | Luồng thật: 1 lỗi nhỏ có thẻ, 2 thẻ đúng thứ tự trước `done`, 4 lỗi ra 3 thẻ + hiddenCount 1 và lưu đủ 4 (T045) | `npm run test --workspace=conversation-svc -- corrections.e2e` | 15 test pass |
| 7.3 | Nhiều thẻ và dòng "Còn 1 lỗi đã lưu" (T046, T048) | `cd apps/web; npx playwright test e2e/corrections.spec.ts --workers=1` | 8 test pass |
| 7.4 | Đếm lỗi ẩn trong store (T048) | `cd apps/web; node --test src/lib/corrections/cards.test.mjs` | pass |
| 7.5 | Thử tay | Cài đặt chọn "Ưu tiên chính xác", với `LLM_PROVIDER=fake` gõ "Yesterday I go to the shop and buy a apple." rồi "Yesterday I go to school and I see he friend with a apple." | 2 thẻ theo thứ tự câu; câu sau có 3 thẻ và dòng "Còn 1 lỗi đã lưu" |

**Checkpoint:** cả ba chế độ hoạt động; mọi lỗi của mọi chế độ nằm trong lịch sử. Đã chạy ngày 2026-12-16: conversation-svc 58 suite 582 test pass; web unit 184 pass; Playwright 127 pass (một lần chạy đầu có 1 test lỗi không rõ nguyên nhân, chạy lại toàn bộ thì pass hết); eslint 0 lỗi; prettier và typecheck sạch. Chưa chạy: Gemini thật, Docker CI.

## Phase 8 — US6: "Nói lại" ✅ (T049–T056)

**Đã làm:**
- pronunciation-svc: `POST /assess/custom` (multipart `audio` + `text` 1–200 ký tự có ít nhất một từ, sai thì 400 `TEXT_INVALID`). Dùng lại bộ chấm của feature 008 với một câu dựng tại chỗ (`custom_sentence`, từ viết tắt như "I'm" là một từ), không gửi sự kiện `pronunciation.assessed`, không lấy đường cao độ mẫu, không lưu và không log gì (FR-025). Kết quả có thêm `matchesSentence`: đúng khi bộ chấm không báo `mismatch` và nghe thấy ít nhất 80 % số từ và điểm chung từ 30 trở lên (thêm sau T054); im lặng không bao giờ là khớp.
- Contracts: schema zod `CustomAssessmentResult` và kiểu OpenAPI được sinh lại. Gateway chuyển `/api/pronunciation/assess/custom` với cùng giới hạn dung lượng và cùng bộ đếm 20 lượt/phút như `/assess`.
- Web: nút "Nói lại" trên mỗi thẻ (chỉ khi trình duyệt ghi âm được). Panel nói câu đúng, ghi âm và trả lời: khớp thì hiện điểm và các từ tô màu như Luyện phát âm; câu khác thì không có điểm và có nút "Thử lại"; im lặng thì xin ghi lại; lỗi chấm hoặc micro bị chặn thì có thông báo. Đóng panel không đổi gì ở thẻ hay lỗi đã lưu.

**T054 (2026-12-22, bộ chấm thật, giọng máy, 10 câu):** chỉ dùng ngưỡng 80 % thì 20/90 câu khác bị nhận nhầm; thêm điều kiện điểm chung ≥ 30 thì còn 0/90, câu đúng vẫn 10/10, im lặng 0/1, lâu nhất 2,18 giây. **Giới hạn:** chưa thử giọng người thật; đọc lại đúng câu còn lỗi vẫn được nhận 9/10. Bảng ở `docs/adr/0014-correction-analysis.md`.

**Chuẩn bị:** như phase 4. Kiểm tay cần pronunciation-svc chạy với bộ chấm thật (hoặc `ASSESSOR_ENGINE=fake`) và micro.

**Test những gì → cách test → kết quả mong đợi**

| # | Kiểm tra gì (yêu cầu) | Lệnh | Mong đợi |
|---|---|---|---|
| 8.1 | Route: khớp, câu khác, im lặng, text sai, thiếu header, không gửi sự kiện, không lưu/log (T049, FR-023–FR-025) | `uv run --project apps/pronunciation-svc pytest apps/pronunciation-svc/tests/test_assess_custom_api.py` | 18 test pass |
| 8.2 | Luật 80 %, từ viết tắt, `mismatch` (T050) | `uv run --project apps/pronunciation-svc pytest apps/pronunciation-svc/tests/test_matches_sentence.py apps/pronunciation-svc/tests/test_openapi_snapshot.py` | pass |
| 8.3 | Gateway chuyển và chặn quá cỡ (T051) | `npm run test --workspace=api-gateway -- pronunciation-routes` | pass |
| 8.4 | Schema `CustomAssessmentResult` (T053) | `npm run test --workspace=@echo-lingo/contracts` | pass |
| 8.5 | Kết quả hiển thị (T052) | `cd apps/web; node --test src/lib/corrections/say-again-outcome.test.mjs` | 6 test pass |
| 8.6 | Giao diện: xác nhận kèm màu, câu khác, im lặng, lỗi chấm, micro bị chặn, không có nút khi không ghi âm được (T052) | `cd apps/web; npx playwright test e2e/corrections-say-again.spec.ts --workers=1` | 6 test pass |
| 8.7 | Thử tay | Trên thẻ "Yesterday I go to the supermarket." bấm "Nói lại", nói câu đã sửa; rồi nói câu khác | Câu đúng: điểm và từ tô màu; câu khác: thông báo, không điểm |

**Checkpoint:** vòng nói → sửa → nói lại → chấm điểm chạy được trên bộ chấm giả; chưa kiểm với bộ chấm thật. Đã chạy ngày 2026-12-16: pronunciation-svc 380 test pass (4 bỏ qua vì cần bộ chấm thật); gateway 81; contracts 147; conversation-svc 582; web unit 190; Playwright 133; ruff, eslint 0 lỗi, prettier và typecheck sạch. Chưa chạy: Gemini thật, bộ chấm thật, Docker CI.

## Phase 9 — Hoàn thiện ✅ (T057–T065)

**Đã làm:**
- Bộ câu có đáp án (`correction-set.json`): 100 câu, 50 câu có đúng một lỗi ngữ pháp hoặc dùng từ kèm mọi cách sửa chấp nhận được, 50 câu đúng; trình độ A1–B2. Test kiểm số lượng, không trùng câu và đủ các trình độ.
- Script đo bằng mô hình thật: `eval-corrections.mjs` (SC-001: câu sai có thẻ đúng đáp án, câu đúng bị sửa nhầm, liệt kê từng câu sót để người đọc lại; `WRITE=1` ghi vào `docs/metrics.md`) và `measure-corrections.mjs` (SC-003: thời gian tới chữ đầu của câu trả lời và tới thẻ, chạy hai lần rồi `--compare`). Phần tính toán tách riêng và có test (`npm run test:scripts`). `docs/metrics.md` có hai mục "chưa đo".
- ADR-0014, ba dòng mới trong `docs/patterns.md` (Strategy, Chain of Responsibility, Repository), ngưỡng 70 % riêng cho `src/corrections/` (thực tế 100 % câu lệnh), năm ảnh `docs/report/figures/012-*.png`.
- `smoke-corrections.mjs` (mỗi chế độ một lượt, đếm thẻ, đọc danh sách, bỏ qua một lỗi, 404 với người khác) và một bước trong job Docker của CI.
- Chạy quickstart mục 1–2 trên stack cục bộ với mô hình giả: cài đặt, thẻ Cân bằng, đổi sang Chính xác ở thanh trên, hai thẻ, danh sách "Lỗi trong buổi này", tải lại.

**Chưa làm / lệch so với quickstart:**
- T058: xong 2026-12-24. Sửa đúng 47/50 câu sai, 0/50 câu đúng bị sửa: SC-001 **đạt** khi Gemini có trả lời. Lần đầu 29/100 lượt phân tích quá 10 giây nên phải hỏi lại; nếu tính cả các lượt mất thì chỉ 37/50.
- T059: xong 2026-12-24. Câu trả lời không chậm hơn (1,51 giây so với 1,82), nhưng chỉ 7/10 tin nhắn có thẻ trong 4 giây (cần 9): SC-003 **trượt**; đã sửa và đo lại đạt ở phase 10.
- Bước 7 của quickstart chưa chạy tay (cần pronunciation-svc và micro).
- Thử ở hành lang của SC-009 với 5 người chưa làm. Bước "Đây không phải lỗi" chỉ kiểm qua smoke và Playwright, không bấm tay trên trình duyệt.
- T065: chạy `/speckit-converge` ngày 2026-12-25, ra 7 việc, làm ở phase 10.

**Chuẩn bị:** `npm run infra:up`, rồi chạy user-svc, conversation-svc, api-gateway với `LLM_PROVIDER=fake` (hoặc `npm run dev:local`). Với WSL, giữ một tiến trình WSL đang chạy để cổng 5672, 6379, 9000 mở trên Windows.

**Test những gì → cách test → kết quả mong đợi**

| # | Kiểm tra gì (yêu cầu) | Lệnh | Mong đợi |
|---|---|---|---|
| 9.1 | Bộ 100 câu đúng dạng và số lượng (T057) | `cd apps/conversation-svc; npx jest correction-set` | 6 test pass |
| 9.2 | Hàm tính tỉ lệ và ghi báo cáo (T058, T059) | `npm run test:scripts` | 51 test pass |
| 9.3 | Ngưỡng 70 % cho `corrections/` (T061) | `npm run test:coverage --workspace=conversation-svc` | pass, nhóm `corrections` 100 % câu lệnh |
| 9.4 | Smoke qua gateway (T063, SC-002, SC-005, SC-006) | `node scripts/smoke-corrections.mjs` (stack đang chạy) | 18 dòng `ok`, "corrections smoke test passed" |
| 9.5 | Ảnh báo cáo (T062) | `cd apps/web; $env:CAPTURE_FIGURES="1"; npx playwright test e2e/corrections --workers=2 -g figure` | 5 ảnh `012-*.png` |
| 9.6 | Đo độ chính xác thật (T058, owner) | `WRITE=1 node scripts/eval-corrections.mjs` | `docs/metrics.md` có SC-001, đạt ≥ 80 % và ≤ 5 |
| 9.7 | Đo thời gian thật (T059) | xem mục SC-003 trong `docs/metrics.md` | chênh ≤ 0,5 s, thẻ trong 4 s ở ≥ 9/10 |

**Checkpoint:** tính năng chạy đủ ba chế độ, danh sách lỗi và "Nói lại" trên mô hình và bộ chấm giả; hai con số mô hình thật (SC-001, SC-003) và ngưỡng của bộ chấm thật còn chờ owner. Đã chạy ngày 2026-12-16: conversation-svc 585 test, script 51, Playwright 133 (22 bỏ qua), eslint 0 lỗi, prettier và typecheck sạch, smoke 18/18. Chưa chạy: Gemini thật, bộ chấm thật, Docker CI.

## Phase 10 — Converge ✅ (T066–T072)

Chạy `/speckit-converge` ngày 2026-12-25: 28 FR, 9 SC, 27 kịch bản nghiệm thu; không thiếu gì, 7 chỗ mới làm một phần. Đã sửa cả 7.

**Đã làm:**
- T066: bấm Dừng, nói chen, mất mạng hoặc Gemini lỗi trước chữ đầu thì lỗi của tin nhắn vẫn được lưu. Việc phân tích chạy tiếp phía sau (giới hạn riêng 4 giây), không giữ chỗ của tin nhắn kế tiếp; tải lại trang thì thấy thẻ.
- T067: thẻ gửi ngay khi phân tích xong, không chờ hết câu trả lời và tiếng nói. Bước mới `AwaitCorrectionsStep` giữ `done` lại để thẻ luôn tới trước `done`.
- T068: đo lại 2026-12-25 bằng Gemini thật, 20 tin nhắn: 19/20 có thẻ trong 4 giây (giữa 1,14 giây, chậm nhất 1,68), câu trả lời lệch 0,28 giây: SC-003 **đạt**. Lần 2026-12-24 trượt (7/10) không chỉ do Gemini: một trong ba thẻ trễ là do code chờ hết câu trả lời mới gửi. Cũng trên stack thật: bấm Dừng trước chữ đầu rồi nhắn tiếp ngay thì không bị chặn, tải lại vẫn có thẻ.
- T069: câu đã sửa dài quá 200 ký tự thì không có nút "Nói lại" (dịch vụ chấm chỉ nhận 200). Trang luyện câu mở từ báo cáo cũng dùng chung giới hạn này; trước đây nhận tới 300 rồi báo lỗi khi chấm.
- T070: danh sách "Lỗi trong buổi này" ghi "Đã hiện thẻ" hoặc "Không hiện thẻ" ở mỗi lỗi.
- T071: user-svc treo thì tin nhắn gõ chỉ chờ chế độ sửa lỗi tối đa 1 giây (trước là 5). Lượt đó không có thẻ và không dùng trí nhớ.
- T072: kịch bản 10 tin nhắn có lỗi chạy ở cả ba chế độ.

**Giới hạn:** việc lưu sau khi ngắt lời nằm trong bộ nhớ, nên tắt conversation-svc đúng lúc đó thì mất lỗi của tin nhắn ấy. Bấm Dừng thì thẻ chỉ hiện sau khi tải lại trang.

**Test những gì → cách test → kết quả mong đợi**

| # | Kiểm tra gì (yêu cầu) | Lệnh | Mong đợi |
|---|---|---|---|
| 10.1 | Thẻ ra sớm, dừng và lỗi vẫn lưu, 10 tin nhắn ở ba chế độ, user-svc treo (T066, T067, T071, T072) | `cd apps/conversation-svc; npx jest correction` | pass |
| 10.2 | Gateway chuyển thẻ giữa câu trả lời (T067) | `cd apps/api-gateway; npx jest conversation-corrections` | 1 test pass |
| 10.3 | Nút "Nói lại" và nhãn thẻ (T069, T070) | `cd apps/web; npx playwright test corrections --workers=3` | pass, 6 test chụp ảnh bỏ qua |
| 10.4 | Thử tay | Gõ "Yesterday I go to the supermarket.", bấm Dừng ngay, chờ 4 giây rồi tải lại trang | Thẻ sửa lỗi nằm dưới tin nhắn |

**Checkpoint:** đã chạy ngày 2026-12-25: conversation-svc 1.393 test, api-gateway 174, contracts 278, web unit 351, script 95, Playwright 230 pass ở lần chạy đủ; 5 test lỗi do máy quá tải (chạy lại riêng thì pass hết); eslint 0 lỗi, typecheck sạch. Chưa chạy: test cần PostgreSQL (không đổi truy vấn nào, CI sẽ chạy), Docker CI.

## Thêm sau — sửa lỗi bằng model trên máy, giữ lỗi khi nói (2026-12-30) ✅

Nhánh `final`. Số đo và cách đo: `docs/metrics.md`; lý do: `docs/adr/0014-correction-analysis.md`.

- **Model trên máy sửa lỗi theo từng bước nhỏ** (`LocalReview`): viết lại câu, so khác biệt, kiểm lại, chọn lời giải thích viết sẵn.
  Sửa đúng 68/71 câu sai (96 %, trước 83 %), báo nhầm 2/71 câu đúng. Bộ câu do nhóm viết, không phải của người học thật.
- **Giữ lỗi ngữ pháp khi nói**: Whisper tự chữa "He stop" thành "stopped" nên trước đây không có thẻ. Giờ `conversation-svc` gọi
  `POST /assess/endings` của `pronunciation-svc`, model âm thanh nghe xem đuôi -ed / -s có được nói không. Trên giọng máy: tìm ra 10/25 đuôi
  bị thêm, bỏ nhầm 1/97 đuôi đúng; chờ thêm khoảng 0,1 giây cho mỗi giây nói.

| # | Kiểm tra gì | Lệnh / thao tác | Mong đợi |
|---|---|---|---|
| T.1 | Bên chấm phát âm | `cd apps/pronunciation-svc; ../../.venv/Scripts/python.exe -m pytest -q` | 501 pass, 5 bỏ qua (cần model thật) |
| T.2 | Nói sai | chế độ "Ưu tiên chính xác", nói "He stop at a cafe on the way home yesterday." | câu hiện "stop", có thẻ sửa thành "stopped" |
| T.3 | Nói đúng | nói "He stopped at a cafe on the way home yesterday." | không có thẻ |

**Chưa kiểm:** giọng người Việt thật, phòng ồn; động từ bất quy tắc ("drank") và chỗ nối âm ("liked to") còn bị sót.

### Đo trên câu của người học thật (2026-12-30)

`scripts/eval-real-learners.mjs`, 240 câu của bộ W&I+LOCNESS, `qwen2.5-echo`: 83/120 câu sai có thẻ đúng (69 %), 17/120 câu đúng bị sửa sai hoặc sửa
thừa (14 %). **Chưa đạt SC-001** (80 % và 10 %) trên câu thật. Bảng và cách chấm: `docs/metrics.md`. Bộ câu có giấy phép riêng, không đưa vào repo.

Sau đó đổi quy tắc: chỉ hiện thẻ khi bước viết lại câu cũng sửa chỗ đó, bỏ lỗi chỉ có trong danh sách của model. Đo trên 240 câu **chưa dùng để
chỉnh**: sửa nhầm câu đúng giảm từ 15 % xuống 7 % (đạt mức 10 %); câu sai có thẻ đúng giảm từ 69 % xuống 63 % (**chưa đạt** 80 %).

| # | Kiểm tra gì | Lệnh / thao tác | Mong đợi |
|---|---|---|---|
| T.4 | Quy tắc hiện thẻ | `cd apps/conversation-svc; npx jest test/mistake-analyser.spec.ts` | 31 test pass |
| T.5 | Script đo | `node --test scripts/eval-real-learners.test.mjs` | 4 test pass |

### Trợ giúp chính xác hơn với model trên máy (2026-12-30)

Commit trên nhánh `final`. Số đo: `docs/metrics.md`; lý do: `docs/adr/0014-correction-analysis.md`. Đo bằng `qwen2.5-echo`, bài do AI đọc và chấm.

| Phần | Trước | Sau |
|---|---|---|
| Thẻ sửa lỗi hiện ra là đúng (240 câu người học thật, chưa dùng để chỉnh) | 85 % | 96 % |
| Câu đúng bị sửa nhầm | 8/120 | 1/120 |
| Câu sai có thẻ đúng | 63 % | **54 % (giảm)** |
| Ghi đúng lý do "viết sai chính tả" | 55 % | 93 % |
| Câu "tự nhiên hơn" trên thẻ đúng | 82 % | 95 % |
| Nghĩa của từ vừa bấm | 76 % | 91 % |
| Nhớ điều người học vừa kể | 72 % | 98 % |
| Gợi ý trả lời đúng câu vừa hỏi | 78 % | 95 % (114/120, có hỏi lại một lần) |

Sau đó đổi sang GECToR 2024 và thêm dòng "Bạn xem lại chỗ này nhé". Đo trên 240 câu khác, chưa dùng để chỉnh:

| Phần | GECToR 2020 | GECToR 2024 |
|---|---|---|
| Câu sai có thẻ đúng chỗ | 57/120 | **68/120** |
| Câu sai có thẻ hoặc dòng nhắc đúng chỗ | 81/120 | **87/120** |
| Câu đúng bị hiện thẻ | 1/120 | 3/120 |
| Câu đúng bị hiện thẻ hoặc dòng nhắc | 19/120 | 24/120 |

| # | Kiểm tra gì | Lệnh / thao tác | Mong đợi |
|---|---|---|---|
| T.6 | Toàn bộ `conversation-svc` | `npm test -w apps/conversation-svc` | toàn bộ pass |
| T.7 | Bên chấm ngữ pháp | `.venv/Scripts/python.exe -m pytest -q apps/pronunciation-svc/tests` | 519 pass, 5 bỏ qua |
| T.8 | Nhớ điều vừa kể | nói "My cat is called Mochi.", vài câu sau hỏi "What is my cat's name?" | trả lời Mochi |
| T.9 | Lỗi chính tả | gõ "I like the rhthym of this song." | thẻ ghi "Từ này viết sai chính tả" |
| T.11 | Sửa lỗi dựa vào câu hỏi trước | app hỏi "What did you do yesterday?", trả lời "I go to the market." | có thẻ sửa thành "went"; lý do nói về thời gian của câu hỏi |
| T.10 | Dòng "Bạn xem lại chỗ này nhé" | `cd apps/web; npx playwright test e2e/corrections.spec.ts` | pass; chỉ hiện ở chế độ Accuracy First, không kèm câu sửa |

**Cần có** 5 file của GECToR 2024 trong `~/.cache/gector-2024` (xem ADR 0014). Thiếu thì app vẫn chạy như trước, chỉ không có ý kiến thứ hai.
**Chưa kiểm:** Gemini, người học thật, giọng nói thật; đã bỏ câu hỏi riêng về thì và mạo từ vì đo không thấy tốt hơn.

### Đọc to nhanh hơn trên Windows (2026-12-30)

Khi thử app thật, một lượt bị `TIMEOUT` sau 40 giây: Windows cho tiến trình nền chạy trên nhân yếu của CPU nên đọc một câu mất 5 đến 6 giây. `run_at_full_speed()`
(`packages/py-common`) xin Windows bỏ giới hạn này cho hai dịch vụ Python: còn 0,7 giây một câu. Số đo: `docs/metrics.md`, mục "Reading aloud on Windows".

| # | Kiểm tra gì | Lệnh / thao tác | Mong đợi |
|---|---|---|---|
| T.12 | Hàm chạy được trên Windows, không làm gì trên Linux | `.venv/Scripts/python.exe -m pytest -q packages/py-common/tests/test_full_speed.py` | 1 test pass |
| T.13 | Thử tay | mở một buổi trò chuyện, nhờ AI hỏi "What did you do yesterday?", trả lời "I go to the market." | AI đọc sau khoảng 1 đến 4 giây, có thẻ "went" |

### Gợi ý và nghĩa từ tự kiểm (2026-12-30)

- Nút gợi ý: câu mẫu là mảnh câu hoặc chép lời bạn trò chuyện thì app hỏi AI lại một lần; câu hỏi của bạn trò chuyện được nhắc lại ở cuối. 114/120 gợi ý ổn (95 %),
  chờ lâu hơn khoảng 1 giây.
- Bấm vào từ: nghĩa lẫn tiếng Anh hoặc chữ Hán thì hỏi lại một lần. Chỉ bớt báo lỗi, tỉ lệ đúng gần như không đổi (khoảng 9/10), **chưa đạt** 95 %.
- Từ vượt trình độ ở A1 (khoảng 8 %) không đổi: các cách đã thử đều làm câu trả lời tệ hơn (`docs/metrics.md`, mục "Keeping the learner's level").

| # | Kiểm tra gì | Lệnh / thao tác | Mong đợi |
|---|---|---|---|
| T.14 | Hỏi lại một lần | `cd apps/conversation-svc; npx jest test/reply-hint test/word-meaning test/vietnamese` | pass |
| T.15 | Thử tay | trong buổi trò chuyện bấm "Gợi ý" sau một câu hỏi của AI | câu mẫu trả lời đúng câu đó, trong khoảng 2 đến 6 giây |

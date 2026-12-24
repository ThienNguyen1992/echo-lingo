# 009 · avatar-virtual-mc

> Spec: `specs/009-avatar-virtual-mc/` (spec, plan, research, data-model, contracts, quickstart, tasks; thư mục `specs/` không nằm trong git) · Backlog: `tasks/10-avatar-mc.md`
> Mục tiêu: buổi học có MC ảo dẫn dắt theo 5 bước (chào hỏi, khởi động, nói chính, nhận xét, kết thúc) trong 5/10/15 phút; người bạn AI có nhân vật hoạt hình (2D mặc định, 3D tuỳ chọn) khớp miệng theo âm lượng; thêm 3 vai và 4 giọng đọc.
> Phụ thuộc: feature 004 (`AudioQueuePlayer` + `AnalyserNode`), 012 (lỗi thật cho phần nhận xét), 010 (báo cáo sau khi tự kết thúc).
> Trạng thái: specify ✅ clarify ✅ plan ✅ tasks ✅ (43 task, 5 phase) · implement: phase 1–5 đã push 2026-12-21; T042 (hai mẫu giọng Anh) xong 2026-12-23; còn T041, T043 của owner.

## Các phase

| Phase | Nội dung | Task | Branch | Commit | Trạng thái |
|---|---|---:|---|---|---|
| 01 | Hợp đồng, migration, bộ máy bước (State), prompt v14, tạo phiên có kế hoạch | T001–T011 | `feature-09-avatar-virtual-mc-phase-01-stage-engine` | `7ca7696` | 🟡 đã push 2026-12-21 |
| 02 | Phiên có hướng dẫn trong service: bước theo từng lượt, nhận xét từ lỗi thật, lượt của MC, tự kết thúc, gateway | T012–T019 | `feature-09-avatar-virtual-mc-phase-02-guided-services` | `5543ef1` | 🟡 đã push 2026-12-21 |
| 03 | Phòng học có hướng dẫn: chọn độ dài, thanh bước, đồng hồ, bỏ qua khởi động, nhãn vai | T020–T024 | `feature-09-avatar-virtual-mc-phase-03-guided-room` | `2449993` | 🟡 đã push 2026-12-21 |
| 04 | Nhân vật: 2D SVG, 3D VRM (tải lười), khớp miệng, trạng thái, cài đặt, fallback | T025–T031 | `feature-09-avatar-virtual-mc-phase-04-animated-partner` | `bfc51c9` | 🟡 đã push 2026-12-21 |
| 05 | Bốn giọng, ADR công nghệ avatar, smoke, ảnh, cổng chất lượng | T032–T040 | `feature-09-avatar-virtual-mc-phase-05-voices-wrap-up` | `6b53cf1` | 🟡 đã push 2026-12-21 |
| — | Việc của owner: file VRM, hai mẫu giọng Anh, test tay quickstart mục 2, review và merge | T041–T043 | — | — | ⚪ chờ owner |

## Hướng dẫn test phase 1

Phase 1 chưa đổi gì người học nhìn thấy: mọi phiên mới đã có kế hoạch nhưng giao diện và các lượt chưa dùng nó (phase 2–3).

1. **Hợp đồng (T001–T002)**: `packages/contracts/src/session-plan.ts` có `SessionPlan`, `McStateEvent`, `McAdvanceRequest`, các hằng số (độ dài 5/10/15, 5 bước, 3 vai, dành 60 giây cuối cho nhận xét). `CreateSessionRequest` nhận `lengthMin` tuỳ chọn; `SessionDetail.plan` và `SessionSummary.lengthMin`/`role`; mã lỗi `MC_NOT_DUE`, `MC_NOT_ACTIVE`; sự kiện luồng `mc` và `ended`; `mc:state`/`mc:advance` đổi sang payload mới (trước đó chưa ai dùng). Chạy `npx vitest run` trong `packages/contracts` (257 đạt).
2. **Migration 0012 (T003–T004)**: sáu cột mới trên `sessions` (`length_min`, `partner_role`, `mc_stage`, `mc_stage_turns`, `mc_stage_started_at`, `warmup_skipped`) với CHECK giá trị và ràng buộc "hoặc có đủ kế hoạch, hoặc không có gì" (phiên cũ giữ NULL). Chạy `npm run db:migrate:local` trong `apps/conversation-svc`; test tích hợp: `CONVERSATION_DB_TEST_URL=<url> npm run test:int -- persistence` (kế hoạch lưu và đọc lại, hai người ghi cùng lúc chỉ một thắng, DB từ chối giá trị sai).
3. **Bộ máy bước (T005–T007)**: `apps/conversation-svc/src/mc/`: `role-rule.ts` (từ R-024 nằm trong từng lớp mode ở `src/modes/`; nói chuyện tự do → Bạn trò chuyện; chủ đề thường và Image talk → Gia sư; kịch bản có chữ "interview" → Người phỏng vấn), `session-state-machine.ts` + `states/*` (State pattern: mỗi bước biết điều kiện thoát và đoạn prompt của mình), `mc-planner.ts` (đọc kế hoạch cho trang), `clock.ts`. Luật: khởi động hết sau 2 câu trả lời hoặc khi bấm bỏ qua; còn 60 giây cuối thì sang nhận xét; không bao giờ quay lại bước trước. Chạy `npm test --workspace=conversation-svc -- mc-`.
4. **Prompt v14 (T008)**: tám file mới `role-*.v14.md` và `stage-*.v14.md`; `PromptBuilder.standard` nhận thêm `stage`; vai đặt sau persona, đoạn bước đặt cuối cùng; lỗi của người học chỉ vào prompt dưới dạng trích dẫn dữ liệu, tối đa 3. Phiên không có kế hoạch cho prompt y như cũ (snapshot không đổi).
5. **Tạo phiên và bỏ qua khởi động (T009–T011)**: `POST /api/sessions` nhận `lengthMin` (5, 10, 15; mặc định 10; giá trị khác là 400); câu mở đầu chính là bước chào hỏi; Image talk bắt đầu với khởi động đã bỏ qua. `POST /api/sessions/:id/mc/skip-warmup` an toàn khi gọi lặp lại, 409 `MC_NOT_ACTIVE` với phiên cũ, 409 `SESSION_ENDED`, 404 với người khác.
6. **Kết quả các cổng**: typecheck 0; eslint 0 lỗi / 32 cảnh báo; prettier và secretlint sạch; contracts 257; conversation-svc 118 suite / 1169; api-gateway 144; user-svc 209 (+25 tích hợp); web 289; py-common 72 đạt, 1 bỏ qua.
7. **Lệch so với tasks.md**: hai bộ xử lý `mc` và `ended` của gateway (`turn-relay.ts`) đã làm sớm trong phase 1 vì bản đồ sự kiện luồng phải đủ mới biên dịch được; phần còn lại của T019 (`mc:advance`, `mc:state` khi vào phòng, đường host nội bộ) vẫn ở phase 2. `practice` của kế hoạch luôn là null cho tới T013.

## Hướng dẫn test phase 2

Từ phase này mỗi lượt của phiên mới đã đi theo kế hoạch. Giao diện web chưa hiện thanh bước hay đồng hồ (phase 3), nên phần dưới kiểm bằng test tự động và, nếu muốn, bằng log của service.

1. **Chọn lỗi cho phần nhận xét (T012)**: `apps/conversation-svc/src/mc/feedback-picker.ts` lấy các lỗi đã lưu của phiên (feature 012), bỏ lỗi đã gạt đi, xếp lỗi đổi nghĩa lên trước, rồi loại lỗi lặp nhiều hơn, rồi lỗi mới hơn; tối đa 3 lỗi. Câu đã sửa của lỗi đứng đầu là câu để luyện nói. Không có lỗi nào được lưu thì MC không nêu lỗi nào. Chạy `npm test --workspace=conversation-svc -- mc-feedback`.
2. **Bước theo từng lượt (T013–T014)**: `McStageStep` chạy trước khi hỏi model, tính bước của lượt từ kế hoạch đã lưu, đồng hồ của service và nút bấm (không bao giờ từ chữ của người học), rồi lưu bằng so sánh-và-ghi nên hai tab cùng gửi thì một bên thắng. `McProgressStep` cộng một vào bước khi câu trả lời được lưu là xong; câu bị dừng hoặc model hỏng giữa chừng không được tính nên bước thử lại. Chạy `npm test -- mc-guided`: đi hết chào hỏi → 2 câu khởi động → nói chính → nhận xét → kết thúc.
3. **Sự kiện luồng (T015)**: `mc` (kế hoạch sau lượt) đi ngay trước `done`, `ended` đi ngay sau `done`; khi có giọng đọc thì cả hai đều được giữ lại sau âm thanh cuối. Ba test cũ đếm sự kiện (`turn-stop`, `corrections`, `speech-turns`) đã sửa để có thêm `mc`.
4. **Lượt của MC khi người học im lặng (T016)**: `POST /sessions/:id/turns/host` (nội bộ, gateway trả 404 ra ngoài). Service tự xem đồng hồ: chưa đến lúc thì 409 `MC_NOT_DUE`, phiên cũ không có kế hoạch thì 409 `MC_NOT_ACTIVE`, người khác thì 404. Lượt này không có tin nhắn của người học và không cộng vào số lượt.
5. **Tự kết thúc (T017)**: khi câu chào kết được lưu là xong, `AutoEndStep` gọi đúng `SessionsService.end` như nút Kết thúc (một sự kiện `session.ended` trong outbox, báo cáo của feature 010 chạy như cũ) rồi gửi `ended`. Câu chào kết bị cắt giữa chừng thì phiên vẫn mở. Câu cần luyện hiện trong `plan.practice` từ bước kết thúc trở đi.
6. **Gateway (T019)**: `session:join` gửi `mc:state` cho tab vừa vào; `mc:advance` với `skip_warmup` gọi service rồi báo `mc:state` cho mọi tab; với `host_turn` mở lượt MC; `ended` của luồng thành `session:ended`. Chạy `npm test --workspace=api-gateway -- mc-advance`.
7. **Kết quả các cổng**: typecheck 0; eslint 0 lỗi / 32 cảnh báo; prettier và secretlint sạch; contracts 258; conversation-svc 120 suite / 1193; api-gateway 31 suite / 155; user-svc 208/209 lần đầu (một test `pronunciation-progress` hỏng, chạy lại riêng thì đạt 11/11, feature này không đụng user-svc) + 25 tích hợp; web 289; py-common 72 đạt, 1 bỏ qua.
8. **Lệch so với tasks.md**: `McProgressStep` đặt trước `PersistPartnerMessageStep` (không phải sau) để `mc` ra trước `done`; nó dùng đúng điều kiện "hoàn tất" của bước lưu. File e2e tên `mc-guided.e2e-spec.ts` (không phải `mc-turns`). Việc cắt `INTERNAL_ONLY` của gateway nay cũng chặn `turns/host`.

## Hướng dẫn test phase 3

Từ phase này người học thấy MC dẫn buổi học: chọn độ dài, thanh năm bước, đồng hồ đếm ngược, nút bỏ qua khởi động và nhãn vai. Nhân vật hoạt hình chưa có (phase 4); bốn giọng đọc ở phase 5.

1. **Chọn độ dài (T020–T022)**: ở `/talk` (Nói chuyện tự do), trang chi tiết chủ đề, "Chủ đề của tôi" và thẻ Nói về bức ảnh đều có nhóm "Thời lượng buổi học" với 5, 10, 15 phút (mặc định 10). Lựa chọn nhớ theo thiết bị (`localStorage`, khóa `echo.sessionLength`) và đi kèm `POST /api/sessions` dưới dạng `lengthMin`. Giá trị lạ trong `localStorage` bị bỏ qua, quay về 10.
2. **Thanh bước và đồng hồ (T023)**: vào một phiên mới, dưới biểu ngữ kết nối có thanh năm bước (Chào hỏi, Khởi động, Trò chuyện chính, Nhận xét, Kết thúc) với bước hiện tại được đánh dấu, và đồng hồ đếm ngược. Đồng hồ tính theo đồng hồ của service (độ lệch lấy từ `serverNow` của `mc:state`), nên đổi giờ máy không làm lệch.
3. **Bỏ qua khởi động**: nút "Bỏ qua khởi động" chỉ hiện khi đang ở chào hỏi hoặc khởi động và chưa bấm. Bấm xong, bước Khởi động hiện là "đã bỏ qua" và câu trả lời tiếp theo vào thẳng phần trò chuyện chính.
4. **Nhãn vai**: cạnh tên người bạn AI có nhãn "Bạn trò chuyện" (nói chuyện tự do), "Gia sư" (chủ đề, chủ đề của tôi, Image talk) hoặc "Người phỏng vấn" (kịch bản phỏng vấn).
5. **Thanh bước theo từng lượt và tải lại**: mỗi câu trả lời của người bạn AI gửi kèm `mc:state` nên thanh chuyển bước đúng lúc; tải lại trang thì bước và đồng hồ giữ nguyên (kế hoạch nằm trong `GET /api/sessions/:id` và trong `mc:state` khi vào phòng). Một kế hoạch cũ hơn (bước thấp hơn) không ghi đè kế hoạch mới.
6. **Phút cuối (US2)**: khi người học im lặng quá 4 giây ở bước Khởi động hoặc Trò chuyện chính trong phút cuối, trang xin lượt MC (`mc:advance` `host_turn`); service chỉ nhận khi đồng hồ của nó nói đã đến lúc (nếu không, lỗi `MC_NOT_DUE` bị bỏ qua lặng lẽ). Lượt nhận xét rồi lượt chào kết; sau chào kết phiên tự kết thúc, hiện dòng tóm tắt và thông báo báo cáo sẵn sàng. Nút Dừng hoạt động ở mọi bước.
7. **Phiên cũ**: phiên tạo trước feature này (không có kế hoạch) không hiện thanh, đồng hồ, nút hay nhãn vai và chạy như trước.
8. **Test tự động**: `npm test` trong `apps/web` (318, gồm 22 test thư viện `src/lib/mc/` và 7 test reducer về kế hoạch); Playwright `e2e/mc-room.spec.ts` (11 test; chạy riêng một file: `npx playwright test e2e/mc-room.spec.ts` trong `apps/web`). Mock gateway của e2e có thêm phiên có hướng dẫn (id bắt đầu bằng `9c0`) và các điều khiển `/__plan`, `/__host`. Các test e2e cũ đã đổi để kỳ vọng `lengthMin: 10` trong thân `POST /api/sessions`.
9. **Kết quả các cổng**: typecheck 0; eslint 0 lỗi / 32 cảnh báo; prettier và secretlint sạch; contracts 258; conversation-svc 120 suite / 1193; api-gateway 31 suite / 156; web 318. user-svc và py-common không đổi nên không chạy lại.
10. **Lệch so với tasks.md và lưu ý**: `McAdvanceRequest` có thêm `voice` (tùy chọn) để lượt MC biết có đọc thành tiếng hay không, kèm một test gateway. Test Playwright "9 MB jpeg" trong `upload.spec.ts` và vài test trong `images`/`videos` có thể rớt khi chạy song song nhiều worker (request prefetch của Next lọt vào, hoặc dùng chung mock gateway); chạy `--workers=1` thì qua, và không liên quan thay đổi này.

## Hướng dẫn test phase 4

Từ phase này người bạn AI (Sam) có nhân vật hoạt hình thay cho vòng tròn chữ cái ở phần đầu phòng học: hiện rõ trạng thái đang nghe, đang nghĩ, đang nói và sẵn sàng; miệng mở khép theo âm lượng giọng nói; có lựa chọn 2D / 3D / Tự động trong Cài đặt.

1. **Khớp miệng và trạng thái nhân vật (T025–T026)**: `apps/web/src/lib/avatar/mouth-level.ts` tính RMS từ buffer time-domain dạng byte của `AnalyserNode` (attack 0.6, release 0.25, ngưỡng sàn 0.02, đóng ngay khi idle trong dưới 0.3 giây). `avatar-state.ts` cung cấp `avatarStateOf({ recording, replying, speaking })` và `happyOf({ stage, correctionCardsInLastTurn })`. Chạy `npm test --workspace=web` (340 đạt, gồm 22 test mới ở `src/lib/avatar/*.test.mjs`).
2. **Nhân vật 2D SVG và vòng lặp khung hình (T027)**: `apps/web/src/components/avatar/avatar-renderer.ts` định nghĩa interface `AvatarRenderer`; `avatar-2d.tsx` vẽ SVG inline có thở, chớp mắt không đều, gật đầu khi nghe, miệng đổi chiều cao theo âm lượng và mặt vui; khi bật `prefers-reduced-motion` chỉ giữ miệng và nhãn trạng thái. `use-avatar-frame.ts` đọc `AudioQueuePlayer.analyser` theo khung hình và dừng hẳn `requestAnimationFrame` khi tab ẩn (`visibilitychange`). `avatar-panel.tsx` luôn hiện nhãn trạng thái tiếng Việt (`aria-live="polite"`).
3. **Nhân vật 3D VRM tải lười và fallback (T028–T029)**: cài thêm đúng hai gói `three` và `@pixiv/three-vrm` trong `apps/web/package.json`. `avatar-3d.tsx` + `avatar-3d-adapter.ts` dùng dynamic `import()`, nạp `/avatar/partner.vrm`, điều khiển `aa`, `blink`, `happy` và dọn WebGL/geometry/texture khi unmount. Kiểm tra `next build` xác nhận 6 chunk 3D (947.3 KB) đều là lazy chunk, không nằm trong bundle khởi tạo của `/talk/[sessionId]` hay layout gốc. `avatar-choice.ts` quản lý khóa `echo.avatar` (`auto | 3d | 2d`) và hàm `decideAvatar`. Khi tắt WebGL hoặc thiếu file VRM (T041 chưa có), phòng học lùi về 2D kèm một dòng thông báo ngắn và không văng lỗi.
4. **Cài đặt và phòng học (T030)**: `apps/web/src/components/settings/avatar-section.tsx` thêm mục "Nhân vật" (Tự động / 3D / 2D) vào `settings-view.tsx`. `conversation-view.tsx` dùng `AvatarPanel` (hiện 2D trước, đổi sang 3D khi sẵn sàng, truyền `happyOf`) và giữ nguyên `RoleBadge` cùng `GuidedBar` của phase 3.
5. **Playwright (T031)**: `e2e/avatar.spec.ts` (7 test) và `e2e/avatar-settings.spec.ts` (2 test) qua 9/9 với mock gateway (`toneWav` để `AnalyserNode` đo được âm lượng thật); kiểm tra hồi quy `mc-room`, `conversation`, `settings`, `topics`, `voice` với `--workers=1` đạt 54/54 (8 test `CAPTURE_FIGURES` bỏ qua theo mặc định).
6. **Kết quả các cổng**: eslint 0 lỗi / 32 cảnh báo; typecheck toàn monorepo 0 lỗi; prettier và secretlint sạch; `npm test --workspace=web` 340 đạt.
7. **Lệch và phần chưa kiểm được**: thêm `apps/web/src/types/three.d.ts` khai báo tối giản cho `three` vì không cài `@types/three` (giữ đúng hai gói được phép). File `apps/web/public/avatar/partner.vrm` là việc T041 của owner nên 3D chưa chạy với model thật trên trình duyệt.

## Hướng dẫn test phase 5

Phase 5 hoàn thiện 4 giọng đọc Anh–Mỹ và Anh–Anh, bổ sung smoke test cho phiên có hướng dẫn, tài liệu quyết định công nghệ nhân vật (ADR-0021) + bảng mẫu thiết kế, ảnh minh họa báo cáo và chạy toàn bộ cổng chất lượng.

1. **Hợp đồng 4 giọng (T032)**: `packages/contracts/src/auth.ts` định nghĩa `VOICE_IDS = ['af_heart', 'am_michael', 'bf_emma', 'bm_george']` và `VOICE_ACCENTS` (`en-US` / `en-GB`), giữ `DEFAULT_VOICE_ID = 'af_heart'`. Đã build `@echo-lingo/contracts` và regenerate schema JSON / TypeScript. Chạy `npm test --workspace=@echo-lingo/contracts` (15 file / 259 đạt).
2. **Speech service & bảng giọng Kokoro (T033)**: kiểm tra file model Kokoro có sẵn trên máy (`C:\models\kokoro\voices-v1.0.bin`) chứa 54 giọng, gồm 28 giọng tiếng Anh và đủ cả `af_heart`, `am_michael`, `bf_emma`, `bm_george` (đã ghi vào `research.md` R10). `apps/speech-svc` thêm hai giọng Anh–Anh, trường `accent` trong `GET /voices`, và hàm chọn ngôn ngữ theo tiền tố id (`b…` → `en-gb`, còn lại → `en-us`); snapshot OpenAPI trong `packages/contracts/generated/speech-svc.*` đã cập nhật. Chạy `pytest apps/speech-svc/tests` (58 đạt, 10 bỏ qua do không bật `REAL_SPEECH` / thiếu `ffmpeg`).
3. **Các service khác (T034)**: `apps/conversation-svc` (`FakeSpeechClient`, `SynthesizeSpeechStep`), `apps/pronunciation-svc` (`Settings.REFERENCE_VOICE`) và test `apps/user-svc` (`profile.e2e-spec.ts` kiểm `Profile.preferredVoice` là `VARCHAR(32)`, không cần migration) chấp nhận đủ 4 giọng mới và vẫn giữ 2 giọng cũ hợp lệ.
4. **Chọn và nghe thử 4 giọng trên web (T035)**: ở trang **Cài đặt**, mục **Giọng đọc của AI** gom làm hai nhóm `Anh–Mỹ` (Heart — nữ, Michael — nam) và `Anh–Anh` (Emma — nữ, George — nam), mỗi giọng có nút loa nghe thử `/voices/<id>.ogg`. Nếu thiếu file `.ogg` (T042 chưa tạo), trang báo rõ chưa nghe thử được nhưng vẫn cho phép chọn và lưu bình thường; chọn xong tải lại trang vẫn giữ nguyên (xác thực qua `e2e/avatar-settings.spec.ts`).
5. **Cách tạo hai file mẫu giọng Anh–Anh (T042)**: chạy `node scripts/make-voice-samples.mjs` để in lệnh PowerShell / `curl` gọi `POST http://localhost:8001/tts` khi `speech-svc` đang chạy với `TTS_ENGINE=kokoro`, tạo `apps/web/public/voices/bf_emma.ogg` và `bm_george.ogg` (script chỉ in hướng dẫn, không tự ghi file vào repo).
6. **Smoke test phiên 5 phút và CI (T036)**: `scripts/smoke-mc.mjs` tạo phiên 5 phút (yêu cầu `lengthMin: 5` trả về `plan` trong phản hồi), gọi `POST /api/sessions/:id/mc/skip-warmup` qua REST, kiểm lượt host sớm bị từ chối `409 MC_NOT_DUE`, và tạo phiên không truyền `lengthMin` vẫn hoạt động; bước chạy smoke đã gắn vào `.github/workflows/ci.yml`. (Chưa chạy trực tiếp `smoke-mc.mjs` trên Docker stack trong phase này.)
7. **Tài liệu kiến trúc & ảnh báo cáo (T037–T038)**: tạo `docs/adr/0021-avatar-technology.md` so sánh 2D SVG, 3D VRM trong trình duyệt (không dùng R3F) và dịch vụ thương mại theo chi phí, độ trễ và quyền riêng tư dựa đúng số liệu `research.md` R7 (chunk 3D tách lười 947.3 KB qua 6 chunk, bundle trang khởi tạo thêm 0 KB); cập nhật bảng State, Strategy, Chain of Responsibility và Adapter trong `docs/patterns.md`. Đã chạy `CAPTURE_FIGURES=1` cho `e2e/mc-room.spec.ts` để xuất 4 ảnh `docs/report/figures/009-room-stages.png`, `009-avatar-states.png`, `009-settings-avatar.png`, `009-voice-picker.png` (mặc định skip).
8. **Kết quả các cổng chất lượng (T039)**: `eslint .` 0 lỗi / 32 cảnh báo; `typecheck` 0 lỗi; `prettier` và `secretlint` sạch; `contracts` 15 file / 259 đạt; `conversation-svc` 120 suite / 1194 đạt (7 snapshot); `user-svc` 31 suite / 212 đạt; `api-gateway` 31 suite / 156 đạt; `web` 340 đạt; `speech-svc` 58 đạt / 10 bỏ qua; `pronunciation-svc` 384 đạt / 4 bỏ qua; `py-common` 72 đạt / 1 bỏ qua; Playwright `--workers=1` (`avatar-settings`, `avatar`, `mc-room`, `settings`, `voice`) 46 đạt / 8 bỏ qua (figure), riêng lần chạy `CAPTURE_FIGURES=1` xuất hình 4/4 đạt.

## Nhật ký chạy quickstart (2026-12-22)

Trình duyệt Chromium trên trang thật (`next dev`), gateway và các service bản build, PostgreSQL, Redis, RabbitMQ và MinIO tạm trống, `LLM_PROVIDER=fake`. Phần giọng nói chạy với Kokoro thật. **Cả 10 bước của mục 2 đạt** sau khi sửa, và `smoke-mc.mjs` đạt.

| Bước | Kiểm tra | Kết quả |
|---|---|---|
| 1–3 | Chọn 5 phút, năm bước, đồng hồ 5:00; **Bỏ qua khởi động** | Đạt |
| 4 | Đang nghe → Đang nghĩ → Đang nói; ngắt lời thì dừng; miệng mở khép theo tiếng | Đạt sau khi sửa |
| 5 | Còn 1:00 tự nhận xét, tự chào, đóng buổi, báo có báo cáo | Đạt (buổi đóng ở 4:08 vì câu của model giả rất ngắn) |
| 6 | Tải lại: đúng bước, lệch 0,8 giây; tab thứ hai giống hệt | Đạt |
| 7–8 | 2D; chặn WebGL thì về 2D có thông báo; bốn giọng, giọng Anh–Anh còn sau khi đăng nhập lại | Đạt |
| 9–10 | Nhãn vai theo loại chủ đề; buổi cũ không có thanh bước | Đạt |

Lỗi đã sửa (bước 4): với giọng Kokoro thật (RMS cao nhất khoảng 0,2) miệng chỉ mở khoảng một phần ba nên gần như không thấy động. `MOUTH_GAIN = 4.5` dùng chung cho 2D và 3D; miệng giờ mở 75–90 %.

Chưa kiểm được: nhân vật 3D (chưa có `partner.vrm`), file nghe thử của Emma và George (trang báo đúng là chưa có), và nội dung nhận xét theo lỗi thật của người học (model giả chỉ nói câu mẫu).

T043 để mở vì còn phần xem lại và gộp nhánh.

## Sửa lỗi (2026-12-22): người dẫn nói chen câu đầu

Câu đầu của mỗi lượt trả lời có số thứ tự 0, và `use-host-turn.ts` coi 0 là “không ai nói”. Ở phút cuối, nếu câu đó dài hơn 4 giây thì người dẫn nói chen vào. Giờ câu đầu được tính như mọi câu khác.

**Test:** `npx playwright test e2e/mc-room.spec.ts -g "long first sentence"` trong `apps/web` (đỏ với code cũ). Kết quả mong đợi: pass.

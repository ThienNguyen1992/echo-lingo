# 007 · image-discussion

> Spec: `specs/007-image-discussion/` (gitignored) · Backlog: `tasks/08-image-discussion.md`, `note/FEATURES.md` mục 5 và 13
> Mục tiêu: đối tác AI đưa ảnh thật (Unsplash, dự phòng Pexels) khi ảnh giúp hiểu hơn; có chế độ "Image talk" dẫn 3 bước Mô tả → Đoán → Ý kiến như phần tả tranh IELTS; người học tự tải ảnh của mình lên (jpg/png/webp ≤ 5 MB, không lưu trên máy chủ); đối tác thực sự nhìn ảnh để hỏi và sửa câu mô tả.
> Phụ thuộc: 006 (tool, media-svc, cache), 003–005 (lượt hội thoại, socket, chế độ), 012 (chế độ sửa lỗi), 002 (cấp độ).
> Xong khi: ảnh chỉ hiện khi có ích (≤ 1 trong 20 câu thường); "Ảnh khác" không lặp; Image talk đi đủ 3 bước, chỉ báo khớp; ảnh tải lên không để lại bản sao nào; Unsplash lỗi thì sang Pexels; cùng chủ đề trong 24 giờ không tìm lại; đo trên 10 ảnh: câu hỏi mở đầu nhắc ≥ 9/10 chi tiết nhìn thấy, không bịa.
> Trạng thái: 🟡 specify ✅ clarify ✅ (2 câu) plan ✅ tasks ✅ (87 task) analyze ✅ · implement: phase 1–9 đã commit (85/87 task; còn T084 cần khoá Unsplash và Pexels, T087 cần 5 người thử); đã có trên GitHub (kiểm 2026-12-22).

## Quyết định đã chốt

- Ảnh tải lên chỉ nằm **trong bộ nhớ tạm** của conversation-svc (hết hội thoại, tối đa 2 giờ, hoặc khi khởi động lại thì xoá); không DB, không MinIO, không log. Đối tác nhìn thấy ảnh ở mọi lượt.
- Tải ảnh lên có ở **mọi chế độ**; Image talk dùng 3 bước, chế độ khác nói tự nhiên.
- Một tool `show_image(subjects, learner_asked)` (tối đa 3 chủ đề, mỗi chủ đề một ảnh); luật "không quá 1 trong 3 câu trả lời" do code giữ.
- Bước của Image talk do **server quyết** và lưu trên tin nhắn (`messages.image_step`), rồi báo cho mô hình.
- Ảnh stock do media-svc tải về cho mô hình nhìn (danh sách host cho phép, chống SSRF); `sharp` để kiểm tra, xoá EXIF và thu nhỏ ảnh tải lên (ADR 0016).
- Hai refactoring phục vụ tái dùng code 006: đổi tên `VideoStore` thành `MediaStore`, tách bộ ngắt mạch thành `ResilientCall`.

## Các phase

87 task, 9 phase (`specs/007-image-discussion/tasks.md`). MVP = phase 1, 2, 3. Phase 4–8 độc lập nhau sau phase 3 (phase 6 chỉ cần phase 5 cho kịch bản "3 bước trên ảnh tải lên").

| Phase | Nội dung | Task | Branch | Commit | Trạng thái |
|---|---|---:|---|---|---|
| 01 | Setup: contracts, biến môi trường, `sharp`, ảnh mẫu, khung bộ câu (T006 spike là việc của owner) | T001–T005, T007 | `feature-07-image-discussion-phase-01-setup` | `a932943` | 🟡 đã có trên GitHub (kiểm 2026-12-22) (T006 cần owner) |
| 02 | Nền: 2 refactoring, media-svc tìm ảnh (Unsplash → Pexels, cache, hạn mức, tải byte), migration, `ImageFinder`, bộ nhớ tạm, ảnh trong `LlmProvider` | T008–T022 | `feature-07-image-discussion-phase-02-foundational` | `a4bb130` | 🟡 đã có trên GitHub (kiểm 2026-12-22) |
| 03 | US1: ảnh thật khi có ích (tool `show_image`, sự kiện `images`, thẻ ảnh, nhãn, ghi công, phóng to) | T023–T036 | `feature-07-image-discussion-phase-03-us1-pictures-when-helpful` | `d695b0f` | 🟡 đã có trên GitHub (kiểm 2026-12-22) |
| 04 | US3: "Ảnh khác" không lặp | T037–T040 | `feature-07-image-discussion-phase-04-us3-another-picture` | `aae5075` | 🟡 đã có trên GitHub (kiểm 2026-12-22) |
| 05 | US2: Image talk 3 bước, chủ đề, chỉ báo bước | T041–T052 | `feature-07-image-discussion-phase-05-us2-image-talk` | `bf63c9b` | 🟡 đã có trên GitHub (kiểm 2026-12-22) |
| 06 | US4: tải ảnh của mình, kiểm tra, xoá EXIF, không lưu | T053–T062 | `feature-07-image-discussion-phase-06-us4-own-photo` | `493e7ce` | 🟡 đã có trên GitHub (kiểm 2026-12-22) |
| 07 | US5: không tìm được ảnh thì nói nhẹ nhàng, dự phòng Pexels | T063–T068 | `feature-07-image-discussion-phase-07-us5-failures` | `737a659` | 🟡 đã có trên GitHub (kiểm 2026-12-22) |
| 08 | US6: cùng chủ đề không tìm lại, giới hạn theo người học, chặn `/api/media/images` | T069–T074 | `feature-07-image-discussion-phase-08-us6-reuse-private` | `dff6ea0` | 🟡 đã có trên GitHub (kiểm 2026-12-22) |
| 09 | Hoàn thiện: bộ 10 ảnh và 30 câu, script đo, ADR, smoke, coverage, ảnh báo cáo, converge | T075–T087 | `feature-07-image-discussion-phase-09-polish` | `ce84ad5` | 🟡 đã có trên GitHub (kiểm 2026-12-22) |

Task cần owner (khoá thật, người dùng thử): T084, T087. T006, T085, T086 đã đo xong.

## Phase 1 — Setup 🟡 (T001–T005, T007)

**Đã làm:**
- `packages/contracts/src/image.ts` thay chỗ giữ chỗ `ImageResult` của feature 001: `ImageCandidate`, `ImageCard` (ảnh stock hoặc ảnh tải lên — thẻ tải lên chỉ có `id`, `kind`, `kept: false`), `ImagesEvent`, `ImageStep` (1–4), 8 chủ đề Image talk, giới hạn, mã lỗi. `Message` có thêm `images` và `imageStep`; phiên có `imageTheme`; `CreateSessionRequest` có biến thể `image`; `turn:text` có `advanceStep`; luồng lượt có sự kiện `images`; socket có `image:upload` và `reply:images`.
- Để mọi service vẫn biên dịch: gateway chuyển tiếp `images` thành `reply:images`; conversation-svc tạm trả `images: []`, `imageStep: null`, `imageTheme: null` (điền ở phase 3 và 5); web và fixtures e2e có trường mặc định mới. `AVAILABLE_MODES` đã có `image` nhưng chưa có strategy (tạo phiên `image` vẫn 400 cho tới phase 5).
- Biến môi trường mới (media-svc: hai khoá ảnh, cache, thời gian chờ, giới hạn theo người học và theo từng dịch vụ; conversation-svc: thời gian chờ tool ảnh, `PICTURE_MEMORY_TTL_SEC` tối đa 7200, `PICTURE_MEMORY_MAX_BYTES`), ghi trong `.env.example` và `compose.yml`.
- `sharp` thêm vào conversation-svc. `scripts/make-image-fixtures.mjs` vẽ lại cùng một bộ ảnh nhỏ mỗi lần chạy (jpg, png, webp, jpg có GPS, file chữ đặt tên .jpg, jpg cụt, png khai báo 64 megapixel) và hai ảnh cho test trang web.
- Khung hai bộ câu (30 câu ý định, 10 ảnh) và test hình dạng; số lượng kiểm ở phase 9.

**Test những gì → cách test → kết quả mong đợi**

| # | Kiểm tra gì | Lệnh | Mong đợi |
|---|---|---|---|
| 1.1 | Hình dạng ảnh, giới hạn, sự kiện, `image:upload` (T002) | `npm run build --workspace=@echo-lingo/contracts; npm run test --workspace=@echo-lingo/contracts` | 201 test pass |
| 1.2 | Biến môi trường media-svc (T003) | `cd apps/media-svc; npx jest env-schema` | 25 test pass |
| 1.3 | Biến môi trường conversation-svc, TTL ảnh không quá 2 giờ (T004) | `npm run test --workspace=conversation-svc -- env-schema` | pass |
| 1.4 | Ảnh mẫu đúng như tên (T005) và khung bộ câu (T007) | `npm run test --workspace=conversation-svc -- image-fixtures image-sets` | pass |
| 1.5 | Ảnh mẫu tạo lại giống hệt | `node scripts/make-image-fixtures.mjs; git status --short apps/conversation-svc/test/fixtures/images` | không có thay đổi |
| 1.6 | Không service nào vỡ biên dịch hay test | `npm run typecheck; npx eslint .` | không lỗi; 31 cảnh báo (mức nền) |

**Chưa làm:** T006 (owner): thử gửi ảnh cho Gemini thật, cả ở lượt tool, ghi kết quả vào `research.md`.

**Checkpoint:** chưa có hành vi mới; chỉ có hình dạng dữ liệu, cấu hình và ảnh mẫu.

## Phase 2 — Nền 🟡 (T008–T022)

**Đã làm:**
- Hai refactoring của code 006 (ghi trong `docs/refactoring-log.md`): `VideoStore` → `MediaStore` (cùng `RedisMediaStore`, `MemoryMediaStore`, token `MEDIA_STORE`, một `StoreModule` dùng chung cho video và ảnh); khối "hạn chót + cầu dao" trong `ResilientVideoSearcher` tách thành `ResilientCall` dùng lại cho ảnh. Test 006 vẫn xanh.
- media-svc tìm ảnh (`src/images/`): luật lọc ảnh (ngang, rộng ≥ 1000, https đúng host của dịch vụ, có tên tác giả và link, tối đa 10, không trùng), adapter Unsplash và Pexels (mỗi bên một hàm ánh xạ), `ImageBudget` (giờ của người học, giờ của từng dịch vụ, số liệu trong ngày), các decorator Budgeted / LearnerLimited / Resilient / Fallback (Unsplash hết hạn mức hoặc lỗi hoặc rỗng thì sang Pexels; tổng 5 giây) / Cached (24 giờ, không lưu lỗi hay rỗng), `HttpImageFetcher` (chỉ https trên hai host ảnh, không theo redirect, ≤ 3 MB, 3 giây, chỉ jpeg/png/webp và byte đầu khớp loại), bản giả cho chạy cục bộ.
- Bốn route nội bộ `GET /images/search`, `GET /images/content`, `POST /images/report`, `GET /images/usage`; tham số `url` được che trong log. Thiếu mã người học trả 401 như route video.
- conversation-svc: migration `0006_images` (cột `sessions.image_theme`, `messages.image_step`, bảng `message_images` với các ràng buộc), đã chạy trên `conversation_db` ở máy; `MessageImageRepository` (Prisma + bộ nhớ, dùng chung một bộ test hợp đồng); `ImageFinder` (HTTP + bản giả); `PictureMemory` trong tiến trình (3 ảnh/phiên, giới hạn byte, tối đa 2 giờ, quét mỗi phút); `LlmRequest.pictures` (mô hình giả chỉ "nhìn thấy" khi được đưa ảnh; Gemini gửi ảnh nội tuyến, thử lại một lần không ảnh nếu bị từ chối).
- Chưa nối vào hội thoại: tool `show_image`, thẻ ảnh… làm ở phase 3.

**Test những gì → cách test → kết quả mong đợi**

| # | Kiểm tra gì | Lệnh | Mong đợi |
|---|---|---|---|
| 2.1 | Hai refactoring không đổi hành vi (T008, T009) | `cd apps/media-svc; npx jest` | 232 test pass (gồm các test video của 006) |
| 2.2 | Luật lọc ảnh, chuẩn hoá chủ đề, host được phép, bản giả (T010, T011) | `npx jest filter-candidates fake-image` | 38 pass |
| 2.3 | Adapter Unsplash và Pexels trên câu trả lời ghi sẵn: bình thường, rỗng, 403/429 hết hạn mức, 5xx, thiếu tên tác giả (T012, T013) | `npx jest unsplash pexels` | 16 pass |
| 2.4 | Hạn mức, decorator, fallback sang Pexels, cache 24 giờ không tìm lại (T014, T015) | `npx jest image-budget budgeted fallback cached-image resilient-image` | 31 pass |
| 2.5 | Tải ảnh an toàn: host lạ, http, userinfo, redirect, quá 3 MB, sai loại, quá giờ, 404 (T016) | `npx jest http-image` | 11 pass |
| 2.6 | Bốn route và log không lộ tham số `url` (T017) | `npx jest images.controller` rồi `npm run test --workspace=@echo-lingo/nest-common` | 15 pass; 77 pass |
| 2.7 | Migration khớp schema và các ràng buộc (T018) | `cd apps/conversation-svc; npx jest migration` | 7 pass |
| 2.8 | Kho ảnh trên PostgreSQL thật, gồm ràng buộc của cơ sở dữ liệu (T018, T019) | `npm run db:migrate:local`, đặt `CONVERSATION_DB_TEST_URL` (từ `.env`), `npm run test:int -- message-image` | 34 pass (cùng message-video) |
| 2.9 | Kho ảnh trong bộ nhớ, `ImageFinder`, `PictureMemory`, ảnh trong mô hình (T019–T022) | `npx jest message-image http-image picture-memory llm-pictures gemini-pictures` | pass |
| 2.10 | Không có gì vỡ | `npm run typecheck; npx eslint .` | không lỗi; 31 cảnh báo (mức nền) |

**Chưa làm / cần owner:** T006 (thử gửi ảnh cho Gemini thật, cả ở lượt tool). Các tên trường của Unsplash và Pexels viết theo tài liệu công khai, owner kiểm với khoá thật ở phase 9 (mỗi dịch vụ chỉ một hàm ánh xạ).

**Checkpoint:** chưa có hành vi nhìn thấy được; chạy `media-svc` không khoá sẽ dùng bản giả và ghi một cảnh báo.

## Phase 3 — US1: ảnh thật khi có ích 🟡 (T023–T036)

**Đã làm:**
- Quyết định nằm ở mô hình: tool `show_image(subjects, learner_asked)` nhận 1–3 chủ đề tiếng Anh, tìm song song qua media-svc, mỗi chủ đề lấy ảnh đầu tiên phiên này chưa xem. Kết quả trả cho mô hình: `ok` (chủ đề và mô tả của dịch vụ được trích như dữ liệu một dòng), `none`, `unavailable`, `limit`, `too_soon`, `exhausted`.
- Luật "không quá một câu trong ba" do server giữ: có ảnh trong một trong hai lượt trả lời gần nhất của đối tác và người học không nhờ thì tool trả `too_soon`.
- Đối tác thật sự nhìn ảnh: ảnh hiện tại đi kèm mỗi yêu cầu; ảnh vừa tìm đi kèm yêu cầu thứ hai của vòng tool, nên câu nói về ảnh khớp với ảnh. Không lấy được byte thì ảnh vẫn hiện nhưng mô hình được báo là không nhìn thấy và không được tả.
- Sự kiện `images` đi trước câu nói về ảnh và trước `done`; trả lời bị dừng giữa chừng không lưu thẻ; tải lại trang vẫn thấy ảnh (không bao giờ lộ địa chỉ báo cáo của Unsplash). Unsplash được báo ảnh đã hiển thị.
- Prompt `image.v1.md` (khi nào ảnh có ích, cách gọi tool, nói thật `learner_asked`, chỉ tả điều nhìn thấy, không nói người trong ảnh là ai, không tìm ảnh người cụ thể), `PROMPT_VERSION` 8.
- Gateway chuyển `images` thành `reply:images` cho mọi tab. Web: thẻ ảnh dưới tin nhắn của đối tác (một ảnh lớn hoặc hàng tối đa ba ảnh), dòng nguồn "Ảnh thật · Unsplash · tên" có liên kết ghi công, mô tả thay thế, phóng to bằng hộp thoại (Esc hoặc Đóng, tiêu điểm quay lại ảnh).
- Chưa có: nút **Ảnh khác** (phase 4), chế độ Image talk (phase 5), ảnh người học tự tải lên (phase 6), lời nói nhẹ nhàng cho từng loại lỗi (phase 7).

**Test những gì → cách test → kết quả mong đợi**

| # | Kiểm tra gì | Lệnh | Mong đợi |
|---|---|---|---|
| 3.1 | Trạng thái ảnh từ lịch sử và chọn ảnh chưa xem (T023, T029) | `cd apps/conversation-svc; npx jest image-state` | pass |
| 3.2 | Tool `show_image`: tách `;`, song song, trích dữ liệu, `too_soon`, `exhausted`, không trùng ảnh (T024, T031) | `npx jest show-image` | pass |
| 3.3 | Một lượt hội thoại hoàn chỉnh trên mô hình giả: sự kiện, lưu, tải lại, mô hình được đưa ảnh, ngừng giữa chừng (T025, T032, T033) | `npx jest image-turn` | 11 pass |
| 3.4 | Prompt có phần ảnh, đúng thứ tự, trích chủ đề an toàn (T030) | `npx jest image-prompt prompt-builder` | pass |
| 3.5 | Gateway chuyển `reply:images` đúng thứ tự (T026, T034) | `cd apps/api-gateway; npx jest image-relay` | 1 pass |
| 3.6 | Thư viện web: dòng nguồn, liên kết, mô tả thay thế, phóng to, store (T027) | `cd apps/web; npm test` | 228 pass |
| 3.7 | Trình duyệt: một ảnh có ghi công, phóng to và đóng, ba ảnh một hàng, không ảnh khi nói chuyện thường, không tìm thấy, tải lại (T028, T035, T036) | `cd apps/web; npx playwright test images --workers=2` | 6 pass |
| 3.8 | Không có gì vỡ | `npm run typecheck; npx eslint .; npx prettier --check apps packages scripts docs .github compose.yml note/progress` | không lỗi; 31 cảnh báo (mức nền) |

**Thử bằng tay (chạy `npm run dev:local` với mô hình giả, không cần khoá):** mở một cuộc trò chuyện, gõ `I want to visit Da Nang.` → dưới câu trả lời có một ảnh kèm dòng "Ảnh thật · Unsplash · Lan Pham" (ảnh giả từ media-svc), bấm vào ảnh để phóng to, Esc để đóng; gõ `I'm tired today.` → không ảnh; gõ `Let's talk about famous places in Paris.` hai lượt sau (hoặc nhờ "Can you show me a picture of ...") → ba ảnh một hàng. Với khoá thật, ảnh là ảnh thật của Unsplash hoặc Pexels.

**Chưa kiểm chứng:** mô hình Gemini thật chưa chạy (T006, owner): chưa biết nó có tự gọi `show_image` đúng lúc không và có nhìn ảnh ở lượt tool không.

**Checkpoint:** hỏi về một địa danh thì hiện ảnh có nhãn và ghi công; tải lại vẫn còn; nói chuyện thường không hiện ảnh.

## Phase 4 — US3: ảnh khác 🟡 (T037–T040)

**Đã làm:**
- Không thêm tool mới: "ảnh khác" là cùng lời gọi `show_image`. Prompt dặn gọi lại với chủ đề của ảnh đang hiện và `learner_asked` = `yes`; khi `exhausted` thì nói nhẹ là hết ảnh của chủ đề đó, gợi ý chủ đề khác, không gọi lại.
- Phía server đã có từ phase 3: lấy ảnh kế tiếp chưa xem, người học tự nhờ thì bỏ qua luật "không quá một câu trong ba", ảnh cũ vẫn lưu dưới tin nhắn của chúng.
- Web: nút **Ảnh khác** dưới tin nhắn đối tác mới nhất có ảnh thật (cả trang chỉ một nút), gửi câu cố định "Could you show me another picture, please?" như một lượt thường; tắt khi đối tác đang trả lời hoặc cuộc trò chuyện đã kết thúc.
- Chưa có: nút trong thanh Image talk (phase 5).

**Test những gì → cách test → kết quả mong đợi**

| # | Kiểm tra gì | Lệnh | Mong đợi |
|---|---|---|---|
| 4.1 | Ba lần xin ảnh khác ra ba ảnh khác nhau cùng chủ đề; hết ảnh thì nói hết và gợi ý; ảnh cũ vẫn lưu; không trùng giữa các chủ đề (T037, T039) | `cd apps/conversation-svc; npx jest another-image` | 5 pass |
| 4.2 | Nút: tin nhắn nào có nút, khi nào bấm được, câu gửi đi (T040) | `cd apps/web; npm test` | 232 pass |
| 4.3 | Trình duyệt: bấm Ảnh khác → câu cố định, ảnh mới, ảnh cũ còn, nút chuyển xuống tin mới; sau ảnh cuối đối tác nói hết ảnh (T038) | `npx playwright test images --workers=2` | 8 pass |
| 4.4 | Không có gì vỡ | `npm run typecheck; npx eslint .; npx prettier --check apps packages scripts docs .github compose.yml note/progress` | không lỗi; 31 cảnh báo (mức nền) |

**Thử bằng tay (mô hình giả):** gõ `I want to visit Da Nang.`, bấm **Ảnh khác** vài lần: mỗi lần một ảnh khác của bãi biển; sau khi hết ảnh (mặc định 4 ảnh mỗi chủ đề) đối tác nói không còn và gợi ý xem thứ khác.

**Checkpoint:** mở một ảnh, bấm Ảnh khác hai lần, thấy hai ảnh mới và không lặp.

## Phase 5 — US2: nói về bức ảnh theo ba bước 🟡 (T041–T052)

**Đã làm:**
- Chế độ **Image talk** (`mode = image`): thẻ trên "Luyện nói" với 8 chủ đề, **Bất ngờ** (chủ đề khác lần Image talk trước) và **Dùng ảnh của tôi**. Bấm một lựa chọn là mở cuộc trò chuyện; bạn AI mở đầu bằng một ảnh thật do server chọn và hỏi câu đầu tiên về điều có trong ảnh.
- Server quyết định bước, mô hình không tự quyết: Mô tả → Đoán → Ý kiến → Kết thúc, mỗi bước hai câu hỏi, bước cuối giữ nguyên. Bước được lưu trên mỗi tin nhắn của đối tác nên tải lại vẫn đúng và chỉ báo luôn khớp với câu hỏi.
- Câu hỏi theo trình độ: A1–A2 ngắn và cụ thể; B1 trở lên hỏi lý do, chi tiết, so sánh. Khi người học tả sai, đối tác nhắc lại câu đúng trong lời đáp; khi người học nói điều không có trong ảnh, đối tác chỉ nhẹ nhàng điều đang thấy.
- Không tìm được ảnh, không tải được ảnh hoặc hết hạn mức: cuộc trò chuyện vẫn bắt đầu, lời mở đầu nói nhẹ nhàng là chưa có ảnh và gợi ý xin ảnh khác hoặc dùng ảnh của mình. Chủ đề lạ bị từ chối (400).
- Web: ảnh đang nói được ghim lớn ở đầu, chỉ báo bốn bước (bước hiện tại được đánh dấu), nút **Ảnh khác** (ảnh mới, về bước 1, ảnh cũ vẫn còn trong cuộc trò chuyện) và **Sang bước tiếp** (chỉ báo nhảy ngay, không cần đợi câu hỏi viết xong; tắt ở bước kết thúc).
- Chưa có: tải ảnh của chính bạn (phase 6; nút "Dùng ảnh của tôi" hiện mới chỉ mở cuộc trò chuyện mời bạn gửi ảnh), lời nói nhẹ nhàng riêng cho từng loại lỗi (phase 7).

**Test những gì → cách test → kết quả mong đợi**

| # | Kiểm tra gì | Lệnh | Mong đợi |
|---|---|---|---|
| 5.1 | Quy tắc bước (hai câu hỏi mỗi bước, nhảy bước, ảnh mới về bước 1, tin nhắn bị dừng không tính) (T041) | `cd apps/conversation-svc; npx jest image-step` | pass |
| 5.2 | Chỉ dẫn của chế độ cho từng bước và từng trình độ, chỉ nói điều thấy được (T042) | `npx jest image-talk-mode` | pass |
| 5.3 | Chủ đề: tám chủ đề có chủ đề con hợp lệ, Bất ngờ khác lần trước (T046) | `npx jest image-themes` | pass |
| 5.4 | Cả cuộc trò chuyện trên mô hình giả: mở đầu có ảnh, chủ đề, own, không có ảnh, chủ đề lạ, bước 1→4, Sang bước tiếp, sửa lỗi, chỉ nhẹ điều không có trong ảnh, Ảnh khác về bước 1 (T043) | `npx jest image-talk-session` | 21 pass |
| 5.5 | Gateway chuyển `advanceStep` (T044) | `cd apps/api-gateway; npx jest advance-step` | 3 pass |
| 5.6 | Thư viện bước ở web (T052) | `cd apps/web; npm test` | 241 pass |
| 5.7 | Trình duyệt: thẻ Image talk, ảnh ghim, chỉ báo theo 4 bước, Sang bước tiếp, Ảnh khác, tải lại (T045) | `npx playwright test image-talk --workers=2` | 9 pass |
| 5.8 | Lưu theo chủ đề gần nhất trên PostgreSQL thật | `cd apps/conversation-svc; npm run test:int` (có `CONVERSATION_DB_TEST_URL`) | 57 pass, 3 bỏ qua |
| 5.9 | Không có gì vỡ | `npm run typecheck; npx eslint .; npx prettier --check apps packages scripts docs .github compose.yml note/progress` | không lỗi; 31 cảnh báo (mức nền) |

**Thử bằng tay (`npm run dev:local`, mô hình giả):** vào "Luyện nói", bấm chủ đề "Chợ và mua bán" → ảnh chợ ghim ở đầu, chỉ báo "Mô tả"; trả lời hai lần → "Đoán"; bấm **Sang bước tiếp** → chỉ báo nhảy ngay sang "Ý kiến"; bấm **Ảnh khác** → ảnh mới và chỉ báo về "Mô tả", ảnh cũ nằm dưới tin nhắn của nó; gõ `There are many boat and people sell fruit.` → đối tác nhắc lại "many boats" trong câu hỏi; gõ `I see a dog.` → đối tác nói nhẹ là không thấy con chó trong ảnh.

**Chưa kiểm chứng:** Gemini thật chưa chạy (T006, owner): chưa biết nó có bám đúng chỉ dẫn từng bước, có nhìn đúng ảnh và có nhắc lại câu đúng không.

**Checkpoint:** chọn một chủ đề, đi hết ba bước tới phần kết thúc, bấm Ảnh khác và về bước 1; tải lại vẫn đúng bước và đúng ảnh.

## Phase 6 — US4: ảnh của chính bạn 🟡 (T053–T062)

**Đã làm:** nút "Thêm ảnh của bạn" cạnh ô nhập, xem trước ảnh kèm lời nhắn không bắt buộc và lời nhắc một lần ("ảnh không được lưu trên máy chủ"). Máy chủ đọc định dạng từ byte, từ chối trên 5 MB, mã hoá lại bằng `sharp` (xoay, tối đa 1568 px, không giữ EXIF/GPS); byte chỉ nằm trong bộ nhớ tạm của `conversation-svc` và bị xoá khi kết thúc cuộc trò chuyện. PostgreSQL chỉ giữ dấu `{kind: 'upload'}`. Tải lại trang chỉ còn dòng "Ảnh của bạn · không được lưu trên máy chủ". Dùng được ở mọi chế độ.

| # | Kiểm tra | Lệnh | Mong đợi |
|---|---|---|---|
| 6.1 | Kiểm tra và mã hoá ảnh, không lộ EXIF, không lưu byte (T053–T055) | `cd apps/conversation-svc; npx jest image-upload upload-privacy` | pass |
| 6.2 | Gateway chuyển ảnh, từ chối ảnh lớn/sai loại, giới hạn lượt (T056) | `cd apps/api-gateway; npx jest image-upload` | pass |
| 6.3 | Trình duyệt: xem trước, lời nhắc một lần, từ chối cục bộ không gửi gì, tải lại (T057) | `cd apps/web; npx playwright test upload` | pass |

**Chưa kiểm chứng:** Gemini thật chưa nhìn ảnh người học (T006, owner).

## Phase 7 — US5: không có ảnh thì nói nhẹ nhàng 🟡 (T063–T068)

**Đã làm:** các kết quả `missing`, `none`, `unavailable`, `limit` của `show_image` đều kết thúc bằng lời của đối tác, không nêu tên dịch vụ; Image talk mở đầu không có ảnh gợi ý ảnh khác, chủ đề khác hoặc ảnh của bạn; ảnh không tải được vẫn giữ khung, nhãn và nguồn, kèm "Ảnh này không còn hiển thị được".

| # | Kiểm tra | Lệnh | Mong đợi |
|---|---|---|---|
| 7.1 | Dự phòng giữa hai dịch vụ ảnh (T063) | `cd apps/media-svc; npx jest image-fallback` | 7 pass |
| 7.2 | Các trạng thái lỗi từ đầu đến cuối (T064) | `cd apps/conversation-svc; npx jest image-failures` | pass |
| 7.3 | Ảnh 404 giữ khung và hội thoại tiếp tục (T065) | `cd apps/web; npx playwright test images` | pass |

## Phase 8 — US6: dùng lại kết quả, tìm riêng tư 🟡 (T069–T074)

**Đã làm:** cùng chủ đề (đã chuẩn hoá) chỉ tìm một lần; người học bị giới hạn 20 lần tìm thật mỗi giờ (trúng cache không tính); `/api/media/images/*` trả 404 cho trình duyệt; báo cáo dùng ảnh Unsplash gửi một lần mỗi ảnh, không chặn câu trả lời.

| # | Kiểm tra | Lệnh | Mong đợi |
|---|---|---|---|
| 8.1 | Cache, hạn mức, số liệu usage (T069, T074) | `cd apps/media-svc; npx jest images.service` | 4 pass |
| 8.2 | Gateway chặn đường tìm ảnh (T070) | `cd apps/api-gateway; npx jest media-images-routes` | pass |
| 8.3 | Báo cáo dùng ảnh (T071, T072) | `cd apps/conversation-svc; npx jest image-report` | pass |

## Phase 9 — Hoàn thiện 🟡 (T075–T083)

**Đã làm:** bộ 10 ảnh và 30 câu đánh giá, script `eval-image-*`, `measure-images`, `smoke-images` (có bước CI), ngưỡng coverage 70 % cho `src/images`, ADR 0016, ảnh báo cáo `007-*.png`. Mới chạy trên mô hình giả.

| # | Kiểm tra | Lệnh | Mong đợi |
|---|---|---|---|
| 9.1 | Script đo và đánh giá | `npm run test:scripts` | 78 pass |
| 9.2 | Coverage | `cd apps/media-svc; npm run test:coverage` (và `apps/conversation-svc`) | trên 70 % |
| 9.3 | Cổng cuối | `npm run typecheck; npx eslint .; npx prettier --check apps packages scripts docs .github compose.yml note/progress` | 0 lỗi, 31 cảnh báo (mức nền) |

**Chưa làm / chưa kiểm chứng:** số liệu với Gemini, Unsplash, Pexels thật và bài thử hành lang (T084–T087) thuộc owner.

## Hướng dẫn test

Điền sau mỗi phase. Kịch bản chạy tay đầy đủ nằm ở `specs/007-image-discussion/quickstart.md` (tám mục: ảnh khi có ích, ảnh khác, Image talk, ảnh của mình, không tìm được ảnh, tái dùng và hạn mức, khoá thật, test tự động).

## Nhật ký chạy quickstart

Chạy lại từ đầu ngày 2026-12-22 (T082) cho mục 1–6: trình duyệt Chromium trên trang thật (`next dev`), gateway và các service bản build, database và Redis tạm trống, `LLM_PROVIDER=fake`, tìm ảnh giả. Ảnh của Unsplash/Pexels được thay bằng một tệp mẫu trong trình duyệt. **23/23 bước đạt** sau khi sửa các lỗi ở dưới. Bản ghi cũ (20/20, do công cụ khác ghi) được thay bằng bảng này.

| Mục | Kiểm tra | Kết quả |
|---|---|---|
| 1 | Đà Nẵng → 1 ảnh, nhãn nguồn, link tác giả, phóng to; câu thường → 0 ảnh; Paris → 3 ảnh cạnh nhau; tải lại giữ nguyên 7 ảnh | Đạt |
| 2 | **Ảnh khác** 2 lần không lặp; hết 4 ảnh thì gợi ý chủ đề khác; cả chủ đề chỉ 1 lượt tìm | Đạt |
| 3 | Bước 1 → 2 → 3 → kết thúc; câu sửa mẫu; **Sang bước tiếp** chuyển ngay; **Ảnh khác** ở bước 3 quay về bước 1 | Đạt sau khi sửa |
| 4 | Thông báo lần đầu; từ chối 9 MB, PDF (tại trang) và tệp chữ đổi tên (tại máy chủ, sau khi bấm gửi); Lịch sử chỉ còn dòng "không được lưu"; database chỉ giữ loại ảnh; MinIO, thư mục tạm và log không có ảnh | Đạt sau khi sửa |
| 5 | Không có ảnh; tắt media-svc rồi nói tiếp; dịch vụ đầu lỗi → ảnh từ Pexels | Đạt |
| 6 | `measure-images.mjs`: 0 lượt tìm khi hỏi lại; gateway trả 404; chủ đề thứ 21 bị từ chối nhẹ nhàng, người khác vẫn có ảnh; hết 45 lượt Unsplash trong giờ thì sang Pexels | Đạt sau khi sửa |

Lỗi tìm thấy và đã sửa:

1. Image talk ở màn hình 1366×768 và điện thoại: ảnh ghim chiếm hết chỗ, khung tin nhắn cao 0 px. Ảnh giờ nhỏ theo chiều cao màn hình, khung tin nhắn có chiều cao tối thiểu; có test e2e.
2. Thông báo trước khi gửi ảnh thiếu ý "đừng gửi thứ không muốn chia sẻ" (FR-028) và không xem lại được sau ảnh đầu (US4, kịch bản 5).
3. Ảnh giả của Pexels trùng mã giữa các chủ đề có tên dài bằng nhau; câu sửa mẫu của model giả lệch spec.
4. (Tìm thấy sau đó, khi CI của `2c183ab` đỏ) Phóng to ảnh lúc bạn AI còn đang trả lời: ảnh tự đóng khi câu trả lời kết thúc, vì bong bóng đang viết và bong bóng đã lưu là hai phần tử khác nhau. Giờ là một; có test e2e.

`smoke-images.mjs` không đọc được ảnh mà model nhận, nên việc xoá EXIF/GPS (mục 4.5) do `image-upload.validator.spec.ts` chứng minh.

## Đo với Gemini thật (2026-12-22)

- T006: Gemini nhận ảnh ở lượt thường và ở lượt có kết quả tool.
- T085 (SC-001): **đạt**, 9/10 câu mở đầu nhắc điều thấy được, 9/10 lần chỉ ra chi tiết sai, 0 lần bịa; 1 ảnh hỏng do Google trả 503. Lần đo đầu chỉ được 1/10 câu mở đầu, đã sửa lời dặn; vài nhãn của bộ ảnh ghi sai cũng đã sửa.
- T086 (SC-002): **đạt sát nút** ngày 2026-12-24, đủ 30 câu: 8/10 câu cần ảnh có ảnh (cần 8), 0/20 câu thường có ảnh. Prompt cũ 7/10.

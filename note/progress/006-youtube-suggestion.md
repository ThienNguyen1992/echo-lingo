# 006 · youtube-suggestion

> Spec: `specs/006-youtube-suggestion/` (gitignored) · Backlog: `tasks/07-youtube-suggestion.md`, `note/FEATURES.md` mục 4
> Mục tiêu: khi người học nói thẳng hoặc ngầm muốn xem video, đối tác AI hỏi trước, đồng ý thì hiện 1–3 thẻ video YouTube thật (tiếng Anh, nhúng được, an toàn, ≤ 20 phút) ngay trong hội thoại; xem xong được hỏi một câu mở. Việc nhận ra ý định do mô hình quyết bằng function calling, không dò từ khoá.
> Phụ thuộc: 003 (hội thoại), 002 (cấp độ), 004–005 (giọng, socket), khung media-svc. Nên xong trước 007.
> Xong khi: câu thường như “I like pho” không mở video; hỏi → đồng ý → thẻ thật; từ chối thì không thẻ; cùng chủ đề trong 24 giờ không tìm lại; lỗi thì đối tác nói nhẹ nhàng; đo trên 30 câu: recall ≥ 85 %, precision ≥ 90 %.
> Trạng thái: 🟡 specify ✅ clarify ✅ (2 câu) plan ✅ tasks ✅ (64 task) analyze ✅ · implement: phase 1–8 đã push (converge xong 2026-12-22; còn T059, T063 cần khoá YouTube).

## Các phase

64 task, 8 phase (`specs/006-youtube-suggestion/tasks.md`). MVP = phase 1, 2, 3. Phase 4–7 độc lập nhau sau phase 3.

| Phase | Nội dung | Task | Branch | Commit | Trạng thái |
|---|---|---:|---|---|---|
| 01 | Setup: contracts, biến môi trường, khung bộ câu (T004 spike là việc của owner) | T001–T003, T005 | `feature-06-youtube-suggestion-phase-01-setup` | `ede25f1` | ✅ đã push 2026-12-16 |
| 02 | Nền: migration, media-svc tìm video + cache + hạn mức, `VideoFinder`, tool trong `LlmProvider` | T006–T017 | `feature-06-youtube-suggestion-phase-02-foundational` | `19d0f4c` | ✅ đã push 2026-12-16 |
| 03 | US1: đề nghị video rồi hiện thẻ khi đồng ý (2 tool, sự kiện `videos`, thẻ ở web) | T018–T031 | `feature-06-youtube-suggestion-phase-03-us1-offer-and-cards` | `42803d5` | ✅ đã push 2026-12-16 |
| 04 | US2: nói bình thường hoặc từ chối thì không mở video | T032–T036 | `feature-06-youtube-suggestion-phase-04-us2-no-accidental-video` | `1f423ec` | ✅ đã push 2026-12-16 |
| 05 | US3: xem ngay trong hội thoại rồi được hỏi một câu mở | T037–T044 | `feature-06-youtube-suggestion-phase-05-us3-watch-and-talk` | `0251c40` | ✅ đã push 2026-12-16 |
| 06 | US4: không có video hoặc dịch vụ lỗi thì nói nhẹ nhàng | T045–T049 | `feature-06-youtube-suggestion-phase-06-us4-failures` | `16ccefc` | ✅ đã push 2026-12-16 |
| 07 | US5: cùng chủ đề không tốn lượt tìm thứ hai, chặn `/api/media/videos` | T050–T054 | `feature-06-youtube-suggestion-phase-07-us5-reuse` | `1fe6b58` | ✅ đã push 2026-12-16 |
| 08 | Hoàn thiện: bộ 30 câu, script đo, ADR, smoke, ảnh, converge | T055–T064 | `feature-06-youtube-suggestion-phase-08-polish` | `fa311da` | ✅ đã push 2026-12-16 |

## Phase 1 — Setup 🟡 (T001–T003, T005)

**Đã làm:**
- `packages/contracts/src/video.ts`: `VideoCard`, `VideoCandidate`, `VideoSearchResult`, `VideoUsage`, `VideosEvent`, `VideoWatched`, `VideoTopic`, `VIDEO_LIMITS`, `VIDEO_ERROR_CODES`. `Message` có thêm `videos` và `videoOffer`; luồng lượt có sự kiện `videos`; socket có `reply:videos` và `video:watched`; thêm mã lỗi `FOLLOW_UP_DONE`. Mã video chỉ nhận đúng bảng chữ của YouTube, ảnh chỉ nhận từ `https://i.ytimg.com`.
- Thay chỗ giữ chỗ cũ `VideoResult` và sự kiện `attachment:video` (feature 001, chưa ai dùng).
- Biến môi trường: media-svc có `YOUTUBE_API_KEY` (để trống = dùng bộ tìm giả), `VIDEO_CACHE_TTL_SEC`, `VIDEO_SEARCH_TIMEOUT_MS`, `VIDEO_SEARCHES_PER_LEARNER_PER_HOUR`, `VIDEO_DAILY_UNIT_LIMIT`; conversation-svc có `MEDIA_SVC_URL` (nay bắt buộc) và `VIDEO_TOOL_TIMEOUT_MS`.
- Khung `video-intent-set.json` (rỗng, điền ở phase 8) và test hình dạng.
- Để mọi service vẫn biên dịch: `toMessage` trả `videos: []`, `videoOffer: null` tạm thời; gateway chuyển tiếp `videos` thành `reply:videos`.

**Test những gì → cách test → kết quả mong đợi**

| # | Kiểm tra gì | Lệnh | Mong đợi |
|---|---|---|---|
| 1.1 | Hình dạng video, giới hạn, sự kiện (T002) | `npm run build --workspace=@echo-lingo/contracts; npm run test --workspace=@echo-lingo/contracts` | 165 test pass |
| 1.2 | Biến môi trường của media-svc (T003) | `cd apps/media-svc; npx jest` | 14 test pass |
| 1.3 | Biến môi trường của conversation-svc (T003) | `npm run test --workspace=conversation-svc -- env-schema` | 11 test pass |
| 1.4 | Khung bộ câu ý định (T005) | `npm run test --workspace=conversation-svc -- video-intent` | 3 test pass |
| 1.5 | Không service nào vỡ biên dịch | `npm run typecheck; npx tsc --noEmit -p apps/conversation-svc/tsconfig.json` (và api-gateway, media-svc, user-svc) | không lỗi |

**Chưa làm:** T004 (owner): thử function calling với khoá Gemini thật, ghi vào `research.md` (có phải gửi lại `thoughtSignature`, thời điểm `functionCall`, độ trễ lần gọi thứ hai).

**Checkpoint:** chưa có hành vi mới; chỉ có hình dạng dữ liệu và cấu hình.

## Phase 2 — Nền 🟡 (T006–T017)

**Đã làm:**
- **media-svc** (`apps/media-svc/src/videos/`): `GET /videos/search?q&level` và `GET /videos/usage` (nội bộ, gateway chặn ở phase 7). Chuỗi bọc: cache 24 giờ → ngắt mạch + timeout → ngân sách (đơn vị trong ngày, lượt tìm mỗi giờ của từng người học) → YouTube thật (có `YOUTUBE_API_KEY`) hoặc bộ tìm giả (không khoá). Cache trúng không tốn hạn mức; kho Redis lỗi thì từ chối (đóng an toàn). Chọn video theo cấp độ: video quá dài so với cấp thì xếp sau, không có phụ đề xếp sau, tối đa 3, loại video ngoài 1–1200 giây.
- **conversation-svc**: migration `0005_videos` (bảng `message_videos`, cột `messages.video_offer_topic`, các ràng buộc) đã áp lên DB cục bộ; `MessageVideoRepository` (Prisma và bộ nhớ, cùng một bộ test hợp đồng; đánh dấu “đã hỏi tiếp” đúng một lần).
- **`VideoFinder`** (cổng) + adapter HTTP gọi media-svc (chỉ gửi chủ đề, cấp độ và mã người học; log không có chủ đề) + bản giả.
- **Tool trong `LlmProvider`**: `tools`, `toolResult`, sự kiện `tool_call`; adapter Gemini khai báo hàm, đọc `functionCall`, gửi lại lượt của mô hình cùng `functionResponse`; bản giả có kịch bản gọi hai tool; Ollama bỏ qua tool. `ConversationToolRegistry`: tool lạ, lỗi hoặc quá chậm → mô hình nhận `unavailable`, bấm Dừng thì đi qua.
- Chưa nối vào lượt hội thoại: việc đó là phase 3.

**Test những gì → cách test → kết quả mong đợi**

| # | Kiểm tra gì | Lệnh | Mong đợi |
|---|---|---|---|
| 2.1 | Tìm video, cache, ngân sách, ngắt mạch, HTTP của media-svc (T007–T012) | `cd apps/media-svc; npx jest` | 86 test pass |
| 2.2 | Migration 0005 (T006) | `npm run test --workspace=conversation-svc -- migration` | 6 test pass |
| 2.3 | Kho thẻ video trong bộ nhớ (T013) | `npm run test --workspace=conversation-svc -- message-video` | 8 test pass |
| 2.4 | Kho thẻ video trên PostgreSQL thật (T013) | `cd apps/conversation-svc; npm run db:migrate:local`, rồi đặt `CONVERSATION_DB_TEST_URL` (từ `.env`) và `npm run test:int -- message-video` | 10 test pass |
| 2.5 | `VideoFinder`, tool, Gemini, registry (T014–T017) | `npm run test --workspace=conversation-svc -- http-video fake-llm gemini tool-registry` | pass hết |
| 2.6 | Toàn bộ | `npm run test --workspace=conversation-svc; npx eslint .; npx prettier --check apps packages scripts docs .github compose.yml` | 641 test pass; 0 lỗi eslint; prettier sạch |
| 2.7 | Thử tay media-svc (tuỳ chọn) | chạy media-svc không đặt `YOUTUBE_API_KEY`, gọi `GET /videos/search?q=how%20pho%20is%20made&level=A2` với header `x-user-id` | trả 1–3 video giả, lần hai `source: cache` |

**Chưa làm:** T004 (owner, thử function calling với khoá Gemini thật; adapter hiện viết theo tài liệu và sẽ sửa sau lần thử). Ghi chú: bộ đếm trong Redis là các khoá số riêng (`media:quota:<ngày>:units|searches|hits`), không phải một hash như bản nháp đầu của `data-model.md` (đã sửa tài liệu).

**Checkpoint:** có đủ các khối cho phase 3; chưa có hành vi nào người dùng thấy.

## Phase 3 — US1: đề nghị video rồi hiện thẻ 🟡 (T018–T031)

**Đã làm:**
- **Hỏi trước**: đối tác viết câu hỏi “Would you like to watch …?” và gọi `offer_video(topic)`; tool chỉ lưu chủ đề vào tin nhắn đối tác (`video_offer_topic`), không tìm gì. Người học đồng ý thì mô hình gọi `suggest_youtube_video()`: máy chủ tìm theo chủ đề **đã lưu** (không nhận chủ đề do mô hình đưa), không có lời mời đang chờ thì trả `no_offer` và không tìm.
- **Trạng thái lời mời** đọc từ lịch sử (`buildVideoState`): lời mời đang chờ, và các chủ đề đã bị từ chối trong 8 tin gần nhất.
- **Lượt hội thoại**: bước tạo câu trả lời khai báo tool, chạy tối đa một vòng tool, sự kiện `videos` đến trang **trước** câu nói về video; thẻ lưu cùng tin nhắn (trả lời bị dừng hoặc lỗi thì không lưu lời mời lẫn thẻ). Lượt nói (giọng) dùng cùng chuỗi bước. Tải lại phiên vẫn thấy thẻ.
- **Prompt** phiên bản 7 có thêm `video.v1.md`; chỉ thêm vào câu trả lời, không vào câu mở đầu.
- **Gateway** chuyển tiếp `reply:videos` cho mọi tab (đã tách `relayEvent`, hết cảnh báo 62 dòng).
- **Web**: thẻ video (ảnh không gửi referrer, tiêu đề, kênh, độ dài, “Phát”, “Mở trên YouTube”); trình phát chỉ tạo khi bấm “Phát”. Chưa có sự kiện “xem xong” (phase 5).

**Test những gì → cách test → kết quả mong đợi**

| # | Kiểm tra gì | Lệnh | Mong đợi |
|---|---|---|---|
| 3.1 | Trạng thái lời mời, hai tool, prompt (T018, T019, T024) | `npm run test --workspace=conversation-svc -- video-state video-tools video-prompt` | pass hết |
| 3.2 | Một lượt đầy đủ trên mô hình giả: lời mời không có thẻ, đồng ý có thẻ, tải lại, lượt nói (T020) | `npm run test --workspace=conversation-svc -- video-turn` | 7 test pass |
| 3.3 | Gateway chuyển `reply:videos` đúng thứ tự (T021) | `npm run test --workspace=api-gateway -- video-relay` | 1 test pass |
| 3.4 | Store và hàm định dạng ở web (T029, T030) | `npm run test --workspace=web` | 201 test pass |
| 3.5 | Trình duyệt thật với gateway giả (T022) | `cd apps/web; npx playwright test videos --workers=2` | 3 test pass |
| 3.6 | Toàn bộ | `npm run test --workspace=conversation-svc` (673), `npx eslint .` (0 lỗi), `npx prettier --check apps packages scripts docs .github compose.yml` | sạch |
| 3.7 | Thử tay trên máy (tuỳ chọn, mô hình giả): chạy stack với `LLM_PROVIDER=fake`, mở một cuộc trò chuyện, gõ “I wonder what it looks like when people make pho.” | — | đối tác hỏi có muốn xem video không, chưa có thẻ; gõ “Yes, please.” thì hiện thẻ (video giả vì không có `YOUTUBE_API_KEY`) |

**Chưa làm / lưu ý:** T004 (owner, function calling với Gemini thật); phần CSP của T031 không áp dụng vì `next.config.ts` chưa có CSP (nếu thêm CSP thì cần `img-src i.ytimg.com`, `frame-src www.youtube-nocookie.com`); chưa thử Gemini thật nên việc mô hình tự quyết định hỏi/gọi tool mới được kiểm bằng mô hình giả.

**Checkpoint:** lời mời → đồng ý → thẻ → tải lại, trên mô hình giả. Đạt.

## Phase 4 — US2: không tự mở video 🟡 (T032–T036)

**Đã làm:**
- Test chứng minh 20 câu thường (sở thích, kỷ niệm, câu có chữ “video”, “watch”, “YouTube”) không tạo lời mời, không thẻ, **0 lần tìm** (SC-002). Cả hai tool luôn được khai báo; quyết định là của mô hình, không dò từ khoá trong code.
- Từ chối (“No, thanks”) hoặc nói sang chuyện khác sau lời mời: không tìm, không thẻ; “yes” về chuyện khác sau đó không dùng lời mời cũ; chủ đề đã từ chối nằm trong chỉ dẫn của 3 tin tiếp theo của người học rồi tự quên (đọc từ lịch sử, không thêm trạng thái).
- “Show me a video” không nêu chủ đề → đối tác hỏi muốn xem về gì, chưa có lời mời; muốn xem bằng tiếng Việt → lời mời bằng tiếng Anh, đồng ý bằng tiếng Việt vẫn hiểu.
- `video.v1.md` thêm quy tắc tiếng Việt và “không mời lại trong 3 tin kế tiếp”; bảng tool giả có thêm các ca trên.

**Test những gì → cách test → kết quả mong đợi**

| # | Kiểm tra gì | Lệnh | Mong đợi |
|---|---|---|---|
| 4.1 | 20 câu thường không mở video (T032) | `npm run test --workspace=conversation-svc -- video-no-trigger` | 2 test pass |
| 4.2 | Từ chối và hết hạn lời mời (T033) | `npm run test --workspace=conversation-svc -- video-decline` | 6 test pass |
| 4.3 | Không có chủ đề, tiếng Việt (T034) | `npm run test --workspace=conversation-svc -- video-no-topic` | 5 test pass |
| 4.4 | Trình duyệt: từ chối không có thẻ (T035) | `cd apps/web; npx playwright test videos --workers=2` | 4 test pass |
| 4.5 | Toàn bộ | `npm run test --workspace=conversation-svc` (686), `npx eslint .` (0 lỗi, 31 cảnh báo), prettier | sạch |

**Lưu ý:** mới kiểm bằng mô hình giả; độ chính xác thật (precision, recall trên bộ 30 câu) đo ở phase 8 sau khi làm T004. Playwright dừng ở hai tin nhắn vì proxy socket của mock mất kết nối sau vài giây ở bài dài; ca “yes sau đó” đã có ở conversation-svc.

**Checkpoint:** không có gì tự mở; từ chối được tôn trọng. Đạt trên mô hình giả.

## Phase 5 — US3: xem ngay trong hội thoại rồi nói tiếp 🟡 (T037–T044)

**Đã làm:**
- conversation-svc: route nội bộ `POST /sessions/:id/video-follow-ups` chạy một pipeline riêng (kiểm thẻ → nạp lịch sử → đọc giọng → đánh dấu thẻ → sinh câu hỏi → lưu). Không có tin nhắn của người học, không thêm lượt; một câu trả lời một lúc cho mỗi phiên; Dừng giữ phần câu hỏi đã viết ở trạng thái “stopped”.
- Câu hỏi chỉ dựa trên tiêu đề, kênh, mô tả của video (đưa vào prompt như **dữ liệu trích dẫn**), hỏi một câu mở về cảm nhận; không khẳng định nội dung video, không kiểm tra kiến thức (`video-follow-up.v1.md`).
- Gateway: sự kiện `video:watched` được kiểm tra, tính chung giới hạn tin nhắn/phút với `turn:text`, chuyển tiếp sang route trên và đẩy câu trả lời cho mọi tab.
- Web: bấm “Phát” mới tải script YouTube và tạo trình phát (chưa bấm thì không có frame, không có request nào); hết video hoặc bấm “Đã xem xong” thì báo đã xem **một lần**; trình phát không tải được thì hiện ghi chú và vẫn có link “Mở trên YouTube”.

**Test những gì → cách test → kết quả mong đợi**

| # | Kiểm tra gì | Lệnh | Mong đợi |
|---|---|---|---|
| 5.1 | Câu hỏi sau khi xem, lỗi 404/409, Dừng (T037) | `npm run test --workspace=conversation-svc -- video-follow-up` | 8 test pass |
| 5.2 | `video:watched` ở gateway (T038) | `cd apps/api-gateway; npx jest video-watched` | 6 test pass |
| 5.3 | Hàm thuần của web (T039) | `npm run test --workspace=web` | 207 test pass |
| 5.4 | Trình duyệt: Phát, hết video, “Đã xem xong”, chưa phát thì không hỏi, không tải được (T040) | `cd apps/web; npx playwright test videos --workers=2` | 8 test pass |
| 5.5 | Toàn bộ | conversation-svc 694, api-gateway 88, contracts 165; `npx eslint .` (0 lỗi, 31 cảnh báo); prettier | sạch |

**Lưu ý:** Playwright dùng bản giả của YouTube IFrame API và model giả; chưa chạy trình phát YouTube thật và Gemini thật (sẽ thử ở phase 8 cùng T004). Chưa có Content-Security-Policy trong `next.config.ts` nên không có gì để mở `frame-src`/`script-src`; việc thêm CSP để lại cho phase hoàn thiện.

**Checkpoint:** xem rồi nói tiếp. Đạt trên model giả và trình phát giả.

## Phase 6 — US4: trả lời nhẹ nhàng khi không có video 🟡 (T045–T049)

**Đã làm:**
- Phần lớn US4 đã có từ phase 2–3 (trạng thái `none`/`unavailable`, giới hạn giờ gộp vào “không dùng được”, thời hạn 8 giây của tool). Phase này chứng minh đầu–cuối: không tìm thấy, tìm lỗi, hết lượt, dịch vụ không trả lời, tool ném lỗi đều thành lời nói tự nhiên, không có thẻ, không lưu thẻ, lượt vẫn xong và tin sau vẫn chạy.
- Tìm lỗi không bị nhớ: hỏi lại + đồng ý thì tìm lại (FR-013). Log không chứa chủ đề, tiêu đề, kênh hay lời người học (FR-029).
- Giới hạn độ dài (FR-026): tiêu đề cắt 200, kênh 120 trong kết quả tool; thẻ lưu cũng cắt theo cột (mô tả 300) nên chữ quá dài không làm mất thẻ; tiêu đề/kênh/mô tả “độc” (mô tả 10.000 ký tự) chỉ tới model dưới dạng một dòng trích dẫn đã cắt.
- Web: chữ trên thẻ gom vào `lib/videos/copy.ts` (có test: tiếng Việt, không từ kỹ thuật); video bị gỡ/không phát được vẫn giữ tiêu đề, ghi chú và link.

**Test những gì → cách test → kết quả mong đợi**

| # | Kiểm tra gì | Lệnh | Mong đợi |
|---|---|---|---|
| 6.1 | 5 kiểu không có video, tìm lại, log (T045) | `npm run test --workspace=conversation-svc -- video-failures` | 7 test pass (một test chờ ~8 giây) |
| 6.2 | Nội dung độc hại bị cắt và trích dẫn (T046) | `npm run test --workspace=conversation-svc -- video-injection` | 2 test pass |
| 6.3 | Chữ trên thẻ (T049) | `npm run test --workspace=web` | 211 test pass |
| 6.4 | Trình duyệt: video bị gỡ giữ tiêu đề, ghi chú, link (T047) | `cd apps/web; npx playwright test videos --workers=2` | 9 test pass |
| 6.5 | Toàn bộ | conversation-svc 703, api-gateway 88, media-svc 86; `npx eslint .` (0 lỗi, 31 cảnh báo); prettier | sạch |

**Lưu ý:** vẫn là model giả và YouTube giả; hạn mức thật của YouTube chưa thử (phase 8).

**Checkpoint:** không có video thì vẫn nói chuyện bình thường. Đạt trên bản giả.

## Phase 7 — US5: cùng một yêu cầu không tốn hạn mức hai lần 🟡 (T050–T054)

**Đã làm:**
- Bộ nhớ đệm và giới hạn giờ/ngày đã có từ phase 2; phase này chứng minh bằng test: viết hoa, khoảng trắng, dấu câu khác nhau vẫn trúng một mục; mục hết hạn sau 24 giờ; một bộ kết quả phục vụ A1 và B2 khác nhau; `/videos/usage` đếm đúng 1 lần tìm và các lần trúng; tìm lỗi không để lại mục; trúng bộ nhớ đệm không tính vào giới hạn; hết hạn mức ngày thì chủ đề mới bị từ chối (503) nhưng chủ đề đã lưu vẫn trả lời.
- **Phát hiện khi làm:** log yêu cầu của mọi service ghi cả URL và header `x-user-id`, nên media-svc ghi cả chủ đề (`?q=`) lẫn id người học (vi phạm FR-029). Logger dùng chung nay che tham số `q` và header `x-user-id` (có test ở nest-common).
- Gateway: `/api/media/videos/*` và `POST /api/sessions/:id/video-follow-ups` trả 404 (chỉ dùng nội bộ như `/turns`), nên trình duyệt không thể tự tốn hạn mức tìm kiếm hay hỏi tiếp ngoài socket.

**Test những gì → cách test → kết quả mong đợi**

| # | Kiểm tra gì | Lệnh | Mong đợi |
|---|---|---|---|
| 7.1 | Dùng lại kết quả (T050) | `cd apps/media-svc; npx jest video-cache-reuse` | 12 test pass |
| 7.2 | Giới hạn giờ/ngày (T051) | `cd apps/media-svc; npx jest search-limits` | 3 test pass |
| 7.3 | Log không chứa chủ đề, id người học (T054) | `cd apps/media-svc; npx jest no-topic-in-logs`; `npm run test --workspace=@echo-lingo/nest-common` | pass |
| 7.4 | Gateway chặn route nội bộ (T052, T053) | `cd apps/api-gateway; npx jest media-routes` | 8 test pass |
| 7.5 | Toàn bộ | media-svc 102, api-gateway 96, nest-common 76, conversation-svc 703, web 211; `npx eslint .` (0 lỗi, 31 cảnh báo); prettier | sạch |

**Lưu ý:** gọi tới các đường dẫn này khi chưa đăng nhập vẫn nhận 401 trước (như mọi route khác). Một test của user-svc (`pronunciation-progress`) từng lỗi một lần khi chạy song song, chạy riêng và chạy lại đều pass; không liên quan thay đổi này.

**Checkpoint:** cùng một chủ đề hai lần chỉ tìm một lần. Đạt trên bản giả (chưa tìm bằng YouTube thật).

## Phase 8 — Hoàn thiện 🟡 (T055–T058, T060–T062, T064; T059, T063 cần khoá YouTube)

**Đã làm:**
- ADR-0015 và sáu dòng trong `docs/patterns.md`; comment pattern ở các bước follow-up và `VideoStore`.
- Ngưỡng coverage 70 %: conversation-svc tính thêm `src/tools` và `src/videos` (đo được 100 % câu lệnh), media-svc tính `src/videos` (đo được 91 %) và có script `test:coverage`; CI chạy cả hai.
- Bộ 30 câu (10 nói thẳng, 8 ngầm, 12 không được kích hoạt, trong đó 7 câu chỉ nhắc tới video; 5 câu tiếng Việt hoặc trộn) và test đếm số lượng.
- Script `eval-video-intent.mjs` (đo SC-001) và `measure-videos.mjs` (đo SC-005), mỗi script có file thuần và test; `smoke-videos.mjs` (22 kiểm tra) chạy được trên stack thật bằng model giả và đã thêm vào job Docker của CI.
- Năm ảnh cho báo cáo `docs/report/figures/006-*.png` (đề nghị, thẻ, trình phát, câu hỏi sau khi xem, thông báo không có video).
- Chạy quickstart mục 1–2 trên stack thật (model giả, searcher giả); nhật ký ở cuối `specs/006-youtube-suggestion/quickstart.md` (cục bộ, không vào git).

**Test những gì → cách test → kết quả mong đợi**

| # | Kiểm tra gì | Lệnh | Mong đợi |
|---|---|---|---|
| 8.1 | Bộ 30 câu đúng số lượng (T057) | `npm run test --workspace=conversation-svc -- video-intent` | 6 test pass |
| 8.2 | Phần thuần của hai script đo (T058, T059) | `npm run test:scripts` | 67 test pass |
| 8.3 | Ngưỡng coverage (T056) | `npm run test:coverage --workspace=conversation-svc`; `npm run test:coverage --workspace=media-svc` | vượt 70 %, không báo threshold |
| 8.4 | Smoke trên stack (T060) | `npm run infra:up`, chạy user-svc, conversation-svc, media-svc, api-gateway với `LLM_PROVIDER=fake`, rồi `node scripts/smoke-videos.mjs` | 22 kiểm tra pass, in `all checks passed` |
| 8.5 | Đo thời gian trên bản giả (T059) | `TRIES=3 TURN_DELAY_MS=300 node scripts/measure-videos.mjs` | thẻ trong vài chục ms, `SC-005: met` |
| 8.6 | Ảnh báo cáo (T061) | `cd apps/web; CAPTURE_FIGURES=1 npx playwright test e2e/videos --workers=1 -g figure` | 5 test pass, 5 file `006-*.png` |

**Việc của owner (cần khoá thật):**
- T004: thử function calling với Gemini thật (script bỏ đi `scripts/spike-function-calling.mjs` chưa được viết), ghi kết quả vào `research.md`.
- T058: `WRITE=1 node scripts/eval-video-intent.mjs` (Gemini thật, `GEMINI_API_KEY` trong shell phải bỏ trống) → SC-001: recall ≥ 85 %, precision ≥ 90 %.
- T059: `WRITE=1 SOURCE="YouTube Data API" node scripts/measure-videos.mjs` (Gemini + `YOUTUBE_API_KEY`; mười chủ đề mới tốn 1.010 đơn vị) → SC-005.
- T063: chạy quickstart mục 4 với khoá YouTube riêng cho ngày demo, ghi số liệu `/videos/usage`.
- T064: xong 2026-12-22, xem mục "Converge" ở cuối.
- T062 (phần người): thử hành lang SC-010 với 5 người.

**Chưa làm / chưa kiểm:** `test:int -- video` (cần cơ sở dữ liệu thử `CONVERSATION_DB_TEST_URL`); nút **Phát** và trình phát trong trình duyệt chỉ kiểm bằng gateway giả và YouTube giả (id của searcher giả không phải video thật); CSP vẫn chưa có trong `next.config.ts`; job Docker của CI chưa chạy.

**Checkpoint:** tính năng chạy đủ luồng đề nghị, đồng ý, thẻ, xem, hỏi tiếp, dùng lại kết quả và lỗi trên model và searcher giả. Đã chạy ngày 2026-12-16: conversation-svc 706 test, media-svc 102, api-gateway 96, nest-common 76, user-svc 149, contracts 165, web 211, script 67, Playwright 40 pass (10 bỏ qua), eslint 0 lỗi, prettier và typecheck sạch. Chưa chạy: Gemini thật, YouTube thật, Docker CI.

## Quyết định chính (từ plan)

- Hai tool cho mô hình: `offer_video(topic)` (ghi lại lời mời) và `suggest_youtube_video()` (chỉ gọi khi người học đã đồng ý). Máy chủ từ chối tìm nếu chưa có lời mời đang chờ, nên “hỏi trước” đúng bằng mã chứ không chỉ bằng lời nhắc.
- Lời mời lưu trên tin nhắn đối tác (`messages.video_offer_topic`), trạng thái chờ/đã từ chối đọc từ lịch sử, không thêm bảng trạng thái.
- media-svc tìm video (YouTube Data API: `search.list` + `videos.list`, 101 đơn vị mỗi lần), cache ứng viên 24 giờ theo chủ đề chuẩn hoá, đếm theo ngày và theo giờ từng người học, bộ ngắt mạch. Không thêm hạ tầng mới, không thêm sự kiện broker.
- Thẻ lưu ở bảng `message_videos`; sự kiện `videos` đến trang trước khi mô hình viết câu nói về video.
- Xem xong (hoặc bấm “Đã xem xong”) → `video:watched` → pipeline hỏi tiếp một câu mở, chỉ dựa trên tiêu đề và mô tả.

## Việc của owner

- T004: thử function calling với khoá Gemini thật (có cần gửi lại `thoughtSignature` không).
- T058, T059, T063: đo 30 câu, đo thời gian, chạy YouTube thật (cần `YOUTUBE_API_KEY` riêng cho ngày demo).

## Đo với Gemini thật (2026-12-22)

- T004: Gemini từ chối (400) lời gọi tool gửi lại mà thiếu `thoughtSignature`; app gửi lại nguyên phần gốc nên không bị.
- T058 (SC-001): **đạt**, 17/18 câu muốn xem video có lời mời, 0 lời mời thừa. Bảng nằm trong `docs/metrics.md`.
- Lỗi thật tìm được và đã sửa: khi người học xin video thẳng, Gemini gọi `offer_video` mà chưa viết chữ nào, lượt đó báo lỗi. Giờ app hỏi tiếp để lấy câu trả lời.

## Converge (T064, 2026-12-22)

Soát code với spec, plan và các task; có 3 điểm lệch, đã sửa cả 3:

- T065 (FR-019): video kết thúc lúc bạn AI đang trả lời hoặc lúc mất mạng thì câu hỏi sau video bị mất hẳn. Giờ trang giữ lại và hỏi ngay khi rảnh.
- T066 (FR-009): bỏ video YouTube đánh dấu giới hạn tuổi (trước đó chỉ dựa vào tìm kiếm an toàn).
- T067: `docs/patterns.md` trỏ tới file không còn tồn tại.

**Test:** `npx jest youtube-video` trong `apps/media-svc`; `npx playwright test e2e/videos.spec.ts` trong `apps/web` (case "a video that ends while the partner is answering"). Kết quả mong đợi: pass.

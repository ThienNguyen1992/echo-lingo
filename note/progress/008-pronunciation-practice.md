# 008 · pronunciation-practice

> Spec: `specs/008-pronunciation-practice/` (gitignored) · Backlog: `tasks/09-pronunciation.md`
> Mục tiêu: Trang luyện phát âm: nghe mẫu → ghi âm → chấm điểm → thấy từ/âm nào sai, so sánh IPA và cao độ với bản mẫu, nhận gợi ý sửa **dành riêng cho người Việt**, và luyện nghe phân biệt cặp âm (ship / sheep). Đây là điểm nhấn của đồ án và là mục "Luyện phát âm trực quan" (4.3) trong đề của thầy.
> Phụ thuộc: feature 001–005 (đã xong). Phần chấm trong hội thoại (PR-44) nằm ngoài phạm vi.
> Xong khi: Đọc sai âm cuối/âm "th" cố ý → hệ thống tô đỏ đúng từ và đưa gợi ý tiếng Việt đúng nhóm lỗi; bài "Nghe và chọn" chạy với IPA và nghĩa tiếng Việt.
> Trạng thái: 🟡 specify ✅ (bổ sung 2026-12-13 theo đề: US6, FR-021…025) plan ✅ tasks ✅ analyze ✅ · implement: đang làm, tự làm không giao Antigravity.

## Các phase

92 task, 10 phase (`specs/008-pronunciation-practice/tasks.md`). MVP = phase 1, 2, 4, 5.

| Phase | Nội dung | Task | Branch | Commit | Trạng thái |
|---|---|---:|---|---|---|
| 01 | Setup: biến môi trường, compose, phụ thuộc Python, recharts | T001–T004 | `feature-08-pronunciation-practice-phase-01-setup` | `1080470` | ✅ đã push 2026-12-15 |
| 02 | Nền: chuyển bộ giải mã audio sang py-common, engine giả, khung service | T005–T016 | `feature-08-pronunciation-practice-phase-02-foundational` | `dd37355` | ✅ đã push 2026-12-15 |
| 03 | Engine thật (cần máy chủ repo, tải 2,4 GB) | T017–T022 | `feature-08-pronunciation-practice-phase-03-real-engine` | `5a227cd` | ✅ đã push 2026-12-15 (làm sau phase 10) |
| 04 | US1 Đọc câu và xem điểm, tô màu từng từ | T023–T034 | `feature-08-pronunciation-practice-phase-04-us1-score` | `5ea0599` | ✅ đã push 2026-12-15 |
| 05 | US2 Âm nào sai và cách sửa (gợi ý tiếng Việt) | T035–T050 | `feature-08-pronunciation-practice-phase-05-us2-hints` | `719deae` | ✅ đã push 2026-12-15 |
| 06 | US3 So sánh ngữ điệu và giọng với bản mẫu | T051–T059 | `feature-08-pronunciation-practice-phase-06-us3-compare` | `5fdaba5` | ✅ đã push 2026-12-15 |
| 07 | US4 Duyệt nhóm lỗi, luyện nhiều lần | T060–T067 | `feature-08-pronunciation-practice-phase-07-us4-browse` | `002a216` | ✅ đã push 2026-12-15 |
| 08 | US5 Điểm đưa vào tiến độ | T068–T077 | `feature-08-pronunciation-practice-phase-08-us5-progress` | `1883a46` | ✅ đã push 2026-12-15 |
| 09 | US6 Nghe và chọn cặp âm (minimal pairs) | T078–T084 | `feature-08-pronunciation-practice-phase-09-us6-pairs` | `542e6d2` | ✅ đã push 2026-12-15 |
| 10 | Polish: ADR, pattern, đo, converge | T085–T092 | `feature-08-pronunciation-practice-phase-10-polish` | `d11afe4` | ✅ đã push 2026-12-15 (T090–T092 còn mở)|

## Phase 1 — Setup 🟡 (T001–T004)

**Đã làm:**
- `.env.example` có khối cài đặt cho `pronunciation-svc` (engine chấm, số lượt chấm đồng thời, ngưỡng tô màu, giọng mẫu…).
- `compose.yml`: `pronunciation-svc` nhận các cài đặt đó, chờ `speech-svc` khỏe rồi mới chạy, `start_period` 900 giây vì lần đầu tải model.
- `apps/pronunciation-svc/pyproject.toml`: thêm `python-multipart`, `httpx`, `numpy`; extra `test` (`pytest-cov`, `respx`); extra `engine` (`openpronounce`, torch bản CPU) chưa cài; `uv.lock` đã làm mới.
- `apps/web`: thêm `recharts` (cho biểu đồ cao độ ở phase 6); `package-lock.json` chỉ thêm `recharts` và các gói đi kèm.

**Test những gì → cách test → kết quả mong đợi**

| # | Kiểm tra gì | Lệnh | Mong đợi |
|---|---|---|---|
| 1.1 | Biến mới có trong `.env.example` | `Select-String -Path .env.example -Pattern '^(ASSESSOR_ENGINE|ASSESS_CONCURRENCY|ASSESS_QUEUE_MAX|ASSESS_TIMEOUT_SEC|ASSESS_MAX_SECONDS|RATING_YELLOW|RATING_RED|REFERENCE_VOICE|SPEECH_TIMEOUT_SEC|PRONUNCIATION_FAST)='` | 10 dòng |
| 1.2 | compose hợp lệ về cú pháp | `npx.cmd prettier --check compose.yml .env.example` | không báo lỗi |
| 1.3 | Khóa Python khớp `pyproject.toml` | `uv lock --check` | `Resolved … packages` không đổi |
| 1.4 | `recharts` có trong web | `Select-String -Path apps/web/package.json -Pattern recharts` | một dòng `"recharts": "^3…"` |
| 1.5 | Web vẫn build và pass test | `npm.cmd run typecheck; npm.cmd run test --workspace=web` | typecheck sạch, 108 test pass |

**Checkpoint**: phase 1 chỉ là cấu hình và phụ thuộc, chưa có hành vi mới nhìn thấy được. Chưa chạy compose thật (Docker Desktop không dùng), chưa chạy CI.

## Phase 2 — Foundational 🟡 (T005–T016)

**Đã làm:**
- Bộ giải mã audio chuyển từ `speech-svc` sang `packages/py-common` (`py_common.audio`) để hai service dùng chung; speech-svc giữ nguyên mã lỗi và thông điệp (refactoring R-011). `WarmUp` cũng chuyển sang py-common (R-012).
- `pronunciation-svc` có khung chạy được: settings có kiểm tra (ngưỡng đỏ phải cao hơn ngưỡng vàng, **từ chối `ASSESSOR_ENGINE=fake` khi `NODE_ENV=production`**), lỗi dùng chung (`ASSESS_BUSY` kèm `Retry-After: 3`, 504, 503…), bộ nạp nội dung có kiểm tra (file hỏng thì service không khởi động), mô hình kết quả chấm, cổng engine (`PronunciationAssessor`), engine giả, giới hạn đồng thời, quy tắc tô màu và cổng chất lượng, cổng tham chiếu/báo cáo (chỉ có bản giả), `create_app` nhận engine/cổng từ bên ngoài.
- Chưa có route `/assess`, `/practice/*` (phase 4), chưa có nội dung luyện tập (hai file JSON rỗng hợp lệ), chưa có engine thật (phase 3). Nếu engine chưa nạp được, `/health` báo `starting` và không bao giờ có điểm bịa.
- Đã bật snapshot OpenAPI cho pronunciation-svc (`packages/contracts/generated/pronunciation-svc.openapi.json`).

**Test những gì → cách test → kết quả mong đợi**

| # | Kiểm tra gì | Lệnh | Mong đợi |
|---|---|---|---|
| 2.1 | pronunciation-svc (FR-024, FR-025, T007–T016) | `uv run --package pronunciation-svc pytest apps/pronunciation-svc -q` | 101 passed |
| 2.2 | speech-svc không đổi hành vi sau khi chuyển bộ giải mã (R-011) | `uv run --package speech-svc pytest apps/speech-svc -q -m "not slow"` | 50 passed, 8 deselected |
| 2.3 | Bộ giải mã dùng chung | `uv run --package py-common pytest packages/py-common -q` | 57 passed, 1 skipped (không có ffmpeg) |
| 2.4 | Cấm engine giả ở production | `$env:NODE_ENV='production'; $env:ASSESSOR_ENGINE='fake'; $env:RABBITMQ_URL='amqp://u:p@localhost:5672'; uv run --package pronunciation-svc python -c "from pronunciation_svc.main import create_app; create_app()"` | thoát mã 1, dòng log JSON nêu khóa `ASSESSOR_ENGINE` |
| 2.5 | Snapshot OpenAPI khớp | `npm.cmd run gen:openapi --workspace=@echo-lingo/contracts; git status --short packages/contracts` | không có thay đổi mới |
| 2.6 | Lint Python | `& $env:USERPROFILE\.venvs\tools\Scripts\ruff.exe check apps packages` | All checks passed |

**Checkpoint (tasks.md)**: engine giả chạy qua `create_app` với cổng tiêm vào; `/health` báo `starting` rồi `up` sau khi nạp engine (đã chạy 2026-12-15, pass). Chưa chạy với service thật hay RabbitMQ thật (test dùng probe giả), chưa chạy compose, chưa chạy CI.

## Phase 4 — US1 Đọc câu và xem điểm 🟡 (T023–T034)

**Đã làm:**
- `pronunciation-svc`: `POST /assess` (multipart `audio` + `sentenceId`, cần header `x-user-id`), `GET /practice/categories`, `GET /practice/sentences?category=`. Bản ghi không dùng được (`unusable`) trả `words: []` và điểm `null`; bản ghi ồn (`warning`) vẫn có điểm. Log chỉ ghi chất lượng, nhóm và thời gian, không ghi từ hay âm của người học; âm thanh không bao giờ được ghi ra đĩa.
- Nội dung mẫu: 2 nhóm âm (`final-consonants`, `th-sounds`), mỗi nhóm 6 câu có IPA từng từ.
- `api-gateway`: chặn body `/api/pronunciation/assess` quá 10 MB bằng 413 trước khi chuyển tiếp; giới hạn 20 lần/phút theo IP cho riêng đường này (429).
- `apps/web`: trang `/pronunciation` liệt kê nhóm âm; `/pronunciation/[category]` mở câu đầu tiên của nhóm: nghe mẫu bình thường và chậm, ghi âm bằng bộ ghi sẵn có (tối đa 30 giây), điểm tổng dạng vòng + 3 phần (chính xác, trôi chảy, ngữ điệu), từng từ là một nút có màu + biểu tượng + kiểu viền + `aria-label`, nghe lại hoặc bỏ bản ghi của mình. Nhóm không tồn tại hiện thông báo tiếng Việt và đường quay lại.
- `RecordingIndicator` nhận thêm `limitSeconds` (mặc định vẫn 60 giây cho hội thoại).
- Chưa có engine thật (phase 3): kết quả hiện chỉ đi qua engine giả trong test, chưa có điểm thật trên máy.

**Test những gì → cách test → kết quả mong đợi**

| # | Kiểm tra gì | Lệnh | Mong đợi |
|---|---|---|---|
| 4.1 | API chấm và luyện, riêng tư (FR-001..005, FR-013, FR-024) | `uv run --package pronunciation-svc pytest apps/pronunciation-svc -q` | 125 passed |
| 4.2 | Cổng: 413 và 429 cho `/assess` | `npm.cmd run test --workspace=api-gateway -- pronunciation` | pass (cả bộ gateway 78 test) |
| 4.3 | Nhãn điểm, quy tắc quyết định trạng thái trang | `npm.cmd run test --workspace=web` | 120 pass |
| 4.4 | Màn hình luyện (mic giả của Chrome, cổng giả) | `npm.cmd run test:e2e --workspace=web -- e2e/pronunciation.spec.ts` | 8 passed |
| 4.5 | Typecheck web | `npm.cmd run typecheck --workspace=web` | sạch |
| 4.6 | Bằng mắt (cần engine thật, phase 3) | mở `/pronunciation/th-sounds`, bấm Nghe mẫu, Ghi âm, đọc câu, Dừng | thấy điểm tổng, 3 phần, từ sai tô đỏ có biểu tượng ✕ |

**Checkpoint**: toàn bộ chạy với cổng giả và engine giả. Chạy cả bộ Playwright song song thì 6 test cũ của voice/topics thỉnh thoảng lỗi do dùng chung mock socket; chạy `--workers=1` thì pass hết (không liên quan thay đổi này). Chưa chạy compose, chưa có điểm từ engine thật.

## Phase 5 — US2 Âm nào sai và cách sửa 🟡 (T035–T050)

**Đã làm:**
- `pronunciation-svc/hints/`: bộ gợi ý theo mẫu Strategy. Mỗi nhóm lỗi một lớp luật (`FinalConsonantDropRule`, `ThSoundRule`, `ShVsSRule`, `AeVsERule`, `EdEndingRule`, `SEndingRule`, `VowelLengthRule`, `ConsonantClusterRule`, `StressProsodyRule`), thêm luật = thêm một class và một dòng trong `registry.py`. `HintEngine` chạy các luật, gộp luật cùng nhóm, mỗi nhóm tối đa một gợi ý, xếp nặng trước (severity 1 = nặng nhất); bản ghi chưa chấm được hoặc toàn từ tốt thì không có gợi ý. Luật chỉ đọc âm và chính tả của từ đã nghe, không động tới âm thanh.
- `AssessmentService` gọi `HintEngine` và trả `hints` (kèm `wordIndexes`, `messageVi` nêu đúng âm, `titleVi` là tên nhóm).
- `categories.json` có đủ 9 nhóm với mô tả, mẹo tiếng Việt, khẩu hình, tên hình minh họa. Câu luyện của 7 nhóm mới nằm ở phase 7 (T063): hiện các nhóm này báo "đang được soạn câu luyện".
- 9 hình minh họa SVG tự vẽ trong `apps/web/src/assets/pronunciation/` (kèm `SOURCES.md`: tác phẩm gốc của dự án, cùng giấy phép với repo).
- Web: bấm một từ mở hộp thoại (thẻ `<dialog>` gốc: giữ focus, Esc đóng, trả focus về từ) với bảng âm chuẩn và âm đã đọc, mỗi âm có ký hiệu và chữ (✓ đúng, ✗ sai, – thiếu, + thừa), nút **Nghe từ này**; từ không nghe thấy báo chưa so sánh được. Dưới điểm là các thẻ **Cách sửa**: tên nhóm, âm bị lỗi, mẹo, khẩu hình, hình minh họa, liên kết tới nhóm; toàn từ tốt thì hiện lời khen thay cho thẻ.
- Chưa có engine thật: hợp đồng giữa `phones` của engine và các luật chưa được thử với OpenPronounce (phase 3), có thể phải chỉnh ký hiệu IPA.

**Test những gì → cách test → kết quả mong đợi**

| # | Kiểm tra gì | Lệnh | Mong đợi |
|---|---|---|---|
| 5.1 | Luật và bộ gộp (FR-006, FR-007) | `uv run --package pronunciation-svc pytest apps/pronunciation-svc/tests/hints -q` | 40 passed |
| 5.2 | API: think → tink, âm cuối rơi, cả hai, không có gợi ý khi không dùng được | `uv run --package pronunciation-svc pytest apps/pronunciation-svc -q` | 169 passed |
| 5.3 | Nhãn âm, trạng thái nhóm rỗng | `npm.cmd run test --workspace=web` | 124 pass |
| 5.4 | Hộp thoại từ, thẻ gợi ý, hình thật sự tải, lời khen | `npm.cmd run test:e2e --workspace=web -- e2e/pronunciation.spec.ts` | 14 passed |
| 5.5 | Typecheck và lint | `npm.cmd run typecheck --workspace=web; npx.cmd eslint apps/web` | 0 lỗi |
| 5.6 | Bằng mắt (cần engine thật) | đọc sai "think" và bỏ âm cuối "right", mở `/pronunciation/th-sounds` | từ đỏ, bấm ra bảng âm, thẻ "Âm th" và "Âm cuối" kèm hình |

**Checkpoint**: "xong khi" của backlog đúng trên engine giả: âm cuối bị bỏ và âm "th" bị tô đỏ và nhận đúng mẹo. Văn bản mẹo tiếng Việt do tôi soạn, chờ bạn đọc duyệt (T048). Chưa chạy với engine thật.

## Phase 6 — US3 So sánh ngữ điệu và giọng với bản mẫu 🟡 (T051–T059)

**Đã làm:**
- `pronunciation-svc`: `assessment/pitch.py` biến F0 của engine thành đường cao độ gọn cho trình duyệt (cắt phần im lặng đầu/cuối, thời gian về 0–1, tối đa 80 điểm bằng cách lấy trung bình từng khoảng, quãng không có tiếng giữ là `null`, không bao giờ là 0).
- Giọng mẫu: `reference/http.py` (`HttpReferenceAudio`, gọi `POST /tts` của speech-svc chỉ với `{text, voice, speed}`, quá thời gian → 504, lỗi khác → 503), `reference/contours.py` (đọc câu mẫu, chấm một lần bằng chính engine để lấy F0 của giọng mẫu) và `reference/cache.py` (`CachedReferenceContours`, Decorator: mỗi cặp `(sentenceId, speed)` chỉ đo một lần, hai người cùng hỏi dùng chung một lần đo, lỗi không bị nhớ). Lỗi giọng mẫu chỉ làm `pitch.reference = null`, phần còn lại của kết quả giữ nguyên.
- `AssessmentService` trả `pitch.learner` và `pitch.reference` (bản ghi không dùng được thì không có cao độ và không gọi giọng mẫu).
- Web: biểu đồ cao độ (Recharts) hai đường có chú giải, vẽ theo nửa cung quanh trung vị của chính giọng đó nên giọng cao/thấp vẫn so được kiểu lên xuống, kèm câu mô tả bằng chữ (ít hơn / gần với / nhiều hơn bản mẫu); dạng sóng bản ghi bằng canvas (không thêm thư viện); nút **So sánh: mẫu → bạn → mẫu** phát lần lượt ba đoạn và dừng được bất kỳ lúc nào. Không đo được cao độ thì có thông báo; không có giọng mẫu thì ẩn biểu đồ và nút so sánh, hiện thông báo.
- Nút "Nghe mẫu" và so sánh dùng chung một âm thanh mẫu đã tạo (`useModelAudio.ensure`).
- Chưa có engine thật: F0 thật của OpenPronounce (phase 3) chưa được thử; đường cong hiện chỉ là dữ liệu giả trong test.

**Test những gì → cách test → kết quả mong đợi**

| # | Kiểm tra gì | Lệnh | Mong đợi |
|---|---|---|---|
| 6.1 | Cao độ, giọng mẫu, cache, lỗi (FR-008..FR-010) | `uv run --package pronunciation-svc --extra test pytest apps/pronunciation-svc -q` | 187 passed |
| 6.2 | Quy tắc đường cong, tóm tắt, dạng sóng, thứ tự phát | `npm.cmd run test --workspace=web` | 140 pass |
| 6.3 | Biểu đồ, phát mẫu-bạn-mẫu theo thứ tự, Dừng, không có giọng mẫu | `npm.cmd run test:e2e --workspace=web -- e2e/pronunciation.spec.ts` | 20 passed |
| 6.4 | Bằng mắt (cần speech-svc chạy thật) | luyện câu, bấm **So sánh** | hai đường trên một trục, nghe đủ ba đoạn theo thứ tự |

**Checkpoint**: nhìn và nghe được ngữ điệu so với bản mẫu trên dữ liệu giả. Chưa chạy với speech-svc và engine thật.

## Phase 7 — US4 Duyệt nhóm lỗi, luyện nhiều lần 🟡 (T060–T067)

**Đã làm:**
- Nội dung: 7 nhóm còn trống (sh-vs-s, ae-vs-e, ed-endings, s-endings, vowel-length, consonant-clusters, word-stress) có đủ 6 câu mỗi nhóm, mỗi từ có IPA. Cả 9 nhóm giờ có 54 câu. Đây là nội dung tôi viết: cần bạn đọc lại IPA và câu (T048 cũng chờ bạn duyệt tip tiếng Việt).
- `scripts/check-practice-ipa.py`: so IPA từng từ với `espeak-ng` (chương trình GPL riêng, chỉ chạy, không là dependency) và liệt kê chỗ khác để người xem. **Chưa chạy được**: máy này chưa có `espeak-ng` (Windows và WSL đều không có), nên chưa có danh sách khác biệt đã xem.
- Web: lưới nhóm âm `category-grid.tsx` (tên, mô tả, âm mẫu, "Lần gần nhất: 72/100 · Khá" hoặc "Chưa luyện", mỗi thẻ là một liên kết nên Tab và Enter dùng được); `use-pronunciation-progress.ts` đọc `GET /api/users/me/pronunciation-progress` và nếu lỗi thì chỉ ẩn điểm trên thẻ; `use-attempts.ts` giữ danh sách lần luyện của buổi này trong bộ nhớ (không lưu đâu cả, rời trang là mất); trang luyện có Câu trước/Câu sau, bộ chọn câu 1..N, nút **Thử lại** (xóa điểm hiện tại nhưng giữ lần trước trong danh sách) và danh sách các lần luyện theo thứ tự. Bản ghi không dùng được thì không vào danh sách.
- Điểm trên thẻ chỉ hiện khi phase 8 (user-svc) phục vụ endpoint tiến độ; trước đó thẻ hiện "Chưa luyện".

**Test những gì → cách test → kết quả mong đợi**

| # | Kiểm tra gì | Lệnh | Mong đợi |
|---|---|---|---|
| 7.1 | Nội dung đủ: ≥ 8 nhóm, 5–8 câu mỗi nhóm, mọi từ có IPA, id không trùng, mỗi nhóm có tip, mô tả miệng và hình (SC-004) | `uv run --package pronunciation-svc --extra test pytest apps/pronunciation-svc -q` | 253 passed |
| 7.2 | Danh sách lần luyện, thử lại giữ lần trước, Câu trước/sau, đọc điểm tiến độ | `npm.cmd run test --workspace=web` | 149 pass |
| 7.3 | Lưới nhóm, điểm gần nhất, bàn phím, tiến độ lỗi vẫn hiện thẻ, Câu trước/sau, Thử lại, danh sách 3 mục, chưa đăng nhập → đăng nhập, ≤ 6 thao tác tới điểm đầu tiên | `npm.cmd run test:e2e --workspace=web -- e2e/pronunciation.spec.ts` | 29 passed (cả bộ: 99 passed, 12 skipped với `--workers=1`) |
| 7.4 | Bằng mắt (cần chạy dịch vụ thật) | mở `/pronunciation`, vào một nhóm, đọc 2 câu và bấm Thử lại | danh sách có 3 mục theo thứ tự; điểm trên thẻ cập nhật sau phase 8 |
| 7.5 | IPA so với espeak-ng | cài `espeak-ng`, rồi `python scripts/check-practice-ipa.py` | liệt kê các từ khác nhau để bạn xem tay |

**Checkpoint**: cả trang luyện dùng được trên dữ liệu giả; điểm trên thẻ sẽ hiện khi phase 8 phục vụ tiến độ. IPA của 42 câu mới chưa được đối chiếu với espeak-ng.

## Phase 8 — US5 Điểm đưa vào tiến độ 🟡 (T068–T077)

**Đã làm:**
- Hợp đồng: `packages/contracts/src/pronunciation.ts` (`PronunciationProgress`: hôm nay có bao nhiêu lượt, điểm trung bình, và điểm gần nhất của từng nhóm). Sự kiện `pronunciation.assessed` đã có từ trước, lần này thêm test cho cả phía TypeScript và Python dùng chung một fixture.
- `pronunciation-svc`: `reporting/rabbit.py` gửi sự kiện sau mỗi lần chấm **tốt** (chất lượng `ok`), chạy nền nên không làm chậm phản hồi. Lỗi mạng thì thử lại 3 lần (nghỉ 1 giây rồi 5 giây, tối đa 60 giây), hết lượt thì bỏ và chỉ ghi log loại lỗi, không ghi dữ liệu người học. Mặc định service dùng bộ gửi thật này.
- `user-svc`: ba bảng mới trong migration `0002_pronunciation_progress` (`processed_events`, `progress_daily`, `pronunciation_group_scores`; xóa người học thì xóa theo). Bộ nhận `PronunciationProgressConsumer` ghi mỗi sự kiện đúng một lần (trùng sự kiện thì bỏ), cộng dồn trung bình trong một giao dịch, điểm gần nhất của nhóm chỉ bị ghi đè bởi lần **mới hơn**, người học đã xóa thì bỏ qua. "Hôm nay" tính theo giờ Việt Nam (`Asia/Ho_Chi_Minh`).
- Endpoint `GET /api/users/me/pronunciation-progress` (cần đăng nhập, `cache-control: no-store`), đọc hai số trong cùng một ảnh chụp dữ liệu để không thấy lượt đang ghi dở. Thẻ nhóm ở trang luyện đã gọi đúng đường này từ phase 7, nên giờ có điểm "Lần gần nhất".
- `scripts/smoke-pronunciation.mjs` và một bước trong job Docker của CI (engine giả `ASSESSOR_ENGINE=fake`; danh sách bảng của `user_db` trong CI thêm 3 bảng mới).
- Test user-svc dựng `AmqpConnectionManager` giả (như conversation-svc) để không cần RabbitMQ.

**Test những gì → cách test → kết quả mong đợi**

| # | Kiểm tra gì | Lệnh | Mong đợi |
|---|---|---|---|
| 8.1 | Schema hợp đồng và sự kiện | `npm.cmd run test --workspace=@echo-lingo/contracts` | 122 pass |
| 8.2 | Bộ gửi sự kiện: payload, một kết nối dùng lại, thử lại, bỏ khi hết lượt, log không lộ dữ liệu, chỉ gửi khi `ok` | `uv run --package pronunciation-svc --extra test pytest apps/pronunciation-svc -q` | 262 pass |
| 8.3 | Fixture dùng chung Python ↔ TypeScript | `uv run --package py-common pytest packages/py-common -q` | 58 pass, 1 skip (thiếu ffmpeg) |
| 8.4 | user-svc: trung bình đúng, trùng chỉ tính một lần, lần mới thắng, người đã xóa bị bỏ, mốc ngày giờ VN, endpoint rỗng / có dữ liệu / 401, migration khớp schema | `npm.cmd run test --workspace=user-svc` | 140 pass (19 suite) |
| 8.5 | Trên PostgreSQL thật | `USER_DB_TEST_URL` trỏ vào DB thử, `npm.cmd run test:int --workspace=user-svc` | 15 pass |
| 8.6 | Đầu cuối trên máy (không Docker): `npm run infra:up`, chạy user-svc, api-gateway, pronunciation-svc (engine giả) | `node scripts/smoke-pronunciation.mjs` | mọi dòng `ok`, "Pronunciation smoke test passed" |
| 8.7 | Bằng mắt | đăng nhập, đọc một câu ở nhóm bất kỳ, quay về `/pronunciation` | thẻ nhóm hiện "Lần gần nhất: N/100" |

**Checkpoint**: điểm đã chấm đi từ pronunciation-svc qua RabbitMQ vào user-svc và hiện lại trên thẻ nhóm. Đã chạy smoke trên máy 3 lần liên tiếp đều qua (engine giả); **chưa chạy** trên stack Docker đầy đủ (CI sẽ chạy bước mới). Migration 0002 đã áp vào `user_db` cục bộ. user-svc giờ cần RabbitMQ lúc khởi động (compose đã `depends_on` rabbitmq khỏe; chạy local nhớ `npm run infra:up` trước).

## Phase 9 — US6 Nghe và chọn cặp âm 🟡 (T078–T084)

**Đã làm:**
- Nội dung: `practice/data/pairs.json` có 32 cặp (ship/sheep, think/sink, bad/bed…) ở 8 nhóm, mỗi nhóm 4 cặp, mỗi từ có IPA và nghĩa tiếng Việt. Nhóm `word-stress` không có cặp. IPA và nghĩa là văn bản của tôi, **chờ bạn xem lại** (như 42 câu ở phase 7).
- `pronunciation-svc`: `MinimalPair` và `PairWord` trong `practice/content.py` (mọi cặp được kiểm khi khởi động: hai từ khác nhau, id đúng dạng `<nhóm>-pair-<nn>`, nhóm tồn tại, id không trùng). `GET /practice/pairs` (cả bộ, hoặc `?category=`; nhóm không có cặp → danh sách rỗng; nhóm lạ → 404). OpenAPI snapshot và kiểu TypeScript đã sinh lại.
- Điểm không bao giờ là số bịa (FR-024): `create_assessor` từ chối engine `fake` khi `NODE_ENV=production` (settings đã chặn, giờ factory chặn thêm lớp nữa). Engine lỗi lúc chấm giờ trả 503 `UPSTREAM_UNAVAILABLE` và không có điểm, màu hay gợi ý (trước đó lỗi lọt thành 500); log chỉ ghi tên loại lỗi.
- Web: trang `/pronunciation/<nhóm>/listen` (`PairTrainer`). Bấm "Nghe từ" để phát một từ ngẫu nhiên của một cặp ngẫu nhiên (cặp không lặp liền nhau), hai ô chọn hiện chữ, IPA và nghĩa; ô chỉ bấm được sau khi đã nghe. Đúng/sai hiện ngay (có biểu tượng và chữ, không chỉ màu), nghe lại cả hai từ, "Cặp tiếp theo", "Luyện câu của nhóm này". Số câu đúng chỉ nằm trong bộ nhớ của lần xem trang: không lưu, không gửi, không vào tiến độ.
- Thẻ nhóm chỉ có nút "Nghe và chọn" khi nhóm có cặp. Dòng IPA của câu trên trang luyện đã có từ phase 5 (FR-002).
- `scripts/check-practice-ipa.py` giờ so cả từ của các cặp với espeak-ng (chưa chạy được: máy chưa cài).

**Test những gì → cách test → kết quả mong đợi**

| # | Kiểm tra gì | Lệnh | Mong đợi |
|---|---|---|---|
| 9.1 | Nội dung cặp: ≥ 20 cặp, ≥ 6 nhóm, ≥ 3 cặp mỗi nhóm có cặp, `a` ≠ `b`, có IPA và nghĩa; file hỏng báo đúng chỗ | `uv run --package pronunciation-svc --extra test pytest apps/pronunciation-svc -q` | 326 pass |
| 9.2 | `GET /practice/pairs`: cả bộ, theo nhóm, nhóm rỗng, 404, header cache, chưa sẵn sàng → 503, không có route nhận đáp án | (cùng lệnh trên) | pass |
| 9.3 | Không điểm bịa: factory chặn `fake` ở production; engine chưa sẵn sàng hoặc lỗi → 503 không có điểm/màu/gợi ý và không báo tiến độ; không có mã nào chấm từ chữ nhận dạng | (cùng lệnh trên) | pass |
| 9.4 | Logic một lượt: chọn từ phát ngẫu nhiên, cặp không lặp liền nhau, đếm đúng, bấm lần hai không đổi, mỗi lần xem bắt đầu từ 0 | `npm.cmd run test --workspace=web` | 158 pass |
| 9.5 | Trình duyệt: nút chỉ ở nhóm có cặp, IPA + nghĩa, phản hồi tức thì, nghe lại cả hai, 8 cặp liên tiếp không trùng, sang câu luyện, không lưu gì (storage, cookie) và không POST gì ngoài giọng mẫu, giọng mẫu hỏng → thông báo, nhóm không cặp, nhóm lạ | `cd apps/web; npx.cmd playwright test e2e/pronunciation.spec.ts --workers=1` | 39 pass |
| 9.6 | Hợp đồng | `npm.cmd run test --workspace=@echo-lingo/contracts` | 122 pass |
| 9.7 | Bằng mắt (cần chạy dịch vụ thật) | mở `/pronunciation`, bấm "Nghe và chọn" ở nhóm "th", nghe 5 cặp | từ phát ra đúng là từ trong cặp, đúng/sai hiện ngay, nghe lại được cả hai |
| 9.8 | IPA so với espeak-ng | cài `espeak-ng`, `python scripts/check-practice-ipa.py` | liệt kê từ khác nhau để xem tay |

**Checkpoint**: "Nghe và chọn" chạy được trên dữ liệu giả và engine giả không chạy được ở production. Chưa thử với giọng mẫu thật (speech-svc) và chưa đối chiếu IPA 32 cặp với espeak-ng.

## Phase 10 — Polish 🟡 (T085–T089 xong; T090, T091, T092 còn mở)

**Đã làm:**
- `docs/adr/0013-pronunciation-engine.md` (T085): vì sao chọn OpenPronounce sau một cổng `PronunciationAssessor`, bản giả cho test/CI (bị chặn ở production), giấy phép AGPL (repo phải công khai), model ~2,4 GB, chế độ nhanh, torch CPU, phương án khác (API đám mây, tự dựng wav2vec2, `pronounce-assess`, chỉ dùng nhận dạng giọng), hệ quả. **Số đo spike chưa có** vì engine thật (phase 3) chưa cài; ADR ghi rõ điều này thay vì bịa số.
- `docs/patterns.md` (T086): thêm Adapter, Facade, Strategy, Factory Method, Singleton, Decorator, Repository với đường dẫn thật; mỗi lớp tương ứng có comment `<Pattern> pattern (…)` trong mã. `docs/refactoring-log.md`: R-011 và R-012 giờ ghi commit `dd37355` thay cho "phase 2 commit".
- CI (T087): bước mới "Coverage of pronunciation-svc ≥ 70 %" trong job `python` (`--cov-fail-under=70`); hiện đạt **99 %**. Test mới của user-svc: consumer chỉ log id sự kiện và kết quả (`recorded`/`duplicate`), không log người học, nhóm hay điểm.
- `scripts/measure-pronunciation.mjs` (T088): đọc một thư mục clip tên `<sentenceId>[__ghi-chú].wav|webm|ogg|mp3|m4a`, gọi `/assess`, in thời gian decode/assess/bản mẫu/cả lần gọi (nhỏ nhất, trung vị, p95, lớn nhất) và RAM đỉnh của tiến trình nếu có `--pid`. Phần thuần nằm ở `measure-pronunciation-lib.mjs` (7 test). Đã chạy thử với engine giả; số liệu engine giả không có ý nghĩa.
- Ảnh báo cáo (T089): `CAPTURE_FIGURES=1 npx playwright test e2e/pronunciation.spec.ts -g "figure" --workers=1` ghi 5 ảnh `docs/report/figures/008-*.png` (danh sách nhóm, từ tô màu, popover IPA, biểu đồ cao độ, thẻ gợi ý).
- `docs/metrics.md`: mục "Feature 008" với từng SC: đạt, đạt trong test, hay **mở** (SC-002, SC-003, SC-008 cần engine thật, 20 bản ghi và 5 người).
- Lỗi tìm thấy khi chụp ảnh: thẻ gợi ý hiện nguyên dấu `*think*`. Giờ `splitEmphasis` (web) in nghiêng từ đó và bỏ dấu `*` (có test đơn vị và e2e).
- Smoke test thêm kiểm tra `/practice/pairs` (≥ 20 cặp, ≥ 6 nhóm) vì quickstart đã yêu cầu mà script chưa có.

**Test những gì → cách test → kết quả mong đợi**

| # | Kiểm tra gì | Lệnh | Mong đợi |
|---|---|---|---|
| 10.1 | Coverage pronunciation-svc | `uv run --package pronunciation-svc --extra test pytest apps/pronunciation-svc -q --cov=pronunciation_svc --cov-report=term --cov-fail-under=70` | 326 passed, TOTAL 99 % |
| 10.2 | user-svc không log dữ liệu người học | từ `apps/user-svc`: `node --experimental-vm-modules ../../node_modules/jest/bin/jest.js --forceExit` | 19 suite, 141 pass (một lần chạy đầu có 1 test lỗi không lặp lại, 2 lần sau sạch) |
| 10.3 | Script đo: tên clip, phân vị, tóm tắt | `npm run test:scripts` | 32 pass |
| 10.4 | Web: `splitEmphasis` và các test cũ | `npm run test --workspace=web` | 159 pass |
| 10.5 | Trình duyệt: cả file pronunciation | từ `apps/web`: `npx playwright test e2e/pronunciation.spec.ts --workers=1` | 39 pass, 5 skip (ảnh) |
| 10.6 | Ảnh báo cáo | từ `apps/web`: `CAPTURE_FIGURES=1 npx playwright test e2e/pronunciation.spec.ts -g "figure" --workers=1` | 5 pass, 5 file `008-*.png` |
| 10.7 | Smoke trên stack cục bộ (engine giả) | `npm run infra:up`, khởi động user-svc + gateway + pronunciation-svc, `node scripts/smoke-pronunciation.mjs` | "Pronunciation smoke test passed" (kể cả dòng 32 cặp / 8 nhóm) |
| 10.8 | Đo với service thật (cần engine thật, phase 3) | `node scripts/measure-pronunciation.mjs --clips <thư mục> --pid <pid python>` | bảng thời gian + RAM đỉnh; điền vào `docs/metrics.md` |

**Sai lệch của quickstart (T091):**
- Mục 1 ghi `npm run test:node --workspace=web`; lệnh đúng là `npm run test --workspace=web`. Đã sửa trong `quickstart.md`.
- Mục 3: smoke chưa kiểm tra cặp âm; đã thêm.
- Mục 2 (bước 1–5) được phủ bởi Playwright với gateway giả và bởi smoke trên stack thật với engine giả, **không** phải do click tay từng bước trên giao diện thật. Bước 6 (tắt broker) chỉ gặp ngẫu nhiên: RabbitMQ/Redis trong WSL tự ngắt giữa lần chạy, lúc đó chấm điểm vẫn trả kết quả và chỉ các kiểm tra tiến độ bị lỗi; sau khi bật lại và khởi động lại service, smoke chạy sạch 3 lần liên tiếp. Chưa kiểm cố ý "dừng broker rồi bật lại trong 1 phút" (cần RabbitMQ chạy ổn định).
- Hallway test (SC-001, SC-008) cần 5 người: chưa làm.

**Còn mở, cần chủ repo:**
- Phase 3 (T017–T022): tải ~2,4 GB model, cài `openpronounce`, spike, adapter thật.
- T090: 20 bản ghi nghiệm thu, chỉnh `RATING_YELLOW`/`RATING_RED`, điền số thật vào `docs/metrics.md`.
- T091: chạy tay mục 2 trên giao diện thật và hallway test.
- T092: `/speckit-converge` sau T090.

**Checkpoint**: tài liệu, cổng coverage, script đo và ảnh báo cáo đã xong. Chất lượng chấm điểm thật (SC-002, SC-003) **chưa được đo**.

## Phase 3 — Engine thật ✅ đã push (T017–T022; làm sau phase 10 vì chờ bạn đồng ý tải model)

**Đã làm:**
- Cài extra `engine`: `openpronounce` 1.1.0 (giấy phép AGPL-3.0-or-later) và torch bản CPU. Model tải về **ngoài repo**: `C:\Users\ad\models-tkpmnc` (`HF_HOME`, ~1,3 GB, chỉ một checkpoint `facebook/wav2vec2-lv-60-espeak-cv-ft`).
- `scripts/spike-pronunciation.py` (T017): nạp engine, chấm clip, in thời gian và RAM đỉnh, ghi JSON thô ra thư mục ngoài repo.
- Kết quả spike (T018) nằm trong `specs/…/research.md` mục "Spike results" và `docs/adr/0013-pronunciation-engine.md`. Điểm chính: chấm **0,5–0,8 giây** mỗi câu, RAM đỉnh **1,8 GB**, nạp 14 giây (51 giây lần đầu có tải); `assess` nhận thẳng mảng float32 nên **không cần ghi file nào**; chế độ mặc định của engine gọi **gTTS của Google qua mạng** và nạp thêm checkpoint thứ hai, nên adapter luôn tắt (`acoustic=False, transcription=False, prosody=False`).
- `OpenPronounceAssessor` (T019, T020): đổi kết quả engine sang `RawAssessment`. Độ tin cậy của từ lấy mức cao nhất trong từ và các âm sai của nó (engine cho từ *think* 0,006 dù /θ/ nghe thành /t/ 0,60); âm khác nhưng độ tin cậy dưới 0,5 coi là đúng; cao độ do service tự tính bằng pYIN (20 ms, có khoảng trống) vì `prosody.f0` của engine không có khoảng trống. Silence không gọi engine. Hàm "bản ghi im lặng" dùng chung với engine giả (`silent_assessment`).
- Bỏ cài đặt `PRONUNCIATION_FAST` (không còn tác dụng).
- Test: 18 test adapter với kết quả JSON thật đã rút gọn (`tests/fixtures/openpronounce-sample.json`), 4 test `slow` với engine thật (`REAL_PRONUNCIATION=1`) trên 3 clip giọng Windows (`tests/fixtures/th-sounds-01-*.wav`). Lưu ý: đây là **giọng tổng hợp, không phải người học**.
- `python.Dockerfile` có `ARG EXTRA`, compose truyền `EXTRA: engine` cho pronunciation-svc (T022). **Chưa build image** (Docker Desktop không dùng, build torch nặng).
- Chạy thật qua `POST /assess` trên máy: 3 clip, 0,5–0,8 giây engine; clip sạch không có gợi ý, clip "th đọc thành t" ra gợi ý "Âm th", clip rụng âm cuối ra "Âm th" và "Âm cuối".

**Test những gì → cách test → kết quả mong đợi**

| # | Kiểm tra gì | Lệnh | Mong đợi |
|---|---|---|---|
| 3.1 | Adapter với kết quả engine thật đã rút gọn, không ghi file (FR-017) | `uv run --package pronunciation-svc --extra engine --extra test pytest apps/pronunciation-svc -q` | 345 passed, 4 skipped |
| 3.2 | Engine thật trên 3 clip: clip sạch điểm cao nhất, từ "think" không `good`, im lặng là `unusable` | `$env:REAL_PRONUNCIATION='1'; $env:MODEL_CACHE_DIR='C:\Users\ad\models-tkpmnc'; $env:HF_HOME='C:\Users\ad\models-tkpmnc\hf'; uv run --package pronunciation-svc --extra engine --extra test pytest apps/pronunciation-svc/tests/test_openpronounce_real.py -q` | 4 passed |
| 3.3 | Spike | `uv run --package pronunciation-svc --extra engine python scripts/spike-pronunciation.py --text "I think this is the right path." --out <thư mục ngoài repo> <clip.wav>` | thời gian ~0,5 giây/clip, RAM đỉnh ~1,8 GB |
| 3.4 | Coverage | thêm `--cov=pronunciation_svc --cov-fail-under=70` vào 3.1 | 99 % |

**Còn mở:** chưa thử với giọng người thật (SC-003, T090). Trên clip sạch tổng hợp, âm /z/ cuối của "is" bị nghe thành "không có" (độ tin cậy 0,83) nên một bản đọc sạch vẫn có thể ra một từ đỏ. Ngưỡng `RATING_YELLOW`/`RATING_RED` chưa chỉnh. Chưa build Docker image.

**Checkpoint**: một câu được chấm thật qua `POST /assess` trên máy bạn; quyết định của spike đã ghi vào ADR và research.

## Nhật ký chạy quickstart (2026-12-22)

Trình duyệt Chromium trên trang thật (`next dev`), gateway và các service bản build, PostgreSQL, Redis, RabbitMQ và MinIO tạm trống, `LLM_PROVIDER=fake`. Bộ chấm phát âm giả (`FAKE_WRONG_WORDS=cap,back`), giọng mẫu Kokoro thật. **6/6 bước của mục 2 đạt** sau khi sửa, và `smoke-pronunciation.mjs` đạt.

| Bước | Kiểm tra | Kết quả |
|---|---|---|
| 1 | Chín thẻ nhóm âm | Đạt |
| 2 | Nghe, nghe chậm, ghi âm, từ tô màu; bấm từ đỏ thấy âm chuẩn và âm đã đọc; gợi ý có hình | Đạt |
| 3 | Biểu đồ ngữ điệu; **So sánh** phát mẫu → bạn → mẫu | Đạt |
| 4 | **Nghe và chọn**: IPA, nghĩa, đúng/sai ngay, không lưu gì; nhóm trọng âm không có mục này | Đạt |
| 5 | **Thử lại** hai lần: ba lượt trong danh sách, thẻ nhóm hiện điểm mới nhất | Đạt |
| 6 | Tắt RabbitMQ, chấm hai câu, bật lại sau 25 giây: cả hai lượt được tính, mỗi lượt một lần | Đạt sau khi sửa |

Lỗi đã sửa (bước 6): service chỉ thử gửi lại 3 lần, tức khoảng 10 giây, trong khi `research.md` R8 và ADR 0013 nói 60 giây; lượt luyện bị mất khỏi tiến độ. Giờ thử lại sau 1 giây rồi mỗi 5 giây, tối đa 60 giây.

Máy này không có `ffmpeg`, nên bản ghi webm của trình duyệt bị trả 503 khi chạy service ngoài Docker. Lần chạy này dùng một bản thay thế tạm bằng PyAV, không nằm trong repo. Muốn ghi âm khi chạy `dev:local` thì cần cài `ffmpeg`; image Docker đã có sẵn.

T091 để mở vì bài thử hành lang với 5 người. Độ đúng của điểm với giọng người thật là T090.

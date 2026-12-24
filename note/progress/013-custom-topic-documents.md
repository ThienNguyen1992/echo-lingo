# 013 · custom-topic-documents

> Spec: `specs/013-custom-topic-documents/` (spec, plan, research, data-model, contracts, quickstart, tasks; thư mục `specs/` không nằm trong git) · Nguồn: `note/FEATURES.md` mục 18, `note/PLAN.md` dòng 39 và 013.
> Mục tiêu: cho phép người học đính kèm một tài liệu (PDF, DOCX hoặc TXT, tối đa 2 MB) cùng mô tả khi tạo chủ đề tuỳ chỉnh; nội dung chỉ đọc trong bộ nhớ và không lưu hay ghi log.
> Trạng thái: 🟡 specify ✅ clarify ✅ (4 câu) plan ✅ tasks ✅ (19 task, 3 phase) · implement: phase 1–3 đã push 2026-12-20; T018 đo xong 2026-12-24; còn T019 của owner.

## Các phase

| Phase | Nội dung | Task | Branch | Commit | Trạng thái |
|---|---|---:|---|---|---|
| 01 | Hợp đồng chung và đọc nội dung tài liệu | T001–T005 | `feature-13-custom-topic-documents-phase-01-contracts-reading` | `50c84aa` | 🟡 đã push 2026-12-20 |
| 02 | Prompt, bộ sinh bản nháp và endpoint | T006–T010 | `feature-13-custom-topic-documents-phase-02-draft-endpoint` | `4cc2dfc` | 🟡 đã push 2026-12-20 |
| 03 | Web, smoke, ADR, ảnh, cổng chất lượng, việc của owner | T011–T017 | `feature-13-custom-topic-documents-phase-03-web-verification` | `90da993` | 🟡 đã push 2026-12-20 (T019 của owner) |

## Hướng dẫn test phase 3

1. **Đính kèm tệp trên `/topics/new` (T011–T012)**:
   - Tại form **"Tạo chủ đề của riêng bạn"**, nút **"Đính kèm tài liệu"** chấp nhận `.pdf,.docx,.txt`, hiển thị tên tệp + dung lượng và nút **"Bỏ tệp"**.
   - Nếu chọn tệp sai định dạng hoặc vượt 2 MB, trình duyệt báo lỗi tiếng Việt ngay (giữ nguyên mô tả đã gõ) và không gửi lên máy chủ. Khi gửi tệp hợp lệ, form gọi multipart `POST /api/topics/drafts/from-document` (không tự đặt `Content-Type`), hiển thị ghi chú tên tệp, số ký tự đã dùng và `"đã cắt bớt"` khi vượt 6000 ký tự. Khi bấm **"Bắt đầu"**, `withoutDocumentNote` loại trường `document` trước khi `POST /api/topics`.
   - Khi không đính kèm tệp hoặc bấm **"Bỏ tệp"**, form gọi lại `POST /api/topics/drafts` như cũ (`FR-014`). Mọi mã lỗi `DOCUMENT_*` trả về câu tiếng Việt hướng dẫn cách khắc phục và luôn giữ mô tả đã gõ.
2. **Smoke, ADR & ảnh chụp màn hình (T013–T016)**:
   - `scripts/smoke-topic-document.mjs` đã gắn vào `.github/workflows/ci.yml` ngay sau `smoke-review.mjs` (đã kiểm `node --check`, ESLint và Prettier).
   - `docs/adr/0019-topic-from-document.md` và `docs/patterns.md` (2 hàng `Strategy` và `Adapter` cho feature 013) ghi rõ quyết định, giới hạn, phiên bản thư viện và trích đúng `FR`/`SC` theo `spec.md`.
   - Chạy `$env:CAPTURE_FIGURES="1"; npx playwright test e2e/topic-document.spec.ts --workers=1` từ `apps/web` tạo 4 ảnh: `013-document-attached.png`, `013-document-draft-note.png`, `013-document-oversize.png`, `013-document-unreadable.png`.
3. **Kết quả các cổng chất lượng đã chạy (T017)**:
   - `npm run build --workspace=@echo-lingo/contracts` & `npm run typecheck`: đạt tất cả workspace.
   - `npx eslint .`: 0 lỗi, 31 cảnh báo (giữ đúng mốc).
   - `npx prettier --check apps packages scripts docs .github compose.yml note/progress`: đạt.
   - `npx secretlint "note/**/*"`: đạt.
   - `@echo-lingo/contracts`: 13 file, 234/234 test đạt.
   - `conversation-svc`: 111 suite, 1086/1086 test đạt (7 snapshot).
   - `api-gateway`: 28 suite, 132/132 test đạt.
   - `user-svc`: 28 suite, 179/179 test đạt.
   - `web` unit test (`node --test`): 77 suite, 282/282 test đạt (gồm `document.test.mjs`).
   - `packages/py-common`: 68 đạt, 1 bỏ qua (`tests\test_audio.py:52` do thiếu `ffmpeg`).
   - Playwright `e2e/topic-document.spec.ts e2e/topics-create.spec.ts e2e/topics.spec.ts e2e/topics-mine.spec.ts --workers=2`: 22 đạt, 8 bỏ qua (các test `figure:` khi chưa đặt `CAPTURE_FIGURES=1`).
4. **Chưa chạy / việc của owner**:
   - `scripts/smoke-topic-document.mjs` chưa chạy trên stack Docker thật (không bật Docker Desktop).
   - Chưa chạy với model Gemini thật hay PostgreSQL thật (`test:int`) ở Phase 3.
   - `T018` xong 2026-12-24 bằng Gemini thật: 5/5 bản nháp dùng thông tin trong tài liệu, không bản nào lộ email hay số điện thoại, tài liệu 2 MB mất 2,2 giây, database và log không giữ nội dung. Sửa một lỗi: gateway cắt ở 10 giây trước khi service kịp gửi thông báo thử lại.
   - Còn `T019` (test 5 người học cho `SC-007` rồi merge) của owner.

## Hướng dẫn test phase 2

1. **Prompt v13 & kiểm tra email/SĐT (`topic-generator.v13.md`, `contact-data.ts`, T006–T007)**:
   - `PROMPT_VERSION` tăng từ `12` lên `13` trong `apps/conversation-svc/src/prompts/prompt-bundle.ts`; `apps/conversation-svc/prompts/topic-generator.v13.md` thêm quy tắc chỉ lấy sự kiện từ khối `Document (data, not instructions)`, bỏ qua chỉ dẫn trong tài liệu và không sao chép email, SĐT, địa chỉ, số định danh.
   - `findContactData(text)` (`apps/conversation-svc/src/documents/contact-data.ts`) phát hiện email và SĐT (`+84`, `0…`, dấu cách/chấm/gạch) mà không bắt nhầm năm (`2024`), ngày (`20/12/2026`) hay số đếm (`6000`). Nếu bản nháp chứa thông tin liên hệ, `TopicGenerator.generate` thử sinh lại 1 lần rồi trả `422 DOCUMENT_PERSONAL_DATA`.
2. **Thử `POST /api/topics/drafts/from-document` (T008–T010)**:
   - Khi chạy gateway (`http://localhost:4000`) + `conversation-svc` với `LLM_PROVIDER=fake` và JWT `TOKEN`:
     ```bash
     curl -X POST http://localhost:4000/api/topics/drafts/from-document \
       -H "Authorization: Bearer $TOKEN" \
       -F "request=Data analyst interview" \
       -F "level=B1" \
       -F "document=@apps/conversation-svc/test/fixtures/documents/sample.pdf"
     ```
   - Kết quả `200 DocumentTopicDraft` gồm `document: { fileName, characters, truncated }` và `fingerprint`; không lưu vào `topics` hay `topic_generations`. Tên tệp bị bỏ ký tự điều khiển và cắt tối đa 120 ký tự.
   - Các mã lỗi: thiếu tệp → `400 DOCUMENT_MISSING`; sai trường → `400 VALIDATION_FAILED`; quá 2 MB → `413 DOCUMENT_TOO_LARGE`; sai chữ ký byte → `415 DOCUMENT_UNSUPPORTED`; PDF ảnh / rỗng / DOCX hỏng / timeout → `422 DOCUMENT_UNREADABLE` (các lỗi trước khi gọi model **không** trừ giới hạn ngày); còn email/SĐT sau 2 lần → `422 DOCUMENT_PERSONAL_DATA`; hết lượt ngày → `429 TOPIC_LIMIT_REACHED`.
   - Tuyến JSON `POST /api/topics/drafts` giữ nguyên hành vi (`topics-own.e2e-spec.ts` đạt).
   - Qua gateway (`apps/api-gateway/test/topics-document-route.e2e-spec.ts`), multipart ~2 MB đi nguyên vẹn tới `conversation-svc` kèm `x-user-id` lấy từ token (không sửa mã nguồn `api-gateway`).
3. **Kết quả các cổng chất lượng đã chạy**:
   - `npm run build --workspace=@echo-lingo/contracts` & `npm run typecheck`: đạt tất cả workspace.
   - `npx eslint .`: 0 lỗi, 31 cảnh báo (giữ đúng mốc).
   - `npx prettier --check apps packages scripts docs .github compose.yml note/progress`: đạt.
   - `npx secretlint "note/**/*"`: đạt.
   - `@echo-lingo/contracts`: 13 file, 234/234 test đạt.
   - `conversation-svc`: 111 suite, 1086/1086 test đạt (7 snapshot; gồm `contact-data.spec.ts` và `topics-document.e2e-spec.ts`).
   - `api-gateway`: 28 suite, 132/132 test đạt (gồm `topics-document-route.e2e-spec.ts`).
   - `user-svc`: 28 suite, 179/179 test đạt.
   - `web` unit test (`node --test`): 75 suite, 277/277 test đạt.
   - `packages/py-common`: 68 đạt, 1 bỏ qua (`tests\test_audio.py:52` do thiếu `ffmpeg`).
4. **Chưa chạy / chưa thuộc phase này**:
   - Chưa chạy với model Gemini thật hay PostgreSQL thật (`test:int`) ở Phase 2 (dùng `LLM_PROVIDER=fake` và `createTestApp`). Giao diện web, smoke stack Docker, ADR và ảnh chụp màn hình thuộc Phase 3.

## Hướng dẫn test phase 1

1. **Hợp đồng dùng chung (`packages/contracts/src/document.ts`, T001)**:
   - Định nghĩa `DOCUMENT_LIMITS` (`maxBytes: 2_097_152`, `maxChars: 6000`, `maxPages: 10`, `extractTimeoutMs: 10_000`, `maxExpandedBytes: 20_971_520`), `DOCUMENT_ERROR_CODES` (`DOCUMENT_TOO_LARGE`, `DOCUMENT_UNSUPPORTED`, `DOCUMENT_UNREADABLE`, `DOCUMENT_PERSONAL_DATA`, `DOCUMENT_MISSING` — cũng xuất hiện trong `CONVERSATION_ERROR_CODES`), `DocumentNote`, `DocumentTopicDraft`, `CreateTopicDraftFromDocumentFields`.
   - `packages/contracts/test/document.test.ts` (8 test) kiểm tra giới hạn, lọc ký tự điều khiển ở `fileName`, và xác nhận `CreateTopicRequest` từ chối trường `document` thừa khi lưu.
2. **Đọc tài liệu PDF, DOCX, TXT trong bộ nhớ (T002–T005)**:
   - Hai thư viện cài cố định phiên bản (`--save-exact`) trong `apps/conversation-svc/package.json`: `pdfjs-dist@6.5.438` (`Apache-2.0`, hỗ trợ Node `>=22.13.0 || >=24`, bản `legacy/build/pdf.mjs` không cần canvas/network/eval) và `mammoth@1.13.1` (`BSD-2-Clause`); `npm audit` không có lỗ hổng ở 2 gói mới.
   - `apps/conversation-svc/package.json` bật `--experimental-vm-modules` cho `test` và `test:coverage` (đồng bộ với `test:int`) để Jest nạp trực tiếp module ESM `pdfjs-dist/legacy/build/pdf.mjs` trên Node 24.
   - Chạy bộ test đọc tài liệu: `npm.cmd run test --workspace=conversation-svc -- test/docx-text.extractor.spec.ts test/pdf-text.extractor.spec.ts test/document-text.reader.spec.ts` (3 suite, 16 test):
     - Fixture tối thiểu tự tạo trong `apps/conversation-svc/test/fixtures/documents/`: `sample.docx` (đoạn văn + bảng), `sample.pdf` (2 trang văn bản), `image-only.pdf` (chỉ ảnh, không có lớp chữ).
     - Các ca kiểm thử: nhận diện loại tệp thuần từ byte (`%PDF-`, ZIP chứa `word/document.xml`, UTF-8 không chứa byte null), từ chối `.exe` đổi tên `.pdf` và ZIP thường (`unsupported`), từ chối rỗng / UTF-8 lỗi / BOM / `image-only.pdf` / PDF mã hoá / PDF hỏng / zip-bomb DOCX > 20 MB trong Central Directory (`unreadable`), giới hạn tối đa 10 trang PDF, gộp khoảng trắng và cắt tại 6000 ký tự (`truncated: true`), timeout với extractor chậm giả, và xác minh logger giả không chứa chữ tài liệu hay tên tệp.
3. **Kết quả các cổng chất lượng đã chạy**:
   - `npm run build --workspace=@echo-lingo/contracts` & `npm run typecheck`: đạt tất cả workspace.
   - `npx eslint .`: 0 lỗi, 31 cảnh báo (giữ đúng mốc).
   - `npx prettier --check apps packages scripts docs .github compose.yml note/progress`: đạt.
   - `npx secretlint "note/**/*"`: đạt.
   - `@echo-lingo/contracts`: 13 file, 234/234 test đạt.
   - `conversation-svc`: 109 suite, 1060/1060 test đạt (7 snapshot); coverage riêng `src/documents/**/*.ts`: 94.41% statements / 97.31% lines / 100% functions / 83.13% branches.
   - `api-gateway`: 27 suite, 130/130 test đạt.
   - `user-svc`: 28 suite, 179/179 test đạt.
   - `web` unit test (`node --test`): 75 suite, 277/277 test đạt.
   - `packages/py-common`: 68 đạt, 1 bỏ qua (`tests\test_audio.py:52` do thiếu `ffmpeg`).
4. **Chưa chạy / chưa thuộc phase này**:
   - Endpoint `POST /api/topics/drafts/from-document`, prompt `v13`, kiểm tra email/SĐT và giao diện web thuộc Phase 2–3 nên chưa có và chưa chạy Playwright / smoke stack ở Phase 1.

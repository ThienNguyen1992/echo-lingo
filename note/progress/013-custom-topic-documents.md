# 013 · custom-topic-documents

> Spec: `specs/013-custom-topic-documents/` (spec, plan, research, data-model, contracts, quickstart, tasks; thư mục `specs/` không nằm trong git) · Nguồn: `note/FEATURES.md` mục 18, `note/PLAN.md` dòng 39 và 013.
> Mục tiêu: cho phép người học đính kèm một tài liệu (PDF, DOCX hoặc TXT, tối đa 2 MB) cùng mô tả khi tạo chủ đề tuỳ chỉnh; nội dung chỉ đọc trong bộ nhớ và không lưu hay ghi log.
> Trạng thái: 🟡 specify ✅ clarify ✅ (4 câu) plan ✅ tasks ✅ (19 task, 3 phase) · implement: phase 1 đã commit.

## Các phase

| Phase | Nội dung | Task | Branch | Commit | Trạng thái |
|---|---|---:|---|---|---|
| 01 | Hợp đồng chung và đọc nội dung tài liệu | T001–T005 | `feature-13-custom-topic-documents-phase-01-contracts-reading` | `PHASE1HASH` | 🟡 đã commit, chưa push |
| 02 | Prompt, bộ sinh bản nháp và endpoint | T006–T010 | — | — | ⚪ chưa làm |
| 03 | Web, smoke, ADR, ảnh, cổng chất lượng, việc của owner | T011–T019 | — | — | ⚪ chưa làm |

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

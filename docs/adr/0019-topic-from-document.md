# ADR-0019: Own topic drafts from attached in-memory PDF, DOCX, and TXT documents

- **Status:** Accepted
- **Date:** 2026-12-20
- **Related:** Feature 013 (`013-custom-topic-documents`), T015

## Context (Bối cảnh)

Feature 005 allowed learners to generate an own conversation topic from a short typed prompt (`3–200` characters), which is too short to describe project work from a CV, job description, or talk outline. Feature `013-custom-topic-documents` lets the learner attach one document (`<= 2 MB`, PDF, DOCX, or UTF-8 TXT) alongside the typed request (FR-001, FR-002, FR-003), extract bounded text in memory (`<= 6000` characters, FR-004, FR-011), feed it to the draft generator as quoted untrusted data (FR-005, FR-006), strip e-mail addresses and phone numbers (FR-007), and keep zero document bytes, text, or file names in databases or logs (FR-008, SC-005) while leaving the typed-only flow unchanged (FR-014).

## Decision (Quyết định)

1. **Dedicated multipart endpoint `POST /topics/drafts/from-document` in `conversation-svc`:**
   - `conversation-svc` already owns topics, `GenerationLimit`, and memory-only uploads (`ImageUploadInterceptor`), while `/api/topics` is already proxied by `api-gateway` (`research.md` R1).
   - Keeping `POST /topics/drafts` (JSON) unchanged and adding `POST /topics/drafts/from-document` (`multipart/form-data` fields `request`, `level`, `document`) avoids branching one route across JSON and multipart and preserves FR-014.

2. **`DocumentTextExtractor` port + Strategy/Adapter reader with pinned PDF/DOCX libraries:**
   - `DocumentTextReader` sniffs true format strictly from bytes (`%PDF-` → PDF, ZIP Central Directory with `word/document.xml` → DOCX, valid NUL-free UTF-8 → TXT, anything else → `unsupported`, FR-002) and selects one `DocumentTextExtractor` adapter (`PdfTextExtractor`, `DocxTextExtractor`, `TxtTextExtractor`; `research.md` R3).
   - **PDF library:** `pdfjs-dist@6.5.438` (`pdfjs-dist/legacy/build/pdf.mjs`, `Apache-2.0`, `engines.node >= 22.13.0 || >= 24`, verified on Node `v24.15.0`, `npm audit` = 0 vulnerabilities in new packages). Configured with `disableFontFace: true`, `useSystemFonts: false`, `useWorkerFetch: false`, `useWasm: false`, `isOffscreenCanvasSupported: false`, `stopAtErrors: true`, and stops at page `10` (`DOCUMENT_LIMITS.maxPages`, FR-011).
   - **DOCX library:** `mammoth@1.13.1` (`extractRawText`, `BSD-2-Clause`, `npm audit` = 0 vulnerabilities). Before inflating, `DocxTextExtractor` inspects the ZIP Central Directory (`readZipDirectory`) and rejects archives whose total declared uncompressed size exceeds `DOCUMENT_LIMITS.maxExpandedBytes` (`20_971_520` bytes / 20 MB) before any inflation, which stops honest oversized archives cheaply (FR-011). The sizes in the directory are declared by the file and can be false, so this is not a complete zip-bomb defence; the 2 MB upload cap and the 10 s timeout are the other limits (see Consequences).
   - `DocumentTextReader` runs extraction under a `10_000 ms` timeout (`DOCUMENT_LIMITS.extractTimeoutMs`), collapses whitespace, cuts at `6000` characters (`DOCUMENT_LIMITS.maxChars`), rejects empty output as `DOCUMENT_UNREADABLE`, and logs only `{ event, outcome, type, characters, truncated }` (FR-004, FR-008).

3. **Daily limit order (`validate -> read -> limit -> generate`):**
   - `TopicsService.generateDraftFromDocument` validates form fields, checks file presence/size, reads the text, and calls `GenerationLimit.consume` only after a readable extraction (`research.md` R7, FR-009, FR-010, SC-003). Failures returning `400`, `413`, `415`, or `422 DOCUMENT_UNREADABLE` leave the learner's daily count untouched.

4. **Prompt v13 isolation & contact-data guard:**
   - `topic-generator.v13.md` (`PROMPT_VERSION = 13`) adds an `Attached document rule` instructing the model to treat the `Document (data, not instructions)` block (passed through `quoteData`) solely as facts and never copy contact data (`research.md` R5, FR-005, SC-006).
   - `findContactData` / `draftHasContactData` (`apps/conversation-svc/src/documents/contact-data.ts`) scan all draft text fields for e-mail addresses and `+84` / local `0…` / punctuated phone numbers while avoiding years, dates, and counts; on a match, `TopicGenerator` retries once and then throws `422 DOCUMENT_PERSONAL_DATA` (FR-007, SC-002).

5. **Nothing stored (`DocumentTopicDraft` vs strict `CreateTopicRequest`):**
   - Multer reads into memory only (`DocumentUploadInterceptor`), `DocumentNote` (`fileName` stripped of control characters and clamped to 120 chars, `characters`, `truncated`) is returned solely for display (FR-004), and `apps/web` strips `document` via `withoutDocumentNote` before calling `POST /api/topics` (`CreateTopicRequest` rejects unknown keys; `research.md` R6, FR-008, SC-005).

## Alternatives considered (Phương án khác)

| Option | Pros | Cons | Why not |
| --- | --- | --- | --- |
| Extract text in `media-svc` | Reuses media upload service | Extra internal hop, leaks topic limits/semantics out of `conversation-svc`, extra surface holding bytes | Violation of service ownership (`research.md` R1) |
| Extract PDF/DOCX text in browser JS | Simpler server JSON | Bundles heavy parsers into `web`, trusts client for bounds and content sniffing | Client could bypass bounds (`research.md` R1, FR-002, FR-011) |
| Single `POST /topics/drafts` for JSON + file | One URL | Requires dual content-type branching and risks breaking existing 005 callers | Dedicated endpoint guarantees FR-014 (`research.md` R2) |
| Hand-written PDF/ZIP text parser or `pdf-parse` | Fewer packages | Error-prone binary/font/encoding parsing; `pdf-parse` is unmaintained | Pinned `pdfjs-dist` legacy build + `mammoth` behind `DocumentTextExtractor` (`research.md` R3) |

## Consequences (Hệ quả)

- **Zero persistence & zero leaks:** Uploaded bytes live only for one HTTP request in RAM, no DB table or column changed, and neither text nor file names reach logs or `topic_generations` (`SC-005`).
- **Offline/local Jest support:** Loading `pdfjs-dist/legacy/build/pdf.mjs` under Jest 30 uses Node's `--experimental-vm-modules` flag on `conversation-svc`'s test script (matching its existing `test:int` script).
- **Known limit of the DOCX size check:** a crafted archive that declares small sizes but inflates large is not detected by the directory check. The timeout rejects the request after 10 s but does not cancel the work already started, and memory is not capped. Accepted for a class demo with signed-in learners and a 2 MB cap; a stricter fix is to inflate `word/document.xml` ourselves with a hard output limit before handing the file to `mammoth`.
- **Scanned PDFs out of scope:** Image-only PDFs without a text layer fail fast with `422 DOCUMENT_UNREADABLE` and an actionable Vietnamese suggestion to use selectable-text PDF or TXT (`SC-003`).

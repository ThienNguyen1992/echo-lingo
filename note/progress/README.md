# Tiến độ EchoLingo

> Mỗi feature có một file riêng trong thư mục này. Cập nhật **sau mỗi lần commit + push một
> phase** (quy trình ở cuối file).
> Cập nhật lần cuối: **2026-12-30**, sau đợt làm thêm trên nhánh `final`: model chạy trên máy sửa lỗi và trò chuyện
> tốt hơn (012, 003), lỗi ngữ pháp khi nói không còn bị tự sửa mất (012), trang theo dõi AI, Gemini hết lượt thì
> chuyển sang Ollama (003), test có database riêng (001). Mỗi file ghi trong mục "Thêm sau … 2026-12-30".

## Tổng quan

| Feature | Spec Kit | Phase xong | Task xong | Trạng thái |
|---|---|---|---:|---|
| [001 platform-foundation](001-platform-foundation.md) | specify ✅ plan ✅ tasks ✅ | 10 / 10 | 120 / 120 | ✅ xong 2026-12-11: chạy full stack bằng Docker Engine trong WSL, converge: Converged (ảnh + ghi chú chưa commit) |
| [002 auth-user](002-auth-user.md) | specify ✅ plan ✅ tasks ✅ | 10 / 10 | 74 / 76 | 🟡 code xong; đã chạy tay quickstart mục 1–5 (2026-12-22); còn T069, T070 (cần Google thật) |
| [003 text-conversation](003-text-conversation.md) | specify ✅ plan ✅ tasks ✅ | 9 / 9 | 86 / 86 | ✅ xong; đo Gemini thật đạt SC-002/004/005/006 (SC-002 ở nhịp gõ bình thường), converge: Converged |
| [004 voice-conversation](004-voice-conversation.md) | specify ✅ plan ✅ tasks ✅ | 10 / 10 | 105 / 105 | ✅ xong; đã push 10 nhánh (2026-12-11); đã đo SC-001…006 bằng model thật (đạt); converge làm tay |
| [005 topic-modes](005-topic-modes.md) | specify ✅ plan ✅ tasks ✅ | 10 / 10 | 86 / 86 | 🟡 phase 9 (prompt v6, đo vòng 3, 17 chủ đề) đã push 2026-12-13; phase 10 (đo SC-006 vòng 4) đã có trên GitHub (kiểm 2026-12-22); converge: Converged |
| [006 youtube-suggestion](006-youtube-suggestion.md) | specify ✅ clarify ✅ plan ✅ tasks ✅ analyze ✅ | 8 / 8 | 65 / 67 | 🟡 phase 1–7 đã push 2026-12-16; phase 8 (`fa311da`) đã push 2026-12-16; đo Gemini thật 2026-12-22: SC-001 đạt (17/18, 0 thừa); converge xong 2026-12-22; còn T059, T063 cần khoá YouTube |
| [007 image-discussion](007-image-discussion.md) | specify ✅ clarify ✅ plan ✅ tasks ✅ analyze ✅ | 9 / 9 | 85 / 87 | 🟡 phase 1–9 (`a932943`, `a4bb130`, `d695b0f`, `aae5075`, `bf63c9b`, `493e7ce`, `737a659`, `dff6ea0`, `ce84ad5`) đã có trên GitHub (kiểm 2026-12-22); T082 xong; T006, T085, T086 xong (Gemini thật); còn T084, T087 cần owner |
| [008 pronunciation-practice](008-pronunciation-practice.md) | specify ✅ plan ✅ tasks ✅ | 10 / 10 | 89 / 92 | 🟡 phase 1–10 đã push 2026-12-15; còn T090 (20 bản ghi nghiệm thu), T091 (đã chạy tay 2026-12-22, còn hallway test), T092 (converge) |
| [009 avatar-virtual-mc](009-avatar-virtual-mc.md) | specify ✅ clarify ✅ plan ✅ tasks ✅ | 5 / 5 | 41 / 43 | 🟡 phase 1 (`7ca7696`), phase 2 (`5543ef1`), phase 3 (`2449993`), phase 4 (`bfc51c9`) và phase 5 (`6b53cf1`) đã push 2026-12-21; đã chạy tay quickstart 2026-12-22; còn T041, T043 của owner |
| [010 session-feedback](010-session-feedback.md) | specify ✅ clarify ✅ plan ✅ tasks ✅ analyze ✅ | 7 / 7 | 74 / 76 | 🟡 phase 1–7 (`904c9f0`, `dc9859d`, `75bf0ce`, `47096e7`, `772f83f`, `dcff354`, `7fd213c`) đã push 2026-12-19; T070, T072 đo xong 2026-12-24; còn T071, T073 cần owner; nhánh gộp cũ `feature-10-session-feedback` đã push |
| [011 vocab-review-fsrs](011-vocab-review-fsrs.md) (tuỳ chọn) | specify ✅ clarify ✅ plan ✅ tasks ✅ | 4 / 4 | 25 / 27 | 🟡 phase 1–4 (`72f4da1`, `57cfbfd`, `2888971`, `44d7620`) đã push 2026-12-20; còn T026–T027 cần owner |
| [012 correction-modes](012-correction-modes.md) | specify ✅ clarify ✅ plan ✅ tasks ✅ | 10 / 10 | 72 / 72 | 🟡 phase 1–9 đã push; phase 10 (converge 2026-12-25: 7 việc, đã sửa hết) đã push trên `final` (`9fb5289`); SC-001, SC-003 đạt bằng Gemini thật; còn SC-009 cần người dùng thử |
| [013 custom-topic-documents](013-custom-topic-documents.md) | specify ✅ clarify ✅ plan ✅ tasks ✅ | 3 / 3 | 18 / 19 | 🟡 phase 1–3 (`50c84aa`, `4cc2dfc`, `90da993`) đã push 2026-12-20; T018 đo xong 2026-12-24; còn T019 cần owner |
| [014 weakness-practice](014-weakness-practice.md) | specify ✅ clarify ✅ (2 câu) plan ✅ tasks ✅ analyze ✅ | 4 / 4 | 33 / 34 | 🟡 phase 1 (`2f8695d`), phase 2 (`c83b0aa`), phase 3 (`8405ab2`), phase 4 (`8b610a1`) đã push 2026-12-22; đã chạy tay quickstart; T033 xong 2026-12-24; còn T034 của owner |
| [015 account-deletion](015-account-deletion.md) | specify ✅ clarify ✅ plan ✅ tasks ✅ | 3 / 3 | 18 / 19 | 🟡 3 phase đã push 2026-12-20 (`ea2b14d`, `04aed09`, `7bed43f`); T018 xong 2026-12-22; còn T019 của owner |
| [016 learner-memory](016-learner-memory.md) | specify ✅ clarify ✅ plan ✅ tasks ✅ analyze ✅ | 6 / 6 | 42 / 44 | 🟡 phase 1 (`c6716d9`), phase 2 (`65460fb`), phase 3 (`a7e4000`), phase 4 (`a951ec8`), phase 5 (`e6c9a03`) và phase 6 đã push trong nhánh `final` (`775858c`); đã đo bằng Gemini thật 2026-12-23 và 2026-12-24; còn T043–T044 của chủ dự án |

Ký hiệu: ✅ xong và đã push · 🟡 đang làm · ⚪ chưa làm.

Thứ tự làm theo đường găng SD-34: `001` → `002` → `003` → `004` → `008` → `006` → `005` → `007`
→ `009` → `010`.

## Quy ước branch

Theo skill `commit-task`, mỗi phase có một branch `feature-<NN>-<feature>-phase-<PP>-<slug>`.
Branch đó gồm **đúng 1 commit** (đã squash) nằm trên `main` và chứa mọi việc từ phase 1 đến
phase đó. Vì vậy, muốn test phase N chỉ cần checkout branch của phase N; các phase trước đã có sẵn.

```powershell
git fetch origin
git switch <branch của phase>
npm ci
```

## Quy trình cập nhật (sau mỗi lần commit + push một phase)

1. File `README.md` này: cập nhật dòng của feature trong bảng **Tổng quan** (phase xong, task
   xong, trạng thái, phase tiếp theo) và ngày cập nhật.
2. File của feature, bảng **Các phase**: điền branch, commit (`git log -1 --format=%h`) và đổi
   trạng thái sang ✅ pushed.
3. File của feature: thêm mục `## Phase N — … ✅` gồm:
   - **Đã làm**: 3–6 dòng về những gì người dùng hoặc dev thấy được.
   - **Test những gì → cách test → kết quả mong đợi**: một bảng; mỗi dòng ghi yêu cầu (FR/SC/task),
     lệnh PowerShell chạy được ngay và kết quả cụ thể (con số, chuỗi phải thấy).
   - **Checkpoint**: lấy từ `tasks.md`, ghi ngày đã chạy thật và kết quả (pass hay lỗi gì).
4. Bỏ phase vừa xong khỏi bảng "Sẽ test gì".
5. Ghi rõ những gì **chưa** kiểm tra được (ví dụ: chưa có PR, CI chưa chạy).
6. Feature mới vừa chạy `/speckit-tasks`: điền bảng **Các phase** từ `specs/<feature>/tasks.md`.

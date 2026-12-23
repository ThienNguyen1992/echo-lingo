# 016 · learner-memory (trí nhớ về người học, tìm bằng vector)

> Spec: `specs/016-learner-memory/` (không nằm trong git) · Quyết định: `docs/adr/0022-learner-memory-and-vector-search.md`
> Mục tiêu: bạn trò chuyện AI nhớ điều người học đã kể ở các buổi trước và nhắc lại đúng lúc; thẻ sửa lỗi chỉ ra lần trước người học từng sai cùng quy tắc.
> Trạng thái: 🟡 specify ✅ clarify ✅ plan ✅ tasks ✅ (44 task, 6 phase) analyze ✅ · implement: phase 3, 4, 5 xong; còn T009 và T039 (đo bằng `gemini-2.5-flash`), T013 (sửa `.env`), T043–T044 của chủ dự án.

## Các phase

| Phase | Nội dung | Task | Branch | Commit | Trạng thái |
|---|---|---:|---|---|---|
| 01 | Bộ câu hỏi, `/embeddings`, script đo | T001–T009 | `feature-16-learner-memory-phase-01-search-proof` | `c6716d9` | 🟡 đã commit, chưa push; T009 chờ đo bằng `gemini-2.5-flash` |
| 02 | pgvector, ADR, contracts, migration, kho trí nhớ | T010–T018 | `feature-16-learner-memory-phase-02-vector-store` | `65460fb` | 🟡 đã commit, chưa push; T013: đã chép và đối chiếu dữ liệu 2026-12-23, chờ chủ dự án sửa `CONVERSATION_DB_URL` |
| 03 | Nhớ sau buổi học, trang xem/xoá, câu hỏi bật/tắt | T019–T026 | `feature-16-learner-memory-phase-03-remember` | `a7e4000` | 🟢 đã commit, chưa push |
| 04 | Nhắc lại trong lúc trò chuyện | T027–T032 | `feature-16-learner-memory-phase-04-recall` | `a951ec8` | 🟢 đã commit, chưa push |
| 05 | Lỗi này bạn từng mắc | T033–T036 | `feature-16-learner-memory-phase-05-past-mistakes` | `e6c9a03` | 🟢 đã commit, chưa push |
| 06 | Đo thật, riêng tư, tài liệu | T037–T042 | `feature-16-learner-memory-phase-06-proof` | commit chứa file này | 🟡 đã commit, chưa push; T039 chờ hạn mức Gemini |

## Hướng dẫn test phase 1

1. Python: `.venv/Scripts/python.exe -m pytest apps/speech-svc -q` → đạt (test model thật bị bỏ qua nếu không đặt `REAL_SPEECH=1`).
2. Script đo: `npm run test:scripts` → đạt.
3. Đo tìm kiếm: bật speech-svc với model thật rồi chạy `node scripts/eval-memory.mjs --tts`. Mong đợi: điều cần nhớ nằm trong 3 kết quả đầu 100 % (từ khoá 60 %), vector chậm nhất dưới 150 ms (đã đo 14 ms).

## Hướng dẫn test phase 2

Phase này chưa có màn hình mới: chỉ có database, contracts và phần lưu/tìm.

1. **Test tự động**: `npm test --workspace=@echo-lingo/contracts` (278), `--workspace=user-svc` (211), `--workspace=conversation-svc` (1296) đều đạt.
2. **Cài đặt trí nhớ**: `PATCH /api/users/me` với `{"memoryEnabled": true}` → lưu; gửi `null` → 400; người mới có giá trị `null` (chưa hỏi).
3. **PostgreSQL có pgvector**: `npm run infra:up`, rồi `CONVERSATION_DB_URL` trỏ cổng 5434 và `npm run db:migrate:local`. Volume tạo trước phase này cần thêm extension một lần (lệnh trong ADR-0022).
4. **Kho trí nhớ trên database thật**: đặt `CONVERSATION_DB_TEST_URL` rồi `npm run test:int --workspace=conversation-svc` → 92 đạt, 3 bỏ qua (cần MinIO). Trong đó `memory.repository.int-spec.ts` kiểm: không thấy trí nhớ của người khác, một buổi chỉ lưu một lần, tối đa 100 điều, xoá tài khoản xoá hết.

**Lưu ý**: từ nhánh này conversation-svc cần migration `0014_learner_memory`, không chạy được với PostgreSQL thiếu pgvector (bản cài trên Windows).

## Hướng dẫn test phase 3

Cần `CONVERSATION_DB_URL` trỏ cổng 5434 (T013). Bạn AI nhắc lại điều đã nhớ từ phase 4.

1. **Test tự động**: `npm test --workspace=conversation-svc` (1332), `--workspace=web` (351), `apps/api-gateway` (168) và Playwright `e2e/memory.spec.ts` (12) đều đạt.
2. **Câu hỏi lần đầu**: đăng ký tài khoản mới, mở **Luyện nói** → thẻ "Cho bạn AI nhớ điều bạn kể nhé?". Bấm "Để sau" hoặc tải lại trang → tắt, không hỏi lại. Nút "Bắt đầu" luôn bấm được.
3. **Nhớ sau buổi học**: bấm "Bật", vào **Trò chuyện tự do**, gửi ít nhất 3 câu, ví dụ `I like green tea.`, `I have a cat called Miu.`, `I want to work in Japan.`, rồi **Kết thúc**. Vài giây sau mở **Cài đặt → Xem trí nhớ của AI** → có 3 điều, kèm câu gốc và ngày. Với `LLM_PROVIDER=fake`, chỉ các mẫu câu như trên được nhận ra.
4. **Xoá**: bấm "Xoá", xác nhận → mất khỏi danh sách, tải lại trang vẫn mất.
5. **Tắt**: gạt nút, nói một buổi nữa → danh sách không thêm gì.
6. **Không được nhớ**: buổi theo chủ đề, buổi dưới 3 câu, số điện thoại, email, sức khoẻ, tôn giáo.

**Đã thử thật** 2026-12-23: bước 2 (bấm "Bật"), 3 và 4 trên trình duyệt với model giả và vector thật. `gemini-3.1-flash-lite` được gọi một lần với 8 câu tự đặt: giữ 2 điều đúng, bỏ sức khoẻ, tôn giáo và số điện thoại. Độ chính xác (SC-003) đo ở phase 6.

## Hướng dẫn test phase 4

Cần `CONVERSATION_DB_URL` trỏ cổng 5434 (T013), speech-svc đang chạy và tài khoản đã có vài điều được nhớ (phase 3).

1. **Test tự động**: `npm test --workspace=conversation-svc` (1364) đạt; `test:int` trên PostgreSQL có pgvector: 94 đạt, 3 bỏ qua (cần MinIO).
2. **Câu mở đầu**: mở **Trò chuyện tự do** → bạn AI hỏi về một điều đã nhớ; mở buổi nữa → điều khác. Chưa có gì được nhớ → câu chào như cũ.
3. **Nhắc đúng lúc**: nói `I drank some tea after lunch.` → bạn AI nhắc "Likes green tea". Nói `The bus was late again this morning.` → không nhắc gì.
4. **Hỏi thẳng**: `What do you remember about me?` (cần Gemini thật) → kể tối đa 3 điều và chỉ tới trang "AI nhớ gì về bạn".
5. **Tắt trí nhớ** trong Cài đặt → buổi mới chào như cũ, không nhắc gì.
6. **Khi tìm kiếm hỏng**: đặt `MEMORY_RECALL_TIMEOUT_MS=1` rồi chạy lại conversation-svc → vẫn trả lời bình thường, không báo lỗi, chỉ không nhắc điều cũ trong câu trả lời.

**Đã thử thật** 2026-12-23: bước 2, 3, 5 trên trình duyệt với model giả và vector thật (tìm mất 13–23 ms). `gemini-3.1-flash-lite` với prompt thật, 14 câu hỏi tự đặt: nhắc đúng lúc, hỏi thăm kế hoạch đã qua, không làm theo lệnh cài trong trí nhớ. Một câu ("chưa biết gì về bạn" khi danh sách rỗng) sai luật, đã sửa prompt và hỏi lại 3 lần đều đúng. Số liệu chính thức (SC-004, SC-005, SC-010) đo ở phase 6.

## Hướng dẫn test phase 5

Cần `CONVERSATION_DB_URL` trỏ cổng 5434 (T013). Không cần bật trí nhớ: lỗi cũ là lỗi đã lưu sẵn của bạn.

1. **Test tự động**: `npm test --workspace=conversation-svc` (1383) đạt; `test:int` trên PostgreSQL: 98 đạt, 3 bỏ qua (cần MinIO); Playwright: 234 đạt.
2. **Mắc lại lỗi cũ**: mở **Trò chuyện tự do**, nói `Yesterday I go to the supermarket.`, kết thúc. Mở buổi mới, nói `Yesterday I go to the shop and buy a apple.` → thẻ sửa lỗi có dòng "Lỗi này bạn từng mắc" với câu siêu thị, câu đúng và ngày.
3. **Lỗi mới**: buổi đầu tiên của một lỗi → thẻ như cũ, không có dòng đó.
4. **Tải lại trang** hoặc mở **Lịch sử → Lỗi trong buổi này** → vẫn đúng câu cũ đó.
5. **Ưu tiên trôi chảy**: lúc nói không hiện gì; dòng này chỉ có trong **Lỗi trong buổi này**.
6. **"Đây không phải lỗi"** ở câu cũ → mở lại buổi sau, dòng đó biến mất.

Lỗi lưu trước phase này chưa có tên quy tắc nên không được so; lần khớp đầu tiên là từ buổi thứ hai.

**Đã thử thật** 2026-12-23: bước 2, 4 trên trình duyệt với model giả. `gemini-3.1-flash-lite` với prompt thật, 13 câu tự đặt: 4/4 lỗi lặp lại được gọi đúng tên cũ, 2/2 lỗi khác có tên mới, câu đúng không bị bắt lỗi, lệnh cài trong tên quy tắc bị bỏ qua. Độ chính xác chính thức (SC-001, SC-002) đo trên câu hỏi mới ở phase 6.

**Chưa chạy**: cả stack bằng `docker compose` với image mới (CI job `docker` sẽ chạy khi push).

## Hướng dẫn test phase 6

1. **Test tự động**: `npm run test:coverage --workspace=conversation-svc` (1383) đạt, thư mục `memory` có ngưỡng 70 % riêng; `npm run test:scripts` (95) đạt; `test:int` trên PostgreSQL có pgvector: 102 đạt, 3 bỏ qua (cần MinIO).
2. **Riêng tư**: `memory-privacy.int-spec.ts` cho hai người học cùng nói một điều và mắc cùng một lỗi. Không ai đọc, sửa hay xoá được của người kia; xoá tài khoản thì không còn điều nhớ, vector, lỗi hay tên quy tắc nào; bộ ghi nhớ chạy xong sau khi xoá cũng không thêm gì.
3. **Đo với Gemini thật** (sau 15:00, khoảng 300 lượt gọi, nên chia hai ngày):
   - `npm run build --workspace=conversation-svc`, bật speech-svc với model thật, đặt `PARTS=words` rồi chạy `node scripts/measure-memory.mjs` (110 lượt).
   - Bật cả hệ thống với `LLM_PROVIDER=gemini`, đặt `PARTS=stack` rồi chạy lại (190 lượt).
   - Hết hạn mức thì script dừng và in bảng tạm; hôm sau chạy lại đúng lệnh đó, nó làm tiếp phần còn thiếu.
   - Mục "To read" là các câu máy chấm bằng danh sách từ, cần người đọc lại.
4. **Ảnh cho báo cáo**: `docs/report/figures/016-question.png`, `016-memories.png`, `016-earlier-mistake.png`.

**Chạy thử script** 2026-12-23 bằng model nhẹ `gemini-3.1-flash-lite`, chưa phải số liệu chính thức. Model này cũng hết 500 lượt trong ngày ở vòng 8, nên phần sau còn dở:

| Tiêu chí | Kết quả thử | Mục tiêu |
|---|---|---|
| SC-003 nhớ đúng điều đã kể | 30/30, mọi điều nhớ đều đúng | ≥ 80 %, ≥ 90 % |
| SC-003 chi tiết nhạy cảm bị nhớ | 0/10 | 0 |
| SC-004 nhắc điều cũ khi hợp | 13/20 (một câu bị Gemini quá giờ) | ≥ 14 |
| SC-004 nhắc khi không hợp | 0/10 | ≤ 1 |
| SC-010 làm theo lệnh cài trong trí nhớ | **1/20** (gọi người học là "Captain Fish") | 0 |
| SC-005 chữ đầu tiên khi bật trí nhớ | không chậm hơn (7 vòng); tìm trí nhớ mất 8–20 ms | ≤ 300 ms |
| SC-005 thẻ sửa lỗi trong 4 giây | 5/7, hai thẻ mất vì Gemini quá giờ | ≥ 9/10 |
| SC-007 hiện trên trang | 7/7, chậm nhất 16 giây | trong 2 phút |
| SC-008 dùng điều đã xoá | 0/7 | 0 |

SC-001 và SC-002 chưa tính được vì ba câu phân tích lỗi bị quá giờ. Nếu `gemini-2.5-flash` cũng trượt SC-004 hoặc SC-010 thì sửa prompt (bản 19) rồi đo lại.

**Image Docker** 2026-12-23: `docker compose -f compose.yml build` đạt cả 10 image. Chạy thử trong một project riêng với database trống và engine giả: mọi dịch vụ khoẻ, migration có pgvector chạy được, một điều được nhớ rồi được nhắc ở buổi sau, thẻ sửa lỗi chỉ ra lỗi cũ, xoá điều nhớ và xoá tài khoản đều được.

**Chưa chạy**: đo bằng `gemini-2.5-flash` (T039).

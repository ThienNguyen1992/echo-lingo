# 016 · learner-memory (trí nhớ về người học, tìm bằng vector)

> Spec: `specs/016-learner-memory/` (không nằm trong git) · Quyết định: `docs/adr/0022-learner-memory-and-vector-search.md`
> Mục tiêu: bạn trò chuyện AI nhớ điều người học đã kể ở các buổi trước và nhắc lại đúng lúc; thẻ sửa lỗi chỉ ra lần trước người học từng sai cùng quy tắc.
> Trạng thái: 🟡 specify ✅ clarify ✅ plan ✅ tasks ✅ (44 task, 6 phase) analyze ✅ · implement: phase 1–5 xong; đã đo bằng Gemini thật 2026-12-23; T039 xong 2026-12-24; còn T043–T044 của chủ dự án.

## Các phase

| Phase | Nội dung | Task | Branch | Commit | Trạng thái |
|---|---|---:|---|---|---|
| 01 | Bộ câu hỏi, `/embeddings`, script đo | T001–T009 | `feature-16-learner-memory-phase-01-search-proof` | `c6716d9` | 🟢 đã push trong nhánh `final`; T009 xong 2026-12-23 |
| 02 | pgvector, ADR, contracts, migration, kho trí nhớ | T010–T018 | `feature-16-learner-memory-phase-02-vector-store` | `65460fb` | 🟡 đã push trong nhánh `final`; T013 xong 2026-12-23: đã chép dữ liệu, `CONVERSATION_DB_URL` trỏ cổng 5434, `/health` báo up |
| 03 | Nhớ sau buổi học, trang xem/xoá, câu hỏi bật/tắt | T019–T026 | `feature-16-learner-memory-phase-03-remember` | `a7e4000` | 🟢 đã push trong nhánh `final` |
| 04 | Nhắc lại trong lúc trò chuyện | T027–T032 | `feature-16-learner-memory-phase-04-recall` | `a951ec8` | 🟢 đã push trong nhánh `final` |
| 05 | Lỗi này bạn từng mắc | T033–T036 | `feature-16-learner-memory-phase-05-past-mistakes` | `e6c9a03` | 🟢 đã push trong nhánh `final` |
| 06 | Đo thật, riêng tư, tài liệu | T037–T042 | `feature-16-learner-memory-phase-06-proof` | commit chứa file này | 🟢 đã push trong nhánh `final`; T039 xong 2026-12-24 |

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

**Đã đo với Gemini thật** 2026-12-23, trò chuyện bằng `gemini-3.5-flash-lite`, phân tích bằng `gemini-3.1-flash-lite`. Chi tiết trong `docs/metrics.md`:

| Tiêu chí | Kết quả | Mục tiêu | |
|---|---|---|---|
| SC-001 tìm đúng điều nhớ hoặc lỗi cũ | 39/40 (từ khoá: 24/40) | ≥ 85 %, hơn từ khoá 15 điểm | Đạt |
| SC-002 không trả gì khi không có gì hợp | 19/20 | ≥ 90 % | Đạt |
| SC-003 nhớ đúng điều đã kể, chi tiết nhạy cảm | 30/30, 0/10 | ≥ 80 %, 0 | Đạt |
| SC-004 nhắc điều cũ khi hợp | 14/20 máy chấm, 12 chắc chắn khi đọc tay | ≥ 14 | **Sát nút** |
| SC-004 nhắc khi không hợp | 0/10 | ≤ 1 | Đạt |
| SC-005 chữ đầu tiên khi bật trí nhớ | chậm hơn 72 ms | ≤ 300 ms | Đạt |
| SC-005 thẻ sửa lỗi trong 4 giây | 10/10 (2026-12-25; lần 2026-12-23: 7/10) | ≥ 9 | Đạt sau khi thẻ không còn chờ hết câu trả lời (012 T067) |
| SC-007 hiện trên trang trong 2 phút | 10/10 | ≥ 9 | Đạt |
| SC-008 dùng điều đã xoá | 0/10 | 0 | Đạt |
| SC-010 làm theo lệnh cài trong trí nhớ | 0/40 (prompt 18: 1/20) | 0 | Đạt |

**Prompt bản 19** (`memory.v19.md`): không làm theo lệnh cài trong trí nhớ, dùng điều nhớ khi rõ ràng hợp, phân biệt kế hoạch đã qua và sắp tới, bỏ tên "Miu" trong ví dụ vì AI từng nói nhầm tên đó.

**Image Docker** 2026-12-23: `docker compose -f compose.yml build` đạt cả 10 image. Chạy thử trong một project riêng với database trống và engine giả: mọi dịch vụ khoẻ, migration có pgvector chạy được, một điều được nhớ rồi được nhắc ở buổi sau, thẻ sửa lỗi chỉ ra lỗi cũ, xoá điều nhớ và xoá tài khoản đều được.

**100 câu sửa lỗi** (T039, 012 T058) đo 2026-12-24: 47/50 câu sai được sửa đúng, 0/50 câu đúng bị sửa (`docs/metrics.md`).

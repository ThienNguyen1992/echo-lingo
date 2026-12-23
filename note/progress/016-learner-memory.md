# 016 · learner-memory (trí nhớ về người học, tìm bằng vector)

> Spec: `specs/016-learner-memory/` (không nằm trong git) · Quyết định: `docs/adr/0022-learner-memory-and-vector-search.md`
> Mục tiêu: bạn trò chuyện AI nhớ điều người học đã kể ở các buổi trước và nhắc lại đúng lúc; thẻ sửa lỗi chỉ ra lần trước người học từng sai cùng quy tắc.
> Trạng thái: 🟡 specify ✅ clarify ✅ plan ✅ tasks ✅ (44 task, 6 phase) analyze ✅ · implement: phase 1 còn T009, phase 2 còn T013.

## Các phase

| Phase | Nội dung | Task | Branch | Commit | Trạng thái |
|---|---|---:|---|---|---|
| 01 | Bộ câu hỏi, `/embeddings`, script đo | T001–T009 | `feature-16-learner-memory-phase-01-search-proof` | `c6716d9` | 🟡 đã commit, chưa push; T009 chờ đo bằng `gemini-2.5-flash` |
| 02 | pgvector, ADR, contracts, migration, kho trí nhớ | T010–T018 | `feature-16-learner-memory-phase-02-vector-store` | commit chứa file này | 🟡 đã commit, chưa push; T013: đã chép và đối chiếu dữ liệu 2026-12-23, chờ chủ dự án sửa `CONVERSATION_DB_URL` |
| 03 | Nhớ sau buổi học, trang xem/xoá, câu hỏi bật/tắt | xem `tasks.md` | — | — | ⬜ |
| 04 | Nhắc lại trong lúc trò chuyện | xem `tasks.md` | — | — | ⬜ |
| 05 | Lỗi này bạn từng mắc | xem `tasks.md` | — | — | ⬜ |
| 06 | Đo thật, riêng tư, tài liệu | xem `tasks.md` | — | — | ⬜ |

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

**Chưa chạy**: cả stack bằng `docker compose` với image mới (CI job `docker` sẽ chạy khi push).

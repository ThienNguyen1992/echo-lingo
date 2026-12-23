# ADR-0022: Trí nhớ về người học — pgvector trong `conversation_db`, vector làm tại speech-svc, Gemini quyết định

- **Status:** Accepted
- **Date:** 2026-12-23
- **Related:** Feature 016 (`016-learner-memory`), FR-005, FR-008, FR-010, FR-016, FR-017, FR-019, FR-027, SC-001, SC-002, T010–T018, ADR-0001

## Context (Bối cảnh)

Bạn trò chuyện AI cần nhớ điều người học đã kể ở các buổi trước và nhắc lại đúng lúc, và thẻ sửa lỗi cần chỉ ra lần trước người học từng sai cùng một quy tắc. Người học hiếm khi dùng lại đúng từ cũ, nên phải tìm theo **nghĩa**. Mỗi người có tối đa 100 điều nhớ, tìm và nhắc trong lúc trò chuyện chỉ được thêm tối đa `0.3 s`, lời người học không được gửi thêm cho dịch vụ ngoài nào, và mọi dữ liệu phải mất cùng tài khoản.

## Decision (Quyết định)

1. **Vector database là pgvector 1.0.0 trong `conversation_db`** (cột `memories.embedding vector(384)`). Tìm, lọc theo chủ sở hữu, thay thế và xoá đều là một câu SQL trong một transaction; xoá tài khoản (015) hoạt động nhờ cascade.
2. **Tìm chính xác, không dùng chỉ mục HNSW/IVFFlat.** Mỗi lần chỉ so với tối đa 100 dòng của một người. Chỉ mục gần đúng kết hợp bộ lọc chủ sở hữu có thể bỏ sót kết quả.
3. **Vector do speech-svc tạo** qua đường nội bộ `POST /embeddings`, model `paraphrase-multilingual-MiniLM-L12-v2` (ONNX, 384 chiều, 127.6 MB, chạy CPU). Gateway không mở đường này. Không tải được model thì chỉ `/embeddings` trả 503, nghe và nói vẫn chạy.
4. **Không dùng ngưỡng giống nhau.** Vector chỉ đưa ra 3 điều gần nhất; Gemini quyết định có điều nào hợp để nhắc hay không, trong chính lượt gọi đã có, không tốn thêm lượt.
5. **Lỗi sai cũ không dùng vector.** Lượt phân tích lỗi đặt tên quy tắc bị sai và chọn lại từ danh sách quy tắc người học từng sai; tìm lần trước là so sánh bằng trong SQL.
6. **PostgreSQL của Docker là `postgres:16-alpine` có biên dịch thêm pgvector** (`infra/docker/postgres.Dockerfile`). Khi phát triển, `npm run infra:up` mở nó ở cổng `5434` cho `conversation_db`, còn `user_db` ở lại PostgreSQL trên máy.

## Measurements (Số đo, 2026-12-23, laptop, bộ câu hỏi chốt trước khi chạy)

| Cách tìm | Trí nhớ: đúng trong 3 kết quả đầu | Lỗi cũ: tìm đúng | Không trả gì khi không có gì hợp |
| --- | --- | --- | --- |
| Từ khoá (BM25) | 60 % | 90 % | không làm được |
| Vector, không ngưỡng | **100 %** | 97 % | không làm được |
| Vector, có ngưỡng tốt nhất | 90 % | 33 % | 50 % (trí nhớ), 60 % (lỗi) |
| **Gemini quyết định (đã chọn)** | **100 %** (vector tìm) | 80 % | 100 % (trí nhớ), 80 % (lỗi) |

Hàng cuối đo bằng hai model của app: `gemini-3.5-flash-lite` trò chuyện, `gemini-3.1-flash-lite` phân tích lỗi. Tính gộp, SC-001 đạt 90 %, SC-002 đạt 90 %, đều vừa đủ. Số đo sau khi làm xong, trên câu hỏi mới, nằm trong [docs/metrics.md](../metrics.md) (Feature 016). Một vector mất `6 ms` (trung vị), chậm nhất `14 ms` khi máy đang tạo giọng nói; RAM của speech-svc tăng khoảng 510 MB.

## Alternatives considered (Phương án khác)

| Phương án | Chi phí | Độ trễ | Riêng tư | Vì sao chọn hoặc loại |
| --- | --- | --- | --- | --- |
| **pgvector trong `conversation_db`** | 0 đồng, một image tự build | một câu SQL trong mạng nội bộ | dữ liệu ở lại một chỗ | **Chọn** |
| Qdrant hoặc Chroma riêng | thêm một container và RAM | thêm một lần gọi mạng | nơi thứ hai phải xoá khi xoá tài khoản | Loại: không có transaction chung, quá lớn cho 100 dòng mỗi người |
| So mảng số trong Node | 0 đồng | nạp mọi dòng ở mỗi câu nói | như pgvector | Loại: phải kéo toàn bộ vector về cho mỗi câu |
| API embedding của Gemini | dùng chung hạn mức miễn phí mỗi ngày | thêm một lần gọi ra Internet | lời người học ra ngoài thêm một lần | Loại vì hạn mức và FR-027 |
| Model E5 hoặc Granite lớn hơn | tải và RAM nhiều hơn | chưa đo | tại chỗ | Chưa cần: tìm kiếm đã đạt, phần khó là biết khi nào không có gì hợp |
| Image `pgvector/pgvector` có sẵn | 0 đồng | như nhau | như nhau | Loại: là Debian, đổi libc dưới volume cũ làm thay đổi thứ tự sắp xếp chữ |

## Consequences (Hệ quả)

- Chỉ superuser tạo được extension. Volume mới có sẵn nhờ `infra/postgres/init.sql`. Volume cũ cần chạy một lần:
  `docker compose exec postgres psql -U postgres -d conversation_db -c "CREATE EXTENSION IF NOT EXISTS vector"`.
- Migration `0014_learner_memory` không chạy được trên PostgreSQL không có pgvector, nên máy phát triển phải chuyển `CONVERSATION_DB_URL` sang cổng 5434 trước khi nâng cấp.
- Lỗi đã lưu trước tính năng này không có tên quy tắc nên không được so khớp.
- Đổi model vector về sau cần xoá trắng cột và tạo lại toàn bộ; vector của engine giả không dùng lẫn với engine thật.

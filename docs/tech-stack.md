# EchoLingo dùng công nghệ gì

EchoLingo là web luyện nói tiếng Anh với AI cho người Việt. Hệ thống gồm 1 web Next.js, 4 service NestJS và 2 service Python, chạy theo kiến trúc microservices.

Số liệu đo ngày 23/12/2026 tại commit `5f3fa6c`. Phần trăm được làm tròn.

## Tóm tắt

- **Web:** Next.js 16, React 19, Tailwind CSS 4.
- **API:** chủ yếu là NestJS 11. Phần giọng nói dùng Python FastAPI.
- **Database:** PostgreSQL 16 qua **Prisma 7**, không phải TypeORM.
- **Đăng nhập:** JWT ký EdDSA, refresh token trong cookie, và Google.
- **AI hội thoại:** Google Gemini (`gemini-3.5-flash-lite` để trò chuyện, `gemini-3.1-flash-lite` để phân tích), cần API key.
- **AI giọng nói:** ba model chạy ngay trên máy chủ của mình, không cần key.

## Tỉ lệ code

Tính trên 46.169 dòng code chính, không kể test, dòng trống và file sinh tự động.

| Phần | Công nghệ | Tỉ lệ |
| --- | --- | ---: |
| Backend chính (4 service và thư viện chung) | NestJS, TypeScript | 49% |
| Giao diện web | Next.js, React, TypeScript | 40% |
| Giọng nói và chấm phát âm | Python, FastAPI | 7% |
| Kiểu dữ liệu dùng chung giữa web và các service | Zod | 4% |

Code test có thêm khoảng 53.600 dòng, nhiều hơn code chính.

## Tỉ lệ API

Có 59 endpoint nội bộ. Trình duyệt chỉ gọi qua `api-gateway`.

| Service | Công nghệ | Endpoint | Tỉ lệ | Việc |
| --- | --- | ---: | ---: | --- |
| `conversation-svc` | NestJS, Prisma, PostgreSQL | 28 | 47% | Hội thoại, chủ đề, sửa lỗi, báo cáo, điểm yếu |
| `user-svc` | NestJS, Prisma, PostgreSQL | 16 | 27% | Tài khoản, đăng nhập, tiến độ, ôn từ |
| `media-svc` | NestJS, Redis | 6 | 10% | Tìm video và ảnh |
| `pronunciation-svc` | FastAPI, PyTorch | 6 | 8% | Chấm phát âm |
| `speech-svc` | FastAPI | 3 | 5% | Nghe (STT) và đọc (TTS) |
| `api-gateway` | NestJS, Redis | 1 | 2% | Chuyển tiếp request, kiểm tra JWT, giới hạn tần suất |

Khoảng 75% endpoint thuộc hai service dùng NestJS, Prisma và PostgreSQL. Cuộc trò chuyện trực tiếp đi qua Socket.IO, không nằm trong bảng này.

## Từng chức năng dùng gì

Tỉ lệ là phần code riêng của chức năng đó trên tổng 46.169 dòng. Các dòng này nằm trong bảng "Tỉ lệ code" ở trên, không phải phần cộng thêm.

| Chức năng | Công nghệ | Tỉ lệ |
| --- | --- | ---: |
| Giọng nói và phát âm | faster-whisper, Kokoro, OpenPronounce | 5% |
| Gọi AI, prompt, công cụ cho AI | Gemini SDK `@google/genai` | 5% |
| Tìm video và ảnh | YouTube Data API, Unsplash, Pexels, Redis | 5% |
| Đăng nhập (backend) | JWT (`jose`), Argon2, Google OIDC | 3% |
| Nhân vật biết nhép miệng | SVG, Three.js, VRM | 3% |
| Trò chuyện thời gian thực (gateway) | Socket.IO, SSE | 2% |
| Ôn từ ngắt quãng | FSRS (`ts-fsrs`) | 1% |

Phần gọi thẳng Gemini chỉ khoảng 340 dòng trong 2 file. Đổi sang model khác thì chủ yếu viết lại 2 file này.

## Công nghệ đặc biệt

Đây là những phần khác với một web CRUD thông thường.

### 1. Gemini làm nhiều việc, không chỉ chat

| Việc | Cách dùng |
| --- | --- |
| Nói chuyện với người học | Trả lời từng phần (streaming), chữ hiện ra ngay |
| Tìm lỗi trong câu, tạo chủ đề, viết báo cáo | Bắt trả về JSON đúng khuôn, rồi kiểm tra lại bằng Zod |
| Gợi ý video, cho xem ảnh | Function calling: AI chọn công cụ, server quyết định có chạy hay không |
| Nói chuyện về bức ảnh | Gửi ảnh kèm câu hỏi |

Có thể thay Gemini bằng Ollama (model chạy tại máy) hoặc một AI giả dùng cho test, chỉ bằng cách đổi `LLM_PROVIDER`.

Khi dùng Gemini, đặt thêm `LLM_FALLBACK_MODEL` (tên một model Ollama đã tải) thì lúc Gemini hết lượt miễn phí hoặc bị lỗi,
Ollama trả lời thay ngay trong lượt đó. Câu bị Gemini từ chối vì an toàn thì không chuyển sang Ollama.

### 2. Ba model giọng nói tự chạy

| Model | Việc |
| --- | --- |
| faster-whisper (`base.en`, thêm `small`) | Đổi giọng nói thành chữ. `small` nghe lại khi người học nói tiếng Việt |
| Kokoro-82M | Đọc câu trả lời, 4 giọng Mỹ và Anh |
| OpenPronounce (PyTorch) | Chấm phát âm đến từng âm |
| GECToR 2024 (RoBERTa large, PyTorch) | Ý kiến thứ hai khi model trên máy sửa ngữ pháp |

Cả ba chạy bằng CPU. Âm thanh không gửi ra dịch vụ ngoài. OpenPronounce nặng khoảng 2,4 GB và dùng giấy phép **AGPL-3.0**, nên cần xem lại giấy phép nếu muốn đóng mã nguồn.

### 3. Trò chuyện thời gian thực

Trình duyệt nối với gateway bằng Socket.IO. Gateway nhận câu trả lời từ `conversation-svc` qua SSE và chuyển tiếp ngay. Người học có thể ngắt lời, khi đó việc sinh chữ dừng theo.

### 4. Các service nói chuyện qua sự kiện

RabbitMQ chuyển 6 loại sự kiện, ví dụ `session.ended` để làm báo cáo và `user.deleted` để xoá dữ liệu ở mọi nơi. Sự kiện quan trọng được lưu vào database cùng lúc với thay đổi rồi mới gửi (**Transactional Outbox**), nên không mất khi RabbitMQ hỏng.

### 5. Chịu lỗi khi dịch vụ ngoài hỏng

Các lời gọi tới AI, giọng nói, video và ảnh có giới hạn thời gian và **circuit breaker** (`opossum`): lỗi liên tục thì tạm ngừng gọi. Tìm ảnh dùng Unsplash trước, hỏng thì chuyển sang Pexels.

### 6. Thuật toán ôn tập FSRS

FSRS tính ngày nên ôn lại từng từ theo mức độ nhớ của người học. Thư viện là `ts-fsrs`.

### 7. Nhân vật 2D và 3D

Nhân vật 2D vẽ bằng SVG, miệng cử động theo âm lượng giọng đọc. Bản 3D dùng Three.js và định dạng VRM. Code 3D đã xong nhưng repo chưa có file nhân vật `partner.vrm`, nên hiện chạy bản 2D.

### 8. Tạo chủ đề từ tài liệu

Hệ thống đọc file PDF (`pdfjs-dist`), DOCX (`mammoth`) hoặc TXT rồi nhờ Gemini soạn chủ đề. File chỉ nằm trong bộ nhớ, không lưu lại.

## Lưu dữ liệu ở đâu

| Nơi lưu | Dữ liệu |
| --- | --- |
| PostgreSQL 16 | 2 database riêng: `user_db` và `conversation_db`. Không service nào đọc database của service khác |
| Redis 7 | Kết quả tìm video và ảnh, bộ đếm giới hạn tần suất, danh sách tài khoản vừa xoá |
| RabbitMQ 4 | Sự kiện đang chờ xử lý |
| MinIO (tương thích S3) | File ghi âm khi người học đồng ý, tự xoá sau 30 ngày |

## Bảo mật

- **Access token:** JWT ký EdDSA, sống 15 phút. Chỉ `user-svc` giữ khoá ký, gateway chỉ kiểm tra.
- **Refresh token:** sống 7 ngày, nằm trong cookie `httpOnly`.
- **Mật khẩu:** băm bằng Argon2id.
- **Đăng nhập Google:** OpenID Connect với PKCE.
- **Cổng vào:** gateway có Helmet, CORS và giới hạn tần suất bằng Redis. Dữ liệu đầu vào được kiểm tra bằng Zod hoặc Pydantic.

## Khoá và tài khoản bên ngoài

| Dịch vụ | Dùng cho | Đã thử với dịch vụ thật |
| --- | --- | --- |
| Google Gemini | Mọi phần AI ngôn ngữ | Đã thử, còn vài phép đo |
| YouTube Data API | Tìm video | Chưa |
| Unsplash, Pexels | Tìm ảnh | Chưa |
| Google OAuth | Đăng nhập Google | Chưa |

Các phần chưa thử đã qua test bằng bản giả lập.

## Công cụ phát triển

| Việc | Công cụ |
| --- | --- |
| Đóng gói và chạy | Docker Compose |
| CI | GitHub Actions, 5 job |
| Test | Jest, Vitest, Pytest, Playwright |
| Kiểm tra code | ESLint, Prettier, Ruff, Secretlint, Commitlint |
| Log | Pino và structlog, dạng JSON, có mã request xuyên suốt các service |
| Quản lý repo | npm workspaces (Node 24) và uv (Python 3.12) |

## Những thứ không dùng

TypeORM, GraphQL, Kubernetes, LangChain và cơ sở dữ liệu vector riêng. Dự án vẫn có RAG cho trí nhớ người học: vector được tạo ở `speech-svc` và lưu bằng `pgvector` ngay trong PostgreSQL.

## Đọc thêm

- [architecture.md](architecture.md): sơ đồ hệ thống và cổng mạng.
- [patterns.md](patterns.md): các design pattern và chỗ áp dụng.
- [adr/](adr/): lý do chọn từng công nghệ.

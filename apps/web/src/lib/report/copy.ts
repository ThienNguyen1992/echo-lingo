/**
 * Vietnamese UI copy for the post-session report (FB-17, FB-18, FB-19, FB-20, FB-21, FB-22).
 * Must stay free of external imports so `node --test` can import it directly.
 */
export const REPORT_COPY = {
  pageTitle: 'Báo cáo buổi luyện tập',
  pendingTitle: 'Đang tạo báo cáo…',
  pendingHint: 'Hệ thống đang tổng hợp nhận xét, từ vựng và các chỉ số cho bạn.',
  readyToast: 'Báo cáo đã sẵn sàng',
  viewReport: 'Xem báo cáo',
  dismissToast: 'Đóng',
  shortNotice: 'Buổi trò chuyện khá ngắn nên báo cáo chỉ tóm tắt các chỉ số cơ bản.',
  loadError: 'Chưa tải được báo cáo lúc này. Bạn thử lại sau nhé.',

  overviewHeading: 'Tổng quan',
  durationLabel: 'Thời lượng',
  turnsLabel: 'Số lượt',
  wpmLabel: 'Tốc độ nói',
  fillerLabel: 'Từ đệm',
  pronunciationLabel: 'Điểm phát âm',
  missingMetric: 'Chưa có',
  turnsUnit: 'lượt',
  wpmUnit: 'từ/phút',

  correctionsHeading: 'Lỗi cần lưu ý',
  correctionsEmpty: 'Không phát hiện lỗi nổi bật trong buổi này.',
  correctionsFilterLabel: 'Lọc theo loại lỗi',
  filterAll: 'Tất cả',
  originalLabel: 'Bạn nói',
  correctedLabel: 'Câu sửa',
  explanationLabel: 'Giải thích',
  filteredEmpty: 'Không có lỗi nào thuộc nhóm này.',
  practicePronunciation: 'Luyện phát âm câu này',

  vocabularyHeading: 'Từ vựng mới',
  vocabularyEmpty: 'Chưa có từ vựng mới được rút ra từ buổi này.',
  meaningLabel: 'Nghĩa',
  exampleLabel: 'Ví dụ',

  transcriptHeading: 'Nội dung cuộc trò chuyện',
  transcriptEmpty: 'Không có tin nhắn nào trong buổi này.',
  transcriptListLabel: 'Nội dung cuộc trò chuyện',
} as const;

export const CORRECTION_KIND_LABELS = {
  grammar: 'Ngữ pháp',
  wording: 'Cách dùng từ',
  pronunciation: 'Phát âm',
} as const;

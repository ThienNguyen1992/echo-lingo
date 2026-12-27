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
  recentOnlyNotice: 'Buổi này khá dài nên báo cáo chỉ phân tích 60 lượt gần nhất.',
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
  wordLabel: 'Từ cần luyện',
  correctedLabel: 'Câu sửa',
  explanationLabel: 'Giải thích',
  filteredEmpty: 'Không có lỗi nào thuộc nhóm này.',
  practicePronunciation: 'Luyện phát âm câu này',
  practiceWord: 'Luyện phát âm từ này',

  vocabularyHeading: 'Từ vựng mới',
  vocabularyEmpty: 'Chưa có từ vựng mới được rút ra từ buổi này.',
  meaningLabel: 'Nghĩa',
  exampleLabel: 'Ví dụ',

  unavailableTitle: 'Chưa tạo được báo cáo',
  unavailableHint: 'Hệ thống chưa tổng hợp được báo cáo cho buổi này. Bạn có thể thử tạo lại.',
  retryButton: 'Thử lại',
  retrying: 'Đang gửi yêu cầu…',
  retryNoneLeft: 'Đã hết lượt thử lại cho báo cáo này.',
  retryFailed: 'Chưa gửi được yêu cầu thử lại. Bạn thử lại sau nhé.',
  noReport: 'Cuộc trò chuyện này không có báo cáo.',

  summaryHeading: 'Nhận xét chung',
  reviewHeading: 'Cần ôn lại',
  practiceMinutesLabel: 'Thời gian luyện',
  newWordsLabel: 'Từ mới',
  pointsLabel: 'Điểm cần luyện',
  minutesUnit: 'phút',
  tableGroupHeader: 'Nhóm',
  tableCountHeader: 'Số điểm',
  tableItemsHeader: 'Cần ôn',
  tableEmpty: 'Không có điểm nào cần ôn lại. Làm tốt lắm!',
  tableNoItems: 'Không có',

  goodPhrasesHeading: 'Cụm từ hay đã nghe',
  goodPhrasesEmpty: 'Chưa có cụm từ nổi bật từ đối tác trong buổi này.',
  listenPhrase: 'Nghe cụm',

  exercisesHeading: 'Luyện thêm',
  listeningHeading: 'Bài nghe',
  listeningHint: 'Nghe câu đối tác đã nói trong buổi này, rồi chọn đáp án đúng.',
  listenSentence: 'Nghe câu',
  listeningCorrect: 'Chính xác!',
  listeningWrong: 'Chưa đúng. Đáp án đúng:',
  listeningSentenceLabel: 'Câu đối tác đã nói',
  listeningRedo: 'Làm lại bài nghe',
  listeningScore: 'Kết quả',
  speakAgainHeading: 'Nói lại trong tình huống mới',
  speakAgainTargets: 'Hãy dùng các cụm này',
  speakAgainVoice: 'Nói thử từng cụm',
  speakAgainType: 'Hoặc gõ câu trả lời của bạn',
  speakAgainCheck: 'Kiểm tra',
  speakAgainUsed: 'Đã dùng',
  speakAgainMissing: 'Chưa dùng',
  speakAgainNotStored: 'Câu trả lời của bạn không được lưu.',

  goalsHeading: 'Mục tiêu của chủ đề',
  goalReached: 'Đã đạt',
  goalNotReached: 'Chưa đạt',
  goalEvidence: 'Câu của bạn',

  transcriptHeading: 'Nội dung cuộc trò chuyện',
  transcriptEmpty: 'Không có tin nhắn nào trong buổi này.',
  transcriptListLabel: 'Nội dung cuộc trò chuyện',
} as const;

export const CORRECTION_KIND_LABELS = {
  grammar: 'Ngữ pháp',
  wording: 'Cách dùng từ',
  pronunciation: 'Phát âm',
} as const;

/** The four groups of the "to review" table, in the teacher's order. */
export const REVIEW_GROUP_LABELS = {
  pronunciation: 'Phát âm',
  grammar: 'Ngữ pháp',
  vocabulary: 'Từ vựng',
  expression: 'Cách diễn đạt',
} as const;

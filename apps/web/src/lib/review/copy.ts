/**
 * Vietnamese UI strings for spaced review (feature 011, FR-020).
 * No imports so `node --test` loads it cleanly without a bundler.
 */

export const REVIEW_CARD_GROUP_LABELS = {
  pronunciation: 'Phát âm',
  grammar: 'Ngữ pháp',
  vocabulary: 'Từ vựng',
  expression: 'Cách diễn đạt',
} as const;

export const REVIEW_CARD_KIND_LABELS = {
  mistake: 'Lỗi cần sửa',
  word: 'Từ mới',
  phrase: 'Cụm từ',
} as const;

export const REVIEW_RATING_OPTIONS = [
  { rating: 1, keyHint: '1', label: 'Lại', hint: 'Chưa nhớ' },
  { rating: 2, keyHint: '2', label: 'Khó', hint: 'Nhớ chậm' },
  { rating: 3, keyHint: '3', label: 'Tốt', hint: 'Nhớ đúng' },
  { rating: 4, keyHint: '4', label: 'Dễ', hint: 'Quá quen' },
] as const;

export const REVIEW_STATE_LABELS = {
  0: 'Mới',
  1: 'Đang học',
  2: 'Đã thuộc',
  3: 'Học lại',
} as const;

export const REVIEW_COPY = {
  navLabel: 'Ôn tập',
  pageTitle: 'Ôn tập theo lịch FSRS',
  pageSubtitle: 'Nhớ lại từ vựng, cụm từ và lỗi từ các cuộc trò chuyện trước.',
  startButton: 'Bắt đầu ôn',
  reviewMoreButton: 'Ôn tiếp',
  backToHomeButton: 'Quay lại ôn tập',
  retryLoadButton: 'Thử lại',
  summaryDueLabel: 'Cần ôn ngay',
  summaryNewLabel: 'Thẻ mới hôm nay',
  summaryTotalLabel: 'Tổng số thẻ',
  summaryReviewedLabel: 'Đã ôn hôm nay',
  summaryRetentionLabel: 'Tỉ lệ nhớ 30 ngày',
  summaryNextDueLabel: 'Thẻ tiếp theo',
  summaryNoRetention: 'Chưa có',
  nothingDueTitle: 'Hôm nay không còn thẻ đến hạn.',
  nothingDueHint: 'Bạn có thể quay lại sau hoặc trò chuyện thêm để có thẻ mới.',
  noCardsTitle: 'Chưa có thẻ nào để ôn.',
  noCardsHint: 'Thẻ sẽ tự được tạo từ mục "Cần ôn" sau khi báo cáo của cuộc trò chuyện sẵn sàng.',
  talkAction: 'Bắt đầu luyện nói',
  summaryLoadError: 'Không tải được số liệu ôn tập lúc này.',
  roundProgress: 'Thẻ trong vòng này',
  mistakePrompt: 'Hãy gõ lại câu đã sửa cho đúng:',
  wordPrompt: 'Hãy gõ từ hoặc cụm từ tiếng Anh tương ứng:',
  pronunciationPrompt: 'Hãy nghe, luyện phát âm câu này rồi tự đánh giá:',
  inputPlaceholder: 'Gõ câu trả lời tiếng Anh…',
  checkButton: 'Kiểm tra (Enter)',
  answerLabel: 'Đáp án đúng:',
  exampleLabel: 'Ví dụ:',
  matchFeedback: 'Chính xác!',
  mismatchFeedback: 'Chưa khớp — đối chiếu với đáp án đúng rồi tự chọn mức đánh giá.',
  suggestedBadge: 'Gợi ý',
  ratingPrompt: 'Bạn nhớ thẻ này ở mức nào? (phím 1–4)',
  listenLabel: 'Nghe phát âm tiếng Anh',
  practisePronunciation: 'Luyện phát âm câu này',
  removeButton: 'Bỏ thẻ này',
  removeConfirmTitle: 'Bỏ thẻ này khỏi danh sách ôn?',
  removeConfirmHint: 'Thẻ sẽ không hiện lại kể cả ở các buổi trò chuyện sau.',
  removeConfirmButton: 'Xác nhận bỏ',
  removeCancelButton: 'Giữ lại',
  rateError: 'Chưa lưu được đánh giá lúc này. Thẻ vẫn được giữ trên màn hình để bạn thử lại.',
  conflictTitle: 'Thẻ này vừa được cập nhật ở tab hoặc thiết bị khác.',
  conflictAction: 'Bỏ qua thẻ cũ trong vòng này',
  roundDoneTitle: 'Hoàn thành vòng ôn!',
  roundDoneSubtitle: 'Tiến độ các thẻ bạn vừa chấm đã được lưu theo lịch FSRS.',
  homeCardTitle: 'Thẻ cần ôn hôm nay',
  homeCardStart: 'Bắt đầu ôn',
  homeCardEmpty: 'Chưa có thẻ nào. Hoàn thành một cuộc trò chuyện để tự tạo thẻ ôn tập.',
  homeCardWaiting: 'Hôm nay chưa có thẻ mới nào đến hạn.',
  reportLinkText: 'Đi ôn tập',
} as const;

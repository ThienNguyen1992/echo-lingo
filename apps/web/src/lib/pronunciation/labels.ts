/**
 * Vietnamese words and rules of the pronunciation page (feature 008, FR-004..FR-006, FR-020).
 * No imports, so `node --test` can load it. Colour is never the only signal: every rating also has
 * an icon and a text (`RATING_INFO`), and a word's `aria-label` names its rating and score.
 */

export type Rating = 'good' | 'understandable' | 'wrong' | 'missing';
export type ScoreTone = 'good' | 'fair' | 'low';
export type RatingIcon = 'check' | 'minus' | 'x' | 'ellipsis';

/** Good from 80, Fair from 60, otherwise needs work (decided here: presentation, research R5). */
export function scoreLabel(score: number): { label: string; tone: ScoreTone } {
  if (score >= 80) return { label: 'Tốt', tone: 'good' };
  if (score >= 60) return { label: 'Khá', tone: 'fair' };
  return { label: 'Cần cải thiện', tone: 'low' };
}

export interface RatingInfo {
  label: string;
  icon: RatingIcon;
  /** Tailwind classes of the word chip: colour plus a border pattern that shows without colour. */
  chip: string;
}

export const RATING_INFO: Record<Rating, RatingInfo> = {
  good: {
    label: 'Phát âm tốt',
    icon: 'check',
    chip: 'border-emerald-600 bg-emerald-50 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-100',
  },
  understandable: {
    label: 'Nghe được nhưng chưa chuẩn',
    icon: 'minus',
    chip: 'border-dashed border-amber-600 bg-amber-50 text-amber-900 dark:bg-amber-950 dark:text-amber-100',
  },
  wrong: {
    label: 'Cần sửa',
    icon: 'x',
    chip: 'border-2 border-red-600 bg-red-50 text-red-900 dark:bg-red-950 dark:text-red-100',
  },
  missing: {
    label: 'Chưa nghe thấy từ này',
    icon: 'ellipsis',
    chip: 'border-dotted border-slate-500 bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200',
  },
};

/** What a screen reader hears on a word button. */
export function wordAriaLabel(text: string, rating: Rating, score: number): string {
  return `${text}, ${RATING_INFO[rating].label}, ${score} điểm`;
}

export interface ScorePart {
  key: 'accuracy' | 'fluency' | 'prosody';
  label: string;
  hint: string;
}

export const SCORE_PARTS: readonly ScorePart[] = [
  { key: 'accuracy', label: 'Độ chính xác', hint: 'Các âm có đúng như bản mẫu không' },
  { key: 'fluency', label: 'Độ trôi chảy', hint: 'Đọc liền mạch, ít ngắt quãng' },
  { key: 'prosody', label: 'Ngữ điệu', hint: 'Lên xuống giọng và nhấn từ' },
];

const UNUSABLE_ADVICE: Record<string, string> = {
  silent: 'Không nghe thấy tiếng nói. Kiểm tra micro rồi ghi âm lại, đọc to và rõ hơn.',
  too_short: 'Bản ghi quá ngắn. Hãy đọc hết cả câu rồi mới dừng.',
  mismatch:
    'Có vẻ bạn đọc một câu khác với câu mẫu. Hãy đọc đúng câu đang hiển thị rồi ghi âm lại.',
};
const UNUSABLE_DEFAULT = 'Chưa chấm được bản ghi này. Hãy ghi âm lại ở nơi yên tĩnh hơn.';

/** Advice when no score can be given: the first reason we know how to explain. */
export function unusableAdvice(reasons: readonly string[]): string {
  for (const reason of reasons) {
    const text = UNUSABLE_ADVICE[reason];
    if (text) return text;
  }
  return UNUSABLE_DEFAULT;
}

export const WARNING_NOTE =
  'Bản ghi hơi ồn hoặc nhỏ nên điểm có thể chưa chính xác. Hãy thử lại ở nơi yên tĩnh hơn.';

export const FIRST_HINT = 'Nghe câu mẫu, bấm Ghi âm rồi đọc cả câu. Điểm hiện ra khi bạn dừng ghi.';
export const MODEL_UNAVAILABLE = 'Chưa nghe được giọng mẫu lúc này. Bạn vẫn có thể ghi âm.';
export const NOT_FOUND_CATEGORY = 'Không tìm thấy nhóm âm này. Hãy chọn lại từ danh sách.';
export const LOAD_FAILED = 'Chưa tải được bài luyện. Hãy thử tải lại trang.';
export const UNSUPPORTED_RECORDING =
  'Trình duyệt này chưa hỗ trợ ghi âm nên chưa luyện nói được. Hãy thử Chrome, Edge hoặc Safari mới.';
export const MAX_RECORD_SECONDS = 30;

export type MicProblemKey = 'denied' | 'no-device' | 'busy' | 'failed';

const MIC_PROBLEM: Record<MicProblemKey, string> = {
  denied:
    'Trình duyệt đang chặn micro. Bấm biểu tượng ổ khóa cạnh thanh địa chỉ, cho phép Micro rồi tải lại trang.',
  'no-device': 'Không tìm thấy micro. Hãy cắm micro hoặc tai nghe rồi thử lại.',
  busy: 'Micro đang được ứng dụng khác dùng. Đóng ứng dụng đó rồi thử lại.',
  failed: 'Không bật được micro. Hãy thử lại.',
};

export function micProblemMessage(problem: MicProblemKey): string {
  return MIC_PROBLEM[problem];
}

const ASSESS_BY_CODE: Record<string, string> = {
  ASSESS_BUSY: 'Hệ thống chấm đang bận. Bạn thử lại sau vài giây nhé.',
  TEXT_INVALID: 'Chỉ chấm được từ hoặc câu tiếng Anh. Hãy sửa lại chữ trong ô.',
};
const ASSESS_BY_STATUS: Record<number, string> = {
  0: 'Không kết nối được tới máy chủ. Kiểm tra mạng rồi chấm lại.',
  400: 'Không đọc được bản ghi. Hãy ghi âm lại.',
  413: 'Bản ghi quá lớn (tối đa 10 MB). Hãy ghi ngắn hơn.',
  429: 'Bạn thử hơi nhanh. Đợi một chút rồi chấm lại.',
  503: 'Bộ chấm phát âm chưa sẵn sàng. Hãy thử lại sau ít phút.',
  504: 'Chấm điểm mất quá lâu. Hãy thử lại sau một lát.',
};
const ASSESS_TOO_LONG = `Bản ghi quá dài (tối đa ${MAX_RECORD_SECONDS} giây). Hãy đọc từng câu một.`;
const ASSESS_DEFAULT = 'Chưa chấm được lúc này. Hãy thử lại.';

/** What to tell the learner when the scoring call failed. */
export function assessErrorMessage(status: number, code?: string, message?: string): string {
  if (status === 400 && /longer than/.test(message ?? '')) return ASSESS_TOO_LONG;
  return (code && ASSESS_BY_CODE[code]) || ASSESS_BY_STATUS[status] || ASSESS_DEFAULT;
}

export type PhoneStatus = 'ok' | 'wrong' | 'missing' | 'extra';

/** A mark and a word for each state of a sound, so the wrong ones show without colour (FR-020). */
export const PHONE_MARK: Record<PhoneStatus, { symbol: string; label: string }> = {
  ok: { symbol: '✓', label: 'đúng' },
  wrong: { symbol: '✗', label: 'sai' },
  missing: { symbol: '–', label: 'thiếu' },
  extra: { symbol: '+', label: 'thừa' },
};

/** `/θ/` or a dash when there is no sound on that side. */
export function soundText(sound: string | null | undefined): string {
  return sound ? `/${sound}/` : '—';
}

export function phoneAriaLabel(
  expected: string,
  heard: string | null,
  status: PhoneStatus,
): string {
  const mark = PHONE_MARK[status].label;
  return `Âm chuẩn ${soundText(expected)}, bạn đọc ${soundText(heard)}: ${mark}`;
}

export const NOTHING_TO_COMPARE =
  'Chưa nghe thấy từ này nên chưa so sánh được từng âm. Hãy đọc lại cả câu rõ hơn.';
export const ENCOURAGEMENT =
  'Tuyệt vời! Mọi từ đều rõ ràng, chưa có gợi ý nào cần sửa. Hãy thử câu khác hoặc đọc lại để giữ phong độ.';
export const GROUP_EMPTY = 'Nhóm âm này đang được soạn câu luyện. Bạn quay lại sau nhé.';

export const COMPARE_TITLE = 'So sánh với bản mẫu';
export const NO_MODEL_PITCH =
  'Chưa lấy được giọng mẫu lúc này nên chưa vẽ biểu đồ và chưa so sánh được. Điểm và gợi ý ở trên vẫn đúng.';
export const PITCH_AXIS_NOTE =
  'Mỗi đường được vẽ quanh độ cao trung bình của chính giọng đó, nên bạn so sánh được kiểu lên xuống giọng dù giọng cao hay thấp.';
export const COMPARE_BUTTON = 'So sánh: mẫu → bạn → mẫu';
export const COMPARE_STOP = 'Dừng';

export const ATTEMPTS_TITLE = 'Các lần luyện trong buổi này';
export const ATTEMPTS_NOTE = 'Danh sách chỉ giữ trong lúc bạn ở trang này.';
export const TRY_AGAIN = 'Thử lại';
export const PREVIOUS_SENTENCE = 'Câu trước';
export const NEXT_SENTENCE = 'Câu sau';
export const PICKER_LABEL = 'Chọn câu trong nhóm';
export const CATEGORIES_INTRO =
  'Chọn nhóm âm người Việt hay gặp khó, nghe câu mẫu, đọc lại và xem từ nào cần sửa.';
export interface Piece {
  text: string;
  /** True for a word the tip puts between asterisks, shown in italics (never with the marks). */
  em: boolean;
}

/** `Từ *think*: …` -> pieces, so the asterisks of a tip never reach the screen. */
export function splitEmphasis(message: string): Piece[] {
  return message
    .split(/\*([^*]+)\*/)
    .map((text, index) => ({ text, em: index % 2 === 1 }))
    .filter((piece) => piece.text !== '');
}

export const SOUNDS_TITLE = 'Bảng 45 âm';
export const SOUNDS_INTRO = 'Bấm một âm để xem cách đọc, lỗi người Việt hay mắc và nghe từ ví dụ.';
export const SOUND_KINDS = {
  consonant: 'Phụ âm',
  vowel: 'Nguyên âm',
  combined: 'Âm ghép với r, l',
} as const;
export const SOUND_HOW = 'Cách đọc';
export const SOUND_TRAP = 'Người Việt hay sai';
export const SOUND_EXAMPLES = 'Từ ví dụ';
export const soundTile = (symbol: string, example: string) => `Âm ${symbol}, ví dụ ${example}`;
export const soundGroupLink = (group: string) => `Luyện nhóm “${group}”`;
export const BACK_TO_PRONUNCIATION = 'Về trang Phát âm';

export const SOUND_LEVELS = {
  unknown: 'Chưa đủ dữ liệu',
  practise: 'Cần luyện',
  fair: 'Khá',
  good: 'Tốt',
} as const;
export const SOUND_LEGEND = 'Chú giải màu';
export const SOUND_MAP_NOTE =
  'Dựa trên 20 lần gần nhất của mỗi âm trong các câu luyện có sẵn, máy chấm có thể sai. Hệ thống chỉ lưu đúng hay sai và âm nghe được, không lưu giọng hay câu của bạn.';
export const soundRight = (correct: number, total: number) =>
  `Đúng ${correct}/${total} lần gần nhất`;
export function soundConfusion(heard: string, count: number): string {
  if (heard === '') return `Bạn hay bỏ mất âm này (${count} lần)`;
  if (heard === '?') return `Bạn hay đọc thành âm khác (${count} lần)`;
  return `Bạn hay đọc thành /${heard}/ (${count} lần)`;
}
export const PRACTISE_SOUND = 'Luyện âm này';
export const practiseWeakest = (count: number) =>
  count === 1 ? 'Luyện âm yếu nhất' : `Luyện ${count} âm yếu nhất`;
export const drillTitle = (sounds: string[]) =>
  `Luyện âm ${sounds.map((sound) => `/${sound}/`).join(', ')}`;
export const DRILL_EMPTY = 'Chưa có câu luyện cho âm này.';
export const BACK_TO_SOUNDS = 'Về bảng âm';

export const PAIRS_ENTRY = 'Nghe và chọn';
export const PAIRS_TITLE = 'Nghe và chọn';
export const PAIRS_INTRO =
  'Nghe câu "Say the word …", chọn xem từ cuối là từ nào trong hai từ. Mỗi lần có thể là một giọng khác. Kết quả chỉ để bạn tự luyện tai, không được lưu lại.';
export const PAIRS_PLAY = 'Nghe từ';
export const PAIRS_PLAY_FIRST = 'Bấm "Nghe từ" rồi chọn từ bạn vừa nghe.';
export const PAIRS_RIGHT = 'Đúng rồi!';
export const PAIRS_NEXT = 'Cặp tiếp theo';
export const PAIRS_PRACTISE = 'Luyện câu của nhóm này';
export const PAIRS_NONE =
  'Nhóm âm này chưa có bài nghe và chọn. Bạn có thể luyện đọc câu của nhóm.';
export const PAIRS_QUESTION = 'Bạn vừa nghe từ nào?';

/** "Chưa đúng, từ vừa phát là ship." */
export const pairsWrong = (played: string) => `Chưa đúng, từ vừa phát là "${played}".`;
/** "Đúng 3/5" for the visit. */
export const pairsScore = (right: number, answered: number) => `Đúng ${right}/${answered}`;

export const LATEST_SCORE = 'Lần gần nhất';
export const NOT_TRIED = 'Chưa luyện';

export const MISHEARD_TITLE = 'Người nghe có thể hiểu thành';
export const MISHEARD_SAID = 'Bạn muốn nói';
export const MISHEARD_SOUNDS = 'có thể nghe giống';
export const listenToWord = (word: string) => `Nghe “${word}”`;

export const CUSTOM_PRACTICE_TITLE = 'Luyện câu của bạn';
export const CUSTOM_PRACTICE_PLACEHOLDER = 'Gõ một từ hoặc câu tiếng Anh';
export const CUSTOM_PRACTICE_LABEL = 'Câu cần luyện phát âm';
export const CUSTOM_LISTEN_MODEL = 'Nghe mẫu';
export const CUSTOM_RECORD = 'Ghi âm';
export const CUSTOM_STOP_AND_SCORE = 'Dừng và chấm điểm';
export const CUSTOM_DIFFERENT_SENTENCE =
  'Có vẻ bạn đọc một câu khác với câu trong ô. Hãy đọc lại đúng từ hoặc câu đang hiển thị.';

export const customScoreLine = (overall: number, label: string) =>
  `Điểm phát âm: ${overall}/100 (${label})`;

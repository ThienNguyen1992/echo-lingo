import type { CefrLevel, LearningGoal } from '@echo-lingo/contracts';

/** T046: Vietnamese copy of the onboarding choices (the values come from @echo-lingo/contracts). */
export const LEVEL_COPY: Record<CefrLevel, { title: string; description: string }> = {
  A1: { title: 'Mới bắt đầu', description: 'Chào hỏi, giới thiệu bản thân bằng câu đơn giản.' },
  A2: {
    title: 'Sơ cấp',
    description: 'Nói về chủ đề quen thuộc: gia đình, mua sắm, công việc hằng ngày.',
  },
  B1: {
    title: 'Trung cấp',
    description: 'Xoay xở khi đi du lịch, kể lại trải nghiệm, nêu ý kiến ngắn.',
  },
  B2: {
    title: 'Trung cao cấp',
    description: 'Trò chuyện trôi chảy với người bản xứ về nhiều chủ đề.',
  },
  C1: { title: 'Cao cấp', description: 'Diễn đạt linh hoạt, tự nhiên trong học tập và công việc.' },
  C2: { title: 'Thành thạo', description: 'Hiểu gần như mọi thứ, diễn đạt chính xác và tinh tế.' },
};

/** Most Vietnamese learners who are unsure start well at A2 (spec US3). */
export const SUGGESTED_LEVEL: CefrLevel = 'A2';

export const GOAL_COPY: Record<LearningGoal, string> = {
  everyday_conversation: 'Giao tiếp hằng ngày',
  travel: 'Du lịch',
  job_interview: 'Phỏng vấn xin việc',
  work_communication: 'Giao tiếp công việc',
  ielts_speaking: 'IELTS Speaking',
  study_abroad: 'Du học',
};

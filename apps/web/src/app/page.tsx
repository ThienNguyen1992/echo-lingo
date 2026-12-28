import { ArrowRight, AudioLines, BookMarked, MessagesSquare, Mic, TrendingUp } from 'lucide-react';
import Link from 'next/link';

import { Mascot } from '@/components/mascot';

const BENEFITS = [
  {
    icon: MessagesSquare,
    title: 'Trò chuyện theo chủ đề',
    text: 'Nhập vai với bạn AI trong những tình huống thật như gọi món, phỏng vấn, du lịch, IELTS Speaking.',
  },
  {
    icon: AudioLines,
    title: 'Chấm phát âm',
    text: 'Nghe giọng mẫu, nói lại và nhận gợi ý sửa phát âm ngay trong lúc luyện.',
  },
  {
    icon: BookMarked,
    title: 'Từ vựng mục tiêu',
    text: 'Chọn hoặc tự tạo chủ đề, theo dõi những từ bạn đã dùng đúng trong hội thoại.',
  },
  {
    icon: TrendingUp,
    title: 'Theo dõi tiến bộ',
    text: 'Xem lại các cuộc trò chuyện, thời gian luyện nói và tiến bộ theo từng ngày.',
  },
] as const;

const STEPS = [
  { title: 'Chọn trình độ & mục tiêu', text: 'Cho EchoLingo biết bạn ở mức nào và học để làm gì.' },
  { title: 'Chọn một chủ đề', text: 'Dùng chủ đề có sẵn hoặc tự tạo tình huống của riêng bạn.' },
  {
    title: 'Nói và nhận phản hồi',
    text: 'Giữ nút để nói, nghe AI trả lời và xem lại sau buổi luyện.',
  },
] as const;

const primaryButton =
  'inline-flex h-12 items-center justify-center gap-2 rounded-lg bg-primary px-6 text-base font-semibold text-primary-foreground shadow-sm transition hover:brightness-95';
const secondaryButton =
  'inline-flex h-12 items-center justify-center gap-2 rounded-lg border bg-card px-6 text-base font-semibold transition hover:bg-accent hover:text-accent-foreground';

export default function HomePage() {
  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-16 py-10 sm:gap-24 sm:py-16">
      <section className="grid items-center gap-10 lg:grid-cols-2 lg:gap-14">
        <div className="flex flex-col items-start gap-6">
          <span className="inline-flex items-center gap-2 rounded-full border bg-card px-3 py-1 text-sm font-medium">
            <span aria-hidden className="size-2 rounded-full bg-primary" />
            Luyện nói tiếng Anh cùng AI
          </span>
          <h1 className="text-4xl font-bold leading-tight tracking-tight sm:text-5xl">
            Nói tiếng Anh{' '}
            <span className="whitespace-nowrap rounded-lg bg-brand-soft px-2 text-brand-ink">
              tự tin hơn
            </span>{' '}
            cùng EchoLingo
          </h1>
          <p className="max-w-xl text-lg text-muted-foreground">
            Người bạn luyện nói tiếng Anh bằng AI: trò chuyện theo chủ đề, chấm phát âm và theo dõi
            tiến bộ của bạn.
          </p>
          <div className="flex w-full flex-col gap-3 sm:w-auto sm:flex-row">
            <Link href="/dashboard" className={primaryButton}>
              Bắt đầu
              <ArrowRight aria-hidden className="size-5" />
            </Link>
            <Link href="/register" className={secondaryButton}>
              Tạo tài khoản
            </Link>
          </div>
        </div>
        <ConversationPreview />
      </section>

      <section aria-labelledby="benefits" className="flex flex-col gap-8">
        <div className="flex flex-col gap-2">
          <h2 id="benefits" className="text-3xl font-bold tracking-tight">
            Vì sao luyện cùng EchoLingo
          </h2>
          <p className="max-w-2xl text-muted-foreground">
            Mọi thứ bạn cần để nói trôi chảy hơn, ngay trên trình duyệt.
          </p>
        </div>
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {BENEFITS.map(({ icon: Icon, title, text }, index) => (
            <li
              key={title}
              className="flex flex-col gap-3 rounded-2xl border bg-card p-6 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md"
            >
              <span className="flex items-center justify-between">
                <span className="grid size-11 place-items-center rounded-xl bg-brand-soft text-brand-ink">
                  <Icon aria-hidden className="size-6" />
                </span>
                <span aria-hidden className="text-3xl font-bold text-border">
                  {String(index + 1).padStart(2, '0')}
                </span>
              </span>
              <h3 className="text-lg font-semibold">{title}</h3>
              <p className="text-sm text-muted-foreground">{text}</p>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="steps" className="flex flex-col gap-8">
        <h2 id="steps" className="text-3xl font-bold tracking-tight">
          Bắt đầu chỉ với 3 bước
        </h2>
        <ol className="grid gap-4 md:grid-cols-3">
          {STEPS.map(({ title, text }, index) => (
            <li key={title} className="flex gap-4 rounded-2xl border bg-card p-6">
              <span
                aria-hidden
                className="grid size-10 shrink-0 place-items-center rounded-full bg-primary font-bold text-primary-foreground"
              >
                {index + 1}
              </span>
              <div className="flex flex-col gap-1">
                <h3 className="font-semibold">{title}</h3>
                <p className="text-sm text-muted-foreground">{text}</p>
              </div>
            </li>
          ))}
        </ol>
      </section>

      <section className="flex flex-col items-start gap-5 rounded-3xl bg-primary p-8 text-primary-foreground sm:p-12 md:flex-row md:items-center md:justify-between">
        <div className="flex max-w-xl flex-col gap-2">
          <h2 className="text-3xl font-bold tracking-tight">Sẵn sàng nói câu đầu tiên?</h2>
          <p className="font-medium">Tạo tài khoản và bắt đầu buổi luyện nói đầu tiên của bạn.</p>
        </div>
        <Link
          href="/register"
          className="inline-flex h-12 shrink-0 items-center justify-center gap-2 rounded-lg bg-foreground px-6 text-base font-semibold text-background transition hover:opacity-90"
        >
          Đăng ký miễn phí
          <ArrowRight aria-hidden className="size-5" />
        </Link>
      </section>
    </div>
  );
}

/** A CSS-animated mock of the conversation screen with the greeting parrot beside it. */
function ConversationPreview() {
  return (
    <div className="mx-auto flex w-full max-w-lg flex-col items-center gap-3 sm:flex-row sm:items-end sm:gap-4">
      <Mascot mood="hello" className="w-20 sm:mb-4 sm:w-24" />
      <div
        aria-hidden
        data-testid="conversation-preview"
        className="flex w-full min-w-0 flex-1 flex-col gap-4 rounded-3xl border bg-card p-5 shadow-lg sm:p-6"
      >
        <div className="flex items-center justify-between border-b pb-3">
          <span className="font-semibold">Talking about study habits</span>
          <span className="rounded-full bg-brand-soft px-2.5 py-0.5 text-xs font-semibold text-brand-ink">
            B1
          </span>
        </div>
        <p className="preview-turn max-w-[85%] self-start rounded-2xl rounded-bl-sm bg-muted px-4 py-2.5 text-sm">
          How do you usually prepare before an exam?
        </p>
        <p className="preview-turn max-w-[85%] self-end rounded-2xl rounded-br-sm bg-primary px-4 py-2.5 text-sm font-medium text-primary-foreground">
          I review my notes and practise speaking aloud.
        </p>
        <p className="preview-turn max-w-[85%] self-start rounded-2xl rounded-bl-sm bg-muted px-4 py-2.5 text-sm">
          Great habit! Which subject is your favourite?
        </p>
        <div className="flex items-center justify-between rounded-2xl bg-muted p-3">
          <span className="flex items-center gap-1">
            {[10, 18, 26, 14, 22, 12, 20].map((height, i) => (
              <span key={i} className="w-1 rounded-full bg-brand-ink/60" style={{ height }} />
            ))}
          </span>
          <span className="grid size-12 place-items-center rounded-full bg-primary text-primary-foreground shadow">
            <Mic className="size-6" />
          </span>
        </div>
      </div>
    </div>
  );
}

import { AudioLines, MessagesSquare, Target } from 'lucide-react';
import type { ReactNode } from 'react';

import { Mascot } from '@/components/mascot';

const HIGHLIGHTS = [
  { icon: MessagesSquare, text: 'Trò chuyện theo chủ đề với bạn AI, không sợ nói sai.' },
  { icon: AudioLines, text: 'Nghe phát âm mẫu và nhận gợi ý sửa ngay trong lúc nói.' },
  { icon: Target, text: 'Học đúng những từ vựng bạn đã đặt mục tiêu.' },
] as const;

/** Sign-in / sign-up layout: a pitch on the left from `lg` up, the form card on the right. */
export function AuthShell({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children: ReactNode;
}) {
  return (
    <section className="mx-auto grid w-full max-w-6xl items-center gap-10 py-8 sm:py-14 lg:grid-cols-2 lg:gap-16">
      <div className="hidden flex-col gap-6 lg:flex">
        <Mascot mood="hello" className="w-28" />
        <p className="text-4xl font-bold leading-tight tracking-tight">
          Nói tiếng Anh tự tin hơn,{' '}
          <span className="whitespace-nowrap rounded-lg bg-brand-soft px-2 text-brand-ink">
            mỗi ngày
          </span>
        </p>
        <p className="max-w-md text-lg text-muted-foreground">
          Luyện nói cùng AI dành cho người Việt: trò chuyện theo chủ đề, chấm phát âm và theo dõi
          tiến bộ của bạn.
        </p>
        <ul className="flex flex-col gap-3">
          {HIGHLIGHTS.map(({ icon: Icon, text }) => (
            <li key={text} className="flex items-center gap-3 rounded-xl border bg-card p-4">
              <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-brand-soft text-brand-ink">
                <Icon aria-hidden className="size-5" />
              </span>
              <span className="text-sm font-medium">{text}</span>
            </li>
          ))}
        </ul>
      </div>
      <div className="mx-auto flex w-full max-w-md flex-col gap-6 rounded-2xl border bg-card p-6 shadow-sm sm:p-8">
        <div className="flex flex-col items-center gap-2 text-center">
          <Mascot mood="hello" className="w-16 lg:hidden" />
          <h1 className="text-3xl font-bold tracking-tight">{title}</h1>
          <p className="text-sm text-muted-foreground">{description}</p>
        </div>
        {children}
      </div>
    </section>
  );
}

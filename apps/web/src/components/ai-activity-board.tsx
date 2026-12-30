'use client';

import { AiActivity } from '@echo-lingo/contracts';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import type { ReactNode } from 'react';

import { OUTCOME_VI, purposeVi, secondsVi, summarize } from '@/lib/ai-activity';
import { apiAuthed } from '@/lib/api-client';
import { useAuth } from '@/lib/auth/auth-provider';
import { cn } from '@/lib/utils';

const REFRESH_MS = 5000;
const CALLS_SHOWN = 20;
const CELL = 'px-4 py-2 text-left whitespace-nowrap';

/** Which model answered, how fast, and when the second one had to step in. Signed-in learners only. */
export function AiActivityBoard() {
  const { status } = useAuth();
  return (
    <section aria-labelledby="ai-activity-heading" className="flex flex-col gap-4">
      <header className="flex flex-col gap-1">
        <h2 id="ai-activity-heading" className="text-xl font-bold tracking-tight">
          AI trả lời
        </h2>
        <p className="text-sm text-muted-foreground">
          Mỗi lần app gọi AI: model nào trả lời, mất bao lâu, có phải dùng model dự phòng không.
          Không lưu nội dung trò chuyện hay tên người học.
        </p>
      </header>
      {status === 'signedIn' && <Activity />}
      {status === 'signedOut' && (
        <p className="text-sm text-muted-foreground">
          <Link href="/login?returnTo=/status" className="font-medium text-primary underline">
            Đăng nhập
          </Link>{' '}
          để xem phần này.
        </p>
      )}
    </section>
  );
}

function Activity() {
  const { data, isPending } = useQuery({
    queryKey: ['ai-activity'],
    queryFn: () => apiAuthed('/api/ai/activity', AiActivity),
    refetchInterval: REFRESH_MS,
  });
  if (isPending) return <p className="text-sm text-muted-foreground">Đang tải…</p>;
  if (!data) {
    return (
      <p role="status" className="text-sm text-muted-foreground">
        Chưa xem được phần này. Trang sẽ tự thử lại.
      </p>
    );
  }
  const since = new Date(data.since).toLocaleString('vi-VN');
  if (data.calls.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        Chưa có lần gọi nào từ {since}. Hãy nói chuyện vài câu rồi quay lại đây.
      </p>
    );
  }
  return (
    <>
      <Models calls={data.calls} />
      <Calls calls={data.calls.slice(0, CALLS_SHOWN)} />
      <p className="text-xs text-muted-foreground">
        Tính từ {since}, nhiều nhất 500 lần gọi gần đây. Với câu trả lời trong cuộc trò chuyện, thời
        gian tính đến chữ đầu tiên.
      </p>
    </>
  );
}

type Calls = AiActivity['calls'];

function Table({ label, heads, children }: TableProps) {
  return (
    <div className="overflow-x-auto rounded-lg border bg-card">
      <table aria-label={label} className="w-full text-sm">
        <thead className="border-b text-muted-foreground">
          <tr>
            {heads.map((head) => (
              <th key={head} scope="col" className={cn(CELL, 'font-medium')}>
                {head}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y">{children}</tbody>
      </table>
    </div>
  );
}

interface TableProps {
  label: string;
  heads: string[];
  children: ReactNode;
}

function ModelName({ model, fallback }: { model: string; fallback: boolean }) {
  return (
    <>
      {model}
      {fallback && (
        <span className="ml-2 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-900">
          dự phòng
        </span>
      )}
    </>
  );
}

function Models({ calls }: { calls: Calls }) {
  return (
    <Table label="Theo model" heads={['Model', 'Trả lời được', 'Thường mất', 'Lâu nhất']}>
      {summarize(calls).map((row) => (
        <tr key={`${row.model} ${row.fallback}`}>
          <th scope="row" className={cn(CELL, 'font-medium')}>
            <ModelName {...row} />
          </th>
          <td className={CELL}>
            {row.answered}/{row.calls} lần
          </td>
          <td className={CELL}>{secondsVi(row.medianMs)}</td>
          <td className={CELL}>{secondsVi(row.slowestMs)}</td>
        </tr>
      ))}
    </Table>
  );
}

function Calls({ calls }: { calls: Calls }) {
  return (
    <Table label="Các lần gọi gần đây" heads={['Lúc', 'Việc', 'Model', 'Kết quả', 'Mất']}>
      {calls.map((call, index) => (
        <tr key={`${call.at} ${index}`}>
          <td className={CELL}>{new Date(call.at).toLocaleTimeString('vi-VN')}</td>
          <td className={CELL}>{purposeVi(call.purpose)}</td>
          <td className={CELL}>
            <ModelName {...call} />
          </td>
          <td
            className={cn(
              CELL,
              call.outcome !== 'ok' && call.outcome !== 'stopped' && 'font-medium text-red-700',
            )}
          >
            {OUTCOME_VI[call.outcome]}
          </td>
          <td className={CELL}>{secondsVi(call.ms)}</td>
        </tr>
      ))}
    </Table>
  );
}

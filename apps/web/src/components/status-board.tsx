'use client';

import { AggregatedHealth } from '@echo-lingo/contracts';
import type { ComponentHealth } from '@echo-lingo/contracts';
import { useQuery } from '@tanstack/react-query';

import { apiGet } from '@/lib/api-client';
import { cn } from '@/lib/utils';

const REFRESH_MS = 5000;

const OVERALL = {
  healthy: { label: 'Hoạt động tốt', className: 'bg-emerald-100 text-emerald-900' },
  degraded: { label: 'Một phần gặp sự cố', className: 'bg-amber-100 text-amber-900' },
  down: { label: 'Ngừng hoạt động', className: 'bg-red-100 text-red-900' },
} as const;

const COMPONENT = {
  up: { label: 'Hoạt động', className: 'bg-emerald-100 text-emerald-900' },
  starting: { label: 'Đang khởi động', className: 'bg-amber-100 text-amber-900' },
  down: { label: 'Không hoạt động', className: 'bg-red-100 text-red-900' },
} as const;

const NAMES: Record<ComponentHealth['service'], string> = {
  web: 'Web',
  'api-gateway': 'API gateway',
  'user-svc': 'Tài khoản (user-svc)',
  'conversation-svc': 'Hội thoại (conversation-svc)',
  'media-svc': 'Video & ảnh (media-svc)',
  'speech-svc': 'Giọng nói (speech-svc)',
  'pronunciation-svc': 'Phát âm (pronunciation-svc)',
};

function Badge({ label, className }: { label: string; className: string }) {
  return (
    <span className={cn('rounded-full px-2.5 py-0.5 text-xs font-medium', className)}>{label}</span>
  );
}

function ComponentRow({ component }: { component: ComponentHealth }) {
  const badge = COMPONENT[component.status];
  const checks = component.details?.checks ?? [];
  return (
    <li data-testid={`component-${component.service}`} className="flex flex-col gap-1 py-3">
      <div className="flex items-center justify-between gap-3">
        <span className="font-medium">{NAMES[component.service]}</span>
        <div className="flex items-center gap-3 text-sm text-muted-foreground">
          {component.latencyMs !== undefined && <span>{component.latencyMs} ms</span>}
          <Badge {...badge} />
        </div>
      </div>
      {checks.length > 0 && (
        <p className="text-sm text-muted-foreground">
          {checks
            .map(
              (check) => `${check.name}: ${check.status === 'up' ? 'ổn' : (check.error ?? 'lỗi')}`,
            )
            .join(' · ')}
        </p>
      )}
    </li>
  );
}

/** Live view of GET /api/health (FR-014): overall status + one badge per component. */
export function StatusBoard() {
  const { data, error, isPending } = useQuery({
    queryKey: ['aggregated-health'],
    queryFn: ({ signal }) => apiGet('/api/health', AggregatedHealth, signal),
    refetchInterval: REFRESH_MS,
  });

  if (isPending) return <p className="text-muted-foreground">Đang kiểm tra…</p>;
  if (error && !data) {
    return (
      <p data-testid="status-error" className="rounded-lg bg-red-100 px-4 py-3 text-red-900">
        Không kết nối được tới API gateway. Hệ thống có thể chưa khởi động.
      </p>
    );
  }

  const overall = OVERALL[data.status];
  return (
    <div className="flex flex-col gap-4">
      <div
        data-testid="overall-status"
        className={cn('rounded-lg px-4 py-3 font-medium', overall.className)}
      >
        {overall.label}
      </div>
      <ul className="divide-y rounded-lg border bg-card px-4">
        {data.components.map((component) => (
          <ComponentRow key={component.service} component={component} />
        ))}
      </ul>
      <p className="text-xs text-muted-foreground">
        Kiểm tra lúc {new Date(data.checkedAt).toLocaleTimeString('vi-VN')} · mất {data.durationMs}{' '}
        ms{error ? ' · lần cập nhật gần nhất bị lỗi' : ''}
      </p>
    </div>
  );
}

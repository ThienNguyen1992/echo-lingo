'use client';

import { SERVER_EVENTS, SOCKET_NAMESPACE } from '@echo-lingo/contracts';
import type { ServerPayload } from '@echo-lingo/contracts';
import Link from 'next/link';
import { useEffect, useSyncExternalStore } from 'react';
import { io } from 'socket.io-client';

import { API_URL } from '@/lib/api-client';
import { useAuth } from '@/lib/auth/auth-provider';
import { authStore } from '@/lib/auth-store';
import { REPORT_COPY } from '@/lib/report/copy';
import {
  dismissReportToast,
  notifyReportReady,
  reportToastStore,
} from '@/lib/report/report-notifications';

function isTalkDetail(pathname: string): boolean {
  return pathname.startsWith('/talk/') && pathname.length > '/talk/'.length;
}

function isHistoryDetail(pathname: string): boolean {
  return pathname.startsWith('/history/') && pathname.length > '/history/'.length;
}

/**
 * Listens for `report:ready` on non-report, non-talk learner screens (using WebSocket transport
 * only so HTTP routes are never touched) and displays the "Báo cáo đã sẵn sàng" toast (FB-22).
 * Talk screens use `useConversationSocket`'s existing socket; `/history/[sessionId]` opens no socket.
 */
export function ReportReadyToastHost({ pathname, inApp }: { pathname: string; inApp: boolean }) {
  const { status } = useAuth();
  const toast = useSyncExternalStore(
    reportToastStore.subscribe,
    reportToastStore.getSnapshot,
    reportToastStore.getSnapshot,
  );
  const shouldConnect =
    inApp && status === 'signedIn' && !isTalkDetail(pathname) && !isHistoryDetail(pathname);

  useEffect(() => {
    if (!shouldConnect) return;
    const token = authStore.getSnapshot().accessToken;
    if (!token) return;
    const client = io(`${API_URL}${SOCKET_NAMESPACE}`, {
      auth: { token },
      transports: ['websocket'],
      autoConnect: true,
    });
    client.on(
      SERVER_EVENTS.REPORT_READY,
      (payload: ServerPayload<typeof SERVER_EVENTS.REPORT_READY>) => {
        notifyReportReady(payload.sessionId);
      },
    );
    return () => {
      client.disconnect();
    };
  }, [shouldConnect]);

  if (!toast || !inApp) return null;

  return (
    <aside
      aria-label={REPORT_COPY.readyToast}
      aria-live="polite"
      data-testid="report-ready-toast"
      className="fixed right-4 bottom-4 z-50 flex items-center gap-3 rounded-xl border bg-card px-4 py-3 text-sm shadow-lg"
    >
      <span className="font-medium">{REPORT_COPY.readyToast}</span>
      <Link
        href={`/history/${toast.sessionId}`}
        onClick={dismissReportToast}
        className="font-medium text-primary underline underline-offset-2"
      >
        {REPORT_COPY.viewReport}
      </Link>
      <button
        type="button"
        onClick={dismissReportToast}
        className="rounded border px-2 py-0.5 text-xs hover:bg-accent"
      >
        {REPORT_COPY.dismissToast}
      </button>
    </aside>
  );
}

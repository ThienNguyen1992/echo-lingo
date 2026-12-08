import { WifiOff } from 'lucide-react';

/**
 * T075: shown while the connection is down (FR-026). The socket tells the screen the moment it
 * drops, or at the latest after 5 s of silence; sending stays off until it is back and the stored
 * conversation has been read again.
 */
export function ConnectionBanner() {
  return (
    <div
      role="status"
      data-testid="connection-banner"
      className="flex items-center gap-2 rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm"
    >
      <WifiOff className="size-4 shrink-0" aria-hidden />
      <span>Mất kết nối. Đang thử kết nối lại…</span>
    </div>
  );
}

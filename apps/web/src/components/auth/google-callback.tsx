'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo } from 'react';
import type { ReactNode } from 'react';

import { ServerError } from '@/components/auth/form-parts';
import { useAuth } from '@/lib/auth/auth-provider';
import { parseGoogleCallback } from '@/lib/google-sign-in';
import { afterSignInPath } from '@/lib/route-guard';

/**
 * T063: the end of a Google sign-in. The session is already in the `el_rt` cookie; AuthProvider's
 * silent refresh (on every page load) turns it into an access token. Then the learner goes on —
 * onboarding first if needed — except after a first link, which is explained before moving on.
 */
export function GoogleCallbackView({ query }: { query: string }) {
  const { callback, status, user, next } = useGoogleCallback(query);

  if (callback.kind === 'error') return <Failed message={callback.message} />;
  if (status === 'signedOut') {
    return <Failed message="Chưa tạo được phiên đăng nhập. Vui lòng thử đăng nhập lại." />;
  }
  if (status === 'unknown' || !user || !next) return <Busy>Đang hoàn tất đăng nhập…</Busy>;
  if (callback.result !== 'linked') return <Busy>Đang chuyển trang…</Busy>;

  return (
    <div className="flex flex-col gap-4">
      <div
        role="status"
        className="flex flex-col gap-2 rounded-lg border bg-card px-4 py-3 text-sm"
      >
        <p className="font-medium">Đã liên kết Google với tài khoản {user.email}.</p>
        <p className="text-muted-foreground">
          Hồ sơ và tiến độ học của bạn vẫn được giữ nguyên. Để bảo vệ tài khoản, mật khẩu cũ đã bị
          tắt và các thiết bị khác đã được đăng xuất. Từ giờ bạn đăng nhập bằng Google, hoặc tạo mật
          khẩu mới trong Cài đặt.
        </p>
      </div>
      <div className="flex flex-wrap gap-3">
        <Link
          href={next}
          className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground"
        >
          Tiếp tục
        </Link>
        <Link
          href="/settings"
          className="rounded-lg border bg-card px-4 py-2 text-sm hover:bg-accent"
        >
          Tạo mật khẩu mới
        </Link>
      </div>
    </div>
  );
}

/** The parsed callback, the session, and where the learner goes next (moves on by itself unless linked). */
function useGoogleCallback(query: string) {
  const callback = useMemo(() => parseGoogleCallback(new URLSearchParams(query)), [query]);
  const { status, user } = useAuth();
  const router = useRouter();
  const next =
    callback.kind === 'result' && user
      ? afterSignInPath(user.profile.onboardingCompleted, callback.returnTo)
      : null;
  const goOn = callback.kind === 'result' && callback.result !== 'linked' ? next : null;

  useEffect(() => {
    if (goOn) router.replace(goOn);
  }, [goOn, router]);

  return { callback, status, user, next };
}

function Busy({ children }: { children: ReactNode }) {
  return (
    <p role="status" className="text-sm text-muted-foreground">
      {children}
    </p>
  );
}

function Failed({ message }: { message: string }) {
  return (
    <div className="flex flex-col gap-4">
      <ServerError>{message}</ServerError>
      <Link href="/login" className="text-sm font-medium underline">
        Quay lại trang đăng nhập
      </Link>
    </div>
  );
}

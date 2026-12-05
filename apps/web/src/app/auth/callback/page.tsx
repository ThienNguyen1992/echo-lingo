import type { Metadata } from 'next';

import { GoogleCallbackView } from '@/components/auth/google-callback';

export const metadata: Metadata = { title: 'Đăng nhập bằng Google' };

type SearchParams = Record<string, string | string[] | undefined>;

/**
 * T063: where user-svc sends the browser after Google (`?result=…` or `?error=…`). Public: the
 * session is only being created here, so it is outside the `(routes)` group and its guard.
 */
export default async function GoogleCallbackPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(await searchParams)) {
    if (typeof value === 'string') query.set(key, value);
  }
  return (
    <section className="mx-auto flex w-full max-w-md flex-col gap-6 py-10">
      <h1 className="text-2xl font-semibold tracking-tight">Đăng nhập bằng Google</h1>
      <GoogleCallbackView query={query.toString()} />
    </section>
  );
}

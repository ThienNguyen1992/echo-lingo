'use client';

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';

import { authStore } from '@/lib/auth-store';

/** TanStack Query for every client component (one QueryClient per browser tab). */
export function QueryProvider({ children }: { children: ReactNode }) {
  const [client] = useState(
    () =>
      new QueryClient({
        defaultOptions: { queries: { retry: 1, refetchOnWindowFocus: false } },
      }),
  );
  // Signing out does not reload the page: the next learner must not see the answers of the last one.
  useEffect(() => {
    let learner = authStore.getSnapshot().user?.id;
    return authStore.subscribe(() => {
      const now = authStore.getSnapshot().user?.id;
      if (learner && learner !== now) client.clear();
      learner = now;
    });
  }, [client]);
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

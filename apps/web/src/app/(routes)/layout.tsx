import type { ReactNode } from 'react';

import { RequireSession } from '@/components/require-session';

/** Every learner screen needs a session (T040); `proxy.ts` already redirected most visitors. */
export default function LearnerLayout({ children }: { children: ReactNode }) {
  return <RequireSession>{children}</RequireSession>;
}

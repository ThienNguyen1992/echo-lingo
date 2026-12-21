import type { PartnerRole } from '@echo-lingo/contracts';

import { ROLE_LABELS } from '@/lib/mc/stage-copy';

/** Feature 009 (US4): which role the partner has in this session. */
export function RoleBadge({ role }: { role: PartnerRole }) {
  return (
    <span
      data-testid="role-badge"
      className="rounded-full border bg-muted px-2 py-0.5 text-xs font-medium"
    >
      {ROLE_LABELS[role]}
    </span>
  );
}

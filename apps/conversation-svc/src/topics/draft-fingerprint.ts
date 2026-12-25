import { createHmac, timingSafeEqual } from 'node:crypto';

import { APP_CONFIG } from '@echo-lingo/nest-common';
import { Inject, Injectable } from '@nestjs/common';

import type { ConversationConfig } from '../config/env.schema';

import type { TopicContent } from './topic.repository';

export type SignableDraft = TopicContent & { request?: string | null };

/** Canonical JSON representation with fixed key order so signing and verifying always agree. */
function canonicalDraftJson(draft: SignableDraft): string {
  return JSON.stringify({
    title: draft.title,
    summaryVi: draft.summaryVi,
    category: draft.category,
    level: draft.level,
    scenario: {
      partnerRole: draft.scenario.partnerRole,
      learnerRole: draft.scenario.learnerRole,
      setting: draft.scenario.setting,
      goals: draft.scenario.goals,
    },
    targetWords: draft.targetWords.map((w) => ({ text: w.text, forms: w.forms })),
    request: draft.request ?? null,
  });
}

/**
 * HMAC-SHA256 fingerprint of an unedited generated draft (research R7, T053).
 * Never logs `TOPIC_DRAFT_SECRET` or draft fields; uses constant-time comparison.
 */
@Injectable()
export class DraftFingerprint {
  constructor(
    @Inject(APP_CONFIG)
    private readonly config: Pick<ConversationConfig, 'TOPIC_DRAFT_SECRET'>,
  ) {}

  sign(draft: SignableDraft): string {
    return createHmac('sha256', this.config.TOPIC_DRAFT_SECRET)
      .update(canonicalDraftJson(draft))
      .digest('hex');
  }

  verify(draft: SignableDraft, signature: string | undefined): boolean {
    if (!signature) return false;
    const expected = this.sign(draft);
    const expectedBuf = Buffer.from(expected, 'utf8');
    const actualBuf = Buffer.from(signature, 'utf8');
    return expectedBuf.length === actualBuf.length && timingSafeEqual(expectedBuf, actualBuf);
  }
}

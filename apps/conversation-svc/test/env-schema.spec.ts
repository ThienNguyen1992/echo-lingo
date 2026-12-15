import { conversationEnvSchema } from '../src/config/env.schema';

import { TEST_ENV } from './support/test-env';

// T003 (feature 012): the analysis time limit is optional, has a default and keeps its bounds.
describe('CORRECTION_ANALYSIS_TIMEOUT_MS', () => {
  const parse = (extra: Record<string, string>) =>
    conversationEnvSchema.safeParse({ ...TEST_ENV, ...extra });

  it('defaults to 4000 ms', () => {
    const result = parse({});
    expect(result.success && result.data.CORRECTION_ANALYSIS_TIMEOUT_MS).toBe(4000);
  });

  it('reads a value inside 1000-10000', () => {
    const result = parse({ CORRECTION_ANALYSIS_TIMEOUT_MS: '2500' });
    expect(result.success && result.data.CORRECTION_ANALYSIS_TIMEOUT_MS).toBe(2500);
  });

  it.each(['999', '10001', 'soon'])('refuses %s', (value) => {
    expect(parse({ CORRECTION_ANALYSIS_TIMEOUT_MS: value }).success).toBe(false);
  });
});

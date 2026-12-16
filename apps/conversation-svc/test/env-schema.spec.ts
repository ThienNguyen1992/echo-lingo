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

// T003 (feature 006): where the videos come from, and how long the video tool waits for them.
describe('video settings', () => {
  const parse = (extra: Record<string, string>) =>
    conversationEnvSchema.safeParse({ ...TEST_ENV, ...extra });

  it('defaults VIDEO_TOOL_TIMEOUT_MS to 6000 ms', () => {
    const result = parse({});
    expect(result.success && result.data.VIDEO_TOOL_TIMEOUT_MS).toBe(6000);
  });

  it('reads a value inside 1000-15000', () => {
    const result = parse({ VIDEO_TOOL_TIMEOUT_MS: '8000' });
    expect(result.success && result.data.VIDEO_TOOL_TIMEOUT_MS).toBe(8000);
  });

  it.each(['999', '15001', 'soon'])('refuses VIDEO_TOOL_TIMEOUT_MS %s', (value) => {
    expect(parse({ VIDEO_TOOL_TIMEOUT_MS: value }).success).toBe(false);
  });

  it('requires a media-svc address', () => {
    const without: Record<string, string> = { ...TEST_ENV };
    delete without.MEDIA_SVC_URL;
    expect(conversationEnvSchema.safeParse(without).success).toBe(false);
    expect(parse({ MEDIA_SVC_URL: 'not a url' }).success).toBe(false);
  });
});

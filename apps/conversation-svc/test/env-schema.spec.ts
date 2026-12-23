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

// T029 (feature 016): the most a reply waits for memories (FR-011).
describe('MEMORY_RECALL_TIMEOUT_MS', () => {
  const parse = (extra: Record<string, string>) =>
    conversationEnvSchema.safeParse({ ...TEST_ENV, ...extra });

  it('defaults to 300 ms and may be 1, to try the slow case', () => {
    expect(parse({}).data?.MEMORY_RECALL_TIMEOUT_MS).toBe(300);
    expect(parse({ MEMORY_RECALL_TIMEOUT_MS: '1' }).data?.MEMORY_RECALL_TIMEOUT_MS).toBe(1);
  });

  it.each(['0', '1001', 'soon'])('refuses %s', (value) => {
    expect(parse({ MEMORY_RECALL_TIMEOUT_MS: value }).success).toBe(false);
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

// T004 (feature 007): the picture tool's wait, and how long and how much the server remembers of a photo.
describe('picture settings', () => {
  const parse = (extra: Record<string, string>) =>
    conversationEnvSchema.safeParse({ ...TEST_ENV, ...extra });

  it('has the defaults: 6 s, 2 hours, 64 MB', () => {
    const result = parse({});
    expect(result.success && result.data.IMAGE_TOOL_TIMEOUT_MS).toBe(6000);
    expect(result.success && result.data.PICTURE_MEMORY_TTL_SEC).toBe(7200);
    expect(result.success && result.data.PICTURE_MEMORY_MAX_BYTES).toBe(67_108_864);
  });

  it('reads values inside the bounds', () => {
    const result = parse({
      IMAGE_TOOL_TIMEOUT_MS: '8000',
      PICTURE_MEMORY_TTL_SEC: '600',
      PICTURE_MEMORY_MAX_BYTES: '10485760',
    });
    expect(result.success && result.data.IMAGE_TOOL_TIMEOUT_MS).toBe(8000);
    expect(result.success && result.data.PICTURE_MEMORY_TTL_SEC).toBe(600);
    expect(result.success && result.data.PICTURE_MEMORY_MAX_BYTES).toBe(10_485_760);
  });

  it.each([
    ['IMAGE_TOOL_TIMEOUT_MS', '999'],
    ['IMAGE_TOOL_TIMEOUT_MS', '15001'],
    ['PICTURE_MEMORY_TTL_SEC', '59'],
    // FR-026: a photo may never stay longer than 2 hours.
    ['PICTURE_MEMORY_TTL_SEC', '7201'],
    ['PICTURE_MEMORY_MAX_BYTES', '1048575'],
    ['PICTURE_MEMORY_MAX_BYTES', '536870913'],
    ['PICTURE_MEMORY_MAX_BYTES', 'lots'],
  ])('refuses %s=%s', (key, value) => {
    expect(parse({ [key]: value }).success).toBe(false);
  });
});

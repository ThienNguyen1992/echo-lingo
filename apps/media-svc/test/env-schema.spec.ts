import { mediaEnvSchema } from '../src/config/env.schema';

// T003 (feature 006): video search settings are optional, have defaults and keep their bounds.
describe('media-svc video settings', () => {
  const base = { REDIS_URL: 'redis://127.0.0.1:9' };
  const parse = (extra: Record<string, string>) => mediaEnvSchema.safeParse({ ...base, ...extra });

  it('works with only Redis set and uses the defaults', () => {
    const result = parse({});
    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.YOUTUBE_API_KEY).toBeUndefined();
    expect(result.data.VIDEO_CACHE_TTL_SEC).toBe(86_400);
    expect(result.data.VIDEO_SEARCH_TIMEOUT_MS).toBe(5000);
    expect(result.data.VIDEO_SEARCHES_PER_LEARNER_PER_HOUR).toBe(10);
    expect(result.data.VIDEO_DAILY_UNIT_LIMIT).toBe(9000);
  });

  it('reads a key and custom values', () => {
    const result = parse({
      YOUTUBE_API_KEY: 'test-key',
      VIDEO_CACHE_TTL_SEC: '3600',
      VIDEO_SEARCH_TIMEOUT_MS: '2000',
      VIDEO_SEARCHES_PER_LEARNER_PER_HOUR: '3',
      VIDEO_DAILY_UNIT_LIMIT: '5000',
    });
    expect(result.success && result.data.YOUTUBE_API_KEY).toBe('test-key');
    expect(result.success && result.data.VIDEO_CACHE_TTL_SEC).toBe(3600);
    expect(result.success && result.data.VIDEO_DAILY_UNIT_LIMIT).toBe(5000);
  });

  it.each([
    ['VIDEO_CACHE_TTL_SEC', '59'],
    ['VIDEO_CACHE_TTL_SEC', '604801'],
    ['VIDEO_SEARCH_TIMEOUT_MS', '999'],
    ['VIDEO_SEARCH_TIMEOUT_MS', '10001'],
    ['VIDEO_SEARCHES_PER_LEARNER_PER_HOUR', '0'],
    ['VIDEO_SEARCHES_PER_LEARNER_PER_HOUR', '1001'],
    ['VIDEO_DAILY_UNIT_LIMIT', '100'],
    ['VIDEO_DAILY_UNIT_LIMIT', '10001'],
    ['VIDEO_DAILY_UNIT_LIMIT', 'many'],
  ])('refuses %s=%s', (key, value) => {
    expect(parse({ [key]: value }).success).toBe(false);
  });

  it('does not echo the key in an error', () => {
    const result = parse({ YOUTUBE_API_KEY: 'secret-value', VIDEO_DAILY_UNIT_LIMIT: 'many' });
    expect(result.success).toBe(false);
    expect(JSON.stringify(result.error?.issues)).not.toContain('secret-value');
  });
});

// T003 (feature 007): photo search settings are optional, have defaults and keep their bounds.
describe('media-svc image settings', () => {
  const base = { REDIS_URL: 'redis://127.0.0.1:9' };
  const parse = (extra: Record<string, string>) => mediaEnvSchema.safeParse({ ...base, ...extra });

  it('works with only Redis set and uses the defaults', () => {
    const result = parse({});
    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.UNSPLASH_ACCESS_KEY).toBeUndefined();
    expect(result.data.PEXELS_API_KEY).toBeUndefined();
    expect(result.data.IMAGE_CACHE_TTL_SEC).toBe(86_400);
    expect(result.data.IMAGE_SEARCH_TIMEOUT_MS).toBe(2500);
    expect(result.data.IMAGE_SEARCHES_PER_LEARNER_PER_HOUR).toBe(20);
    expect(result.data.UNSPLASH_HOURLY_LIMIT).toBe(45);
    expect(result.data.PEXELS_HOURLY_LIMIT).toBe(180);
  });

  it('reads both keys and custom values', () => {
    const result = parse({
      UNSPLASH_ACCESS_KEY: 'unsplash-test',
      PEXELS_API_KEY: 'pexels-test',
      IMAGE_CACHE_TTL_SEC: '3600',
      IMAGE_SEARCH_TIMEOUT_MS: '1000',
      IMAGE_SEARCHES_PER_LEARNER_PER_HOUR: '3',
      UNSPLASH_HOURLY_LIMIT: '10',
      PEXELS_HOURLY_LIMIT: '20',
    });
    expect(result.success && result.data.UNSPLASH_ACCESS_KEY).toBe('unsplash-test');
    expect(result.success && result.data.PEXELS_API_KEY).toBe('pexels-test');
    expect(result.success && result.data.IMAGE_SEARCHES_PER_LEARNER_PER_HOUR).toBe(3);
    expect(result.success && result.data.PEXELS_HOURLY_LIMIT).toBe(20);
  });

  it.each([
    ['IMAGE_CACHE_TTL_SEC', '59'],
    ['IMAGE_CACHE_TTL_SEC', '604801'],
    ['IMAGE_SEARCH_TIMEOUT_MS', '499'],
    ['IMAGE_SEARCH_TIMEOUT_MS', '5001'],
    ['IMAGE_SEARCHES_PER_LEARNER_PER_HOUR', '0'],
    ['IMAGE_SEARCHES_PER_LEARNER_PER_HOUR', '1001'],
    ['UNSPLASH_HOURLY_LIMIT', '0'],
    ['UNSPLASH_HOURLY_LIMIT', '5001'],
    ['PEXELS_HOURLY_LIMIT', '201'],
    ['PEXELS_HOURLY_LIMIT', 'many'],
  ])('refuses %s=%s', (key, value) => {
    expect(parse({ [key]: value }).success).toBe(false);
  });

  it('does not echo a key in an error', () => {
    const result = parse({ UNSPLASH_ACCESS_KEY: 'secret-value', PEXELS_HOURLY_LIMIT: 'many' });
    expect(result.success).toBe(false);
    expect(JSON.stringify(result.error?.issues)).not.toContain('secret-value');
  });
});

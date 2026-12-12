import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { PresetTopicSeeder } from '../src/topics/preset-topic.seeder';
import * as presetModule from '../src/topics/preset-topics';
import { loadPresets, PRESETS_DIR } from '../src/topics/preset-topics';

import { InMemoryTopicRepository, inMemoryRepositories } from './support/in-memory-repositories';

// T018 (feature 005, US1): seeding the library is idempotent.

function setup() {
  const fakes = inMemoryRepositories();
  const topics = new InMemoryTopicRepository(fakes.store);
  const seeder = new PresetTopicSeeder(topics);
  return { store: fakes.store, topics, seeder };
}

describe('PresetTopicSeeder', () => {
  afterEach(() => jest.restoreAllMocks());

  it('first start inserts the 15 topics, the second writes nothing', async () => {
    const { store, topics, seeder } = setup();
    const upsert = jest.spyOn(topics, 'upsertLibrary');
    await seeder.onModuleInit();
    expect([...store.topics.values()].filter((t) => t.kind === 'library')).toHaveLength(15);
    expect(upsert.mock.results.map((r) => r.value)).toHaveLength(15);
    const before = structuredClone([...store.topics.values()]);

    await seeder.onModuleInit();
    expect([...store.topics.values()]).toEqual(before);
    const outcomes = await Promise.all(upsert.mock.results.slice(15).map((r) => r.value));
    expect(outcomes.every((o) => o === 'unchanged')).toBe(true);
  });

  it('a changed file updates only its row; a removed file deletes nothing', async () => {
    const { store, seeder } = setup();
    await seeder.onModuleInit();
    const presets = loadPresets();
    const [first, ...rest] = presets;
    if (!first) throw new Error('no presets');
    const before = structuredClone([...store.topics.values()].filter((t) => t.slug !== first.slug));

    // One file changed, one file gone.
    jest
      .spyOn(presetModule, 'loadPresets')
      .mockReturnValue([
        { ...first, title: 'A new title', contentHash: 'changed' },
        ...rest.slice(1),
      ]);
    await seeder.onModuleInit();

    const updated = [...store.topics.values()].find((t) => t.slug === first.slug);
    expect(updated?.title).toBe('A new title');
    expect(store.topics.size).toBe(15);
    const others = [...store.topics.values()].filter((t) => t.slug !== first.slug);
    expect(others).toEqual(before);
  });

  it('keeps going when the database is down and retries later', async () => {
    jest.useFakeTimers();
    try {
      const { store, topics, seeder } = setup();
      const real = topics.upsertLibrary.bind(topics);
      jest.spyOn(topics, 'upsertLibrary').mockRejectedValueOnce(new Error('db down'));
      jest.spyOn(topics, 'upsertLibrary').mockImplementation(real);
      await seeder.onModuleInit();
      expect(store.topics.size).toBe(0);
      await jest.advanceTimersByTimeAsync(30_000);
      expect(store.topics.size).toBe(15);
      seeder.onModuleDestroy();
    } finally {
      jest.useRealTimers();
    }
  });

  it('files shipped with the service exist where the loader looks', () => {
    expect(readFileSync(join(PRESETS_DIR, 'everyday-introducing-yourself.json'), 'utf8')).toContain(
      'introducing-yourself',
    );
    const dir = mkdtempSync(join(tmpdir(), 'seed-'));
    writeFileSync(join(dir, 'x.json'), '{}');
    expect(() => loadPresets(dir)).toThrow(/invalid/);
    rmSync(dir, { recursive: true, force: true });
  });
});

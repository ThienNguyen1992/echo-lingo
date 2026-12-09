import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// T010 (feature 003): the committed migrations are exactly what the schema produces, so `migrate deploy`
// builds the tables of data-model.md. Needs no database (`migrate diff --from-empty`).

const root = join(__dirname, '..');
const prismaCli = require.resolve('prisma/build/index.js');
const normalise = (sql: string) => sql.replace(/\r\n/g, '\n').trim();

// T009 (feature 004): 0002_voice adds the three voice columns of Message; 0001 stays as it was.
const VOICE_COLUMNS = ['"audio_key" TEXT', '"audio_duration_ms" INTEGER', '"words" JSONB'];

describe('prisma/migrations (0001_init + 0002_voice)', () => {
  it('together match prisma/schema.prisma', () => {
    const expected = execFileSync(
      process.execPath,
      [
        prismaCli,
        'migrate',
        'diff',
        '--from-empty',
        '--to-schema',
        'prisma/schema.prisma',
        '--script',
      ],
      { cwd: root, encoding: 'utf8', env: { ...process.env, PRISMA_HIDE_UPDATE_MESSAGE: '1' } },
    );
    // 0001 is the schema of feature 003: the expected script without the voice columns.
    const withoutVoice = normalise(expected)
      .split('\n')
      .filter((line) => !VOICE_COLUMNS.some((column) => line.trim() === `${column},`))
      .join('\n');
    const initial = readFileSync(join(root, 'prisma/migrations/0001_init/migration.sql'), 'utf8');
    expect(normalise(initial)).toBe(withoutVoice);

    // 0002 adds exactly those columns, as the schema defines them, and nothing else.
    const voice = readFileSync(join(root, 'prisma/migrations/0002_voice/migration.sql'), 'utf8');
    const statements = voice
      .split('\n')
      .filter((line) => !line.trim().startsWith('--') && line.trim() !== '')
      .join(' ');
    expect(statements).toBe(
      `ALTER TABLE "messages" ADD COLUMN ${VOICE_COLUMNS.join(', ADD COLUMN ')};`,
    );
    for (const column of VOICE_COLUMNS) expect(normalise(expected)).toContain(`${column},`);
  }, 60_000);

  it('creates the three tables of data-model.md with their indexes', () => {
    const sql = readFileSync(join(root, 'prisma/migrations/0001_init/migration.sql'), 'utf8');
    for (const table of ['sessions', 'messages', 'outbox_events']) {
      expect(sql).toContain(`CREATE TABLE "${table}"`);
    }
    // History pages newest first; messages ordered and unique per session.
    expect(sql).toContain('CREATE INDEX "sessions_user_id_started_at_idx"');
    expect(sql).toContain('CREATE UNIQUE INDEX "messages_session_id_seq_key"');
    expect(sql).toContain('ON DELETE CASCADE');
  });
});

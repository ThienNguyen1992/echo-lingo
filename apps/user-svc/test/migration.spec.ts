import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// T008: the committed migration is exactly what the schema produces, so `migrate deploy` builds
// the tables of data-model.md. Needs no database (`migrate diff --from-empty`).

const root = join(__dirname, '..');
const prismaCli = require.resolve('prisma/build/index.js');
const normalise = (sql: string) => sql.replace(/\r\n/g, '\n').trim();

describe('prisma/migrations/0001_init', () => {
  it('matches prisma/schema.prisma', () => {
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
    const committed = readFileSync(join(root, 'prisma/migrations/0001_init/migration.sql'), 'utf8');
    expect(normalise(committed)).toBe(normalise(expected));
  }, 60_000);

  it('creates the four tables with their unique indexes', () => {
    const sql = readFileSync(join(root, 'prisma/migrations/0001_init/migration.sql'), 'utf8');
    for (const table of ['users', 'profiles', 'refresh_tokens', 'auth_identities']) {
      expect(sql).toContain(`CREATE TABLE "${table}"`);
    }
    expect(sql).toContain('CREATE UNIQUE INDEX "users_email_key"');
    expect(sql).toContain('CREATE UNIQUE INDEX "refresh_tokens_token_hash_key"');
    expect(sql).toContain('CREATE UNIQUE INDEX "auth_identities_provider_provider_subject_key"');
    expect(sql).toContain('CREATE UNIQUE INDEX "auth_identities_user_id_provider_key"');
  });
});

import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

// T008, T072: the committed migrations together are exactly what the schema produces, so
// `migrate deploy` builds the tables of data-model.md. Needs no database (`migrate diff --from-empty`).

const root = join(__dirname, '..');
const prismaCli = require.resolve('prisma/build/index.js');
const normalise = (sql: string) => sql.replace(/\r\n/g, '\n').trim();
const read = (path: string) => readFileSync(join(root, path), 'utf8');

/** Each statement with its comment line dropped; order does not matter between statements. */
const statements = (sql: string) =>
  normalise(sql)
    .split(/;\s*\n/)
    .map((statement) =>
      statement
        .split('\n')
        .filter((line) => !line.startsWith('--'))
        .join('\n')
        .trim(),
    )
    .filter(Boolean)
    .sort();

const migrationFolders = () =>
  readdirSync(join(root, 'prisma/migrations'), { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();

describe('prisma/migrations', () => {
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
    const committed = migrationFolders()
      .map((folder) => read(`prisma/migrations/${folder}/migration.sql`))
      .join('\n');
    expect(statements(committed)).toEqual(statements(expected));
  }, 60_000);

  it('0001_init creates the four tables with their unique indexes', () => {
    const sql = read('prisma/migrations/0001_init/migration.sql');
    for (const table of ['users', 'profiles', 'refresh_tokens', 'auth_identities']) {
      expect(sql).toContain(`CREATE TABLE "${table}"`);
    }
    expect(sql).toContain('CREATE UNIQUE INDEX "users_email_key"');
    expect(sql).toContain('CREATE UNIQUE INDEX "refresh_tokens_token_hash_key"');
    expect(sql).toContain('CREATE UNIQUE INDEX "auth_identities_provider_provider_subject_key"');
    expect(sql).toContain('CREATE UNIQUE INDEX "auth_identities_user_id_provider_key"');
  });

  it('0002_pronunciation_progress adds the three progress tables', () => {
    const sql = read('prisma/migrations/0002_pronunciation_progress/migration.sql');
    for (const table of ['processed_events', 'progress_daily', 'pronunciation_group_scores']) {
      expect(sql).toContain(`CREATE TABLE "${table}"`);
    }
    expect(sql).toContain('PRIMARY KEY ("user_id","day")');
    expect(sql).toContain('PRIMARY KEY ("user_id","category")');
    // A learner's rows go with the account; the processed-event log is not tied to a learner.
    expect(sql).toContain(
      '"progress_daily_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE',
    );
    expect(sql).toContain('"pronunciation_group_scores_user_id_fkey"');
    expect(sql).not.toContain('"processed_events_user_id_fkey"');
  });
});

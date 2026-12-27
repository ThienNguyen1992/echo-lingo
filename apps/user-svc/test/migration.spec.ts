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
        .trim()
        .replace(/;$/, ''),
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
    // 0003, 0004, 0008 and the ALTER TABLE part of 0005 add columns to earlier tables, so the diff from
    // empty puts them inside CREATE TABLE. Keep 0005's new table/index/FK in the comparison.
    const laterColumns = [
      '"correction_mode"',
      '"memory_enabled"',
      '"minutes"',
      '"sessions"',
      '"wpm_avg"',
      '"wpm_weight"',
    ];
    const withoutLater = expected
      .split('\n')
      .filter((line) => !laterColumns.some((col) => line.trim().startsWith(col)))
      .join('\n');
    const stripAlterDaily = (sql: string) =>
      sql.replace(/ALTER TABLE "progress_daily"[\s\S]*?;\s*\n?/g, '');
    const stripPartialAndChecks = (sql: string) =>
      sql
        .replace(/ WHERE "removed_at" IS NULL/g, '')
        .replace(
          /ALTER TABLE "review_(?:cards|logs)" ADD CONSTRAINT "review_[^"]+_check"[^;]*;\s*\n?/g,
          '',
        );
    const committed = migrationFolders()
      .filter(
        (folder) =>
          !['0003_correction_mode', '0004_session_progress', '0008_memory_setting'].includes(
            folder,
          ),
      )
      .map((folder) => {
        const sql = read(`prisma/migrations/${folder}/migration.sql`);
        if (folder === '0005_session_wpm') return stripAlterDaily(sql);
        if (folder === '0006_review_cards') return stripPartialAndChecks(sql);
        return sql;
      })
      .join('\n');
    expect(statements(committed)).toEqual(
      statements(withoutLater).filter((statement) => !statement.includes('"CorrectionMode"')),
    );
  }, 60_000);

  // T005 (feature 011): spaced-review flashcards and rating logs.
  it('0006_review_cards adds review_cards, review_logs, partial due index and check constraints', () => {
    const sql = read('prisma/migrations/0006_review_cards/migration.sql');
    expect(sql).toContain('CREATE TABLE "review_cards"');
    expect(sql).toContain('CREATE TABLE "review_logs"');
    expect(sql).toContain('CREATE UNIQUE INDEX "review_cards_user_id_item_key_key"');
    expect(sql).toContain(
      'CREATE INDEX "review_cards_user_id_due_idx" ON "review_cards"("user_id", "due") WHERE "removed_at" IS NULL',
    );
    expect(sql).toContain('CREATE INDEX "review_logs_user_id_reviewed_at_idx"');
    expect(sql).toContain(
      '"review_cards_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE',
    );
    expect(sql).toContain(
      '"review_logs_card_id_fkey" FOREIGN KEY ("card_id") REFERENCES "review_cards"("id") ON DELETE CASCADE',
    );
    expect(sql).toContain('"review_cards_kind_check"');
    expect(sql).toContain('"review_cards_item_group_check"');
    expect(sql).toContain('"review_cards_state_check"');
    expect(sql).toContain('"review_logs_rating_check"');
  });

  // FB-15 (feature 010): speaking speed weighted average and session duration cache table.
  it('0005_session_wpm adds wpm_avg, wpm_weight and session_progress_weights', () => {
    const sql = read('prisma/migrations/0005_session_wpm/migration.sql');
    expect(sql).toContain('ADD COLUMN     "wpm_avg" DOUBLE PRECISION');
    expect(sql).toContain('ADD COLUMN     "wpm_weight" INTEGER NOT NULL DEFAULT 0');
    expect(sql).toContain('CREATE TABLE "session_progress_weights"');
  });

  // FB-13 (feature 010): session minutes and count start at zero for every existing row.
  it('0004_session_progress adds minutes and sessions to progress_daily', () => {
    const sql = read('prisma/migrations/0004_session_progress/migration.sql')
      .split('\n')
      .filter((line) => !line.trim().startsWith('--') && line.trim() !== '')
      .join(' ')
      .replace(/\s+/g, ' ');
    expect(sql).toBe(
      'ALTER TABLE "progress_daily" ADD COLUMN "minutes" DOUBLE PRECISION NOT NULL DEFAULT 0, ADD COLUMN "sessions" INTEGER NOT NULL DEFAULT 0;',
    );
  });

  // T005 (feature 012): the mode is a new enum and one profile column, Balanced for every old row.
  it('0003_correction_mode adds the enum and the profile column', () => {
    const sql = read('prisma/migrations/0003_correction_mode/migration.sql')
      .split('\n')
      .filter((line) => !line.trim().startsWith('--') && line.trim() !== '')
      .join(' ')
      .replace(/\s+/g, ' ');
    expect(sql).toBe(
      `CREATE TYPE "CorrectionMode" AS ENUM ('fluency_first', 'balanced', 'accuracy_first'); ` +
        `ALTER TABLE "profiles" ADD COLUMN "correction_mode" "CorrectionMode" NOT NULL DEFAULT 'balanced';`,
    );
  });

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

  it('0009_pronunciation_sounds adds the sound map, removed with its learner', () => {
    const sql = read('prisma/migrations/0009_pronunciation_sounds/migration.sql');
    expect(sql).toContain('CREATE TABLE "pronunciation_sound_stats"');
    expect(sql).toContain('PRIMARY KEY ("user_id","phone")');
    expect(sql).toContain('REFERENCES "users"("id") ON DELETE CASCADE');
  });

  // T015 (feature 016): no default, so every learner counts as not asked yet.
  it('0008_memory_setting adds the nullable setting', () => {
    expect(statements(read('prisma/migrations/0008_memory_setting/migration.sql'))).toEqual([
      'ALTER TABLE "profiles" ADD COLUMN "memory_enabled" BOOLEAN',
    ]);
  });

  // T002 (feature 015): the outbox that carries `user.deleted` out of the deleting transaction.
  it('0007_outbox_events adds outbox_events with its pending index and no link to users', () => {
    const sql = read('prisma/migrations/0007_outbox_events/migration.sql');
    expect(sql).toContain('CREATE TABLE "outbox_events"');
    expect(sql).toContain('CONSTRAINT "outbox_events_pkey" PRIMARY KEY ("event_id")');
    expect(sql).toContain('CREATE INDEX "outbox_events_published_at_created_at_idx"');
    // The event must outlive the deleted learner, so there is no foreign key to `users`.
    expect(sql).not.toContain('FOREIGN KEY');
  });
});

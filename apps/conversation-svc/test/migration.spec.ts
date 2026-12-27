import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// T010 (feature 003): the committed migrations are exactly what the schema produces, so `migrate deploy`
// builds the tables of data-model.md. Needs no database (`migrate diff --from-empty`).

const root = join(__dirname, '..');
const prismaCli = require.resolve('prisma/build/index.js');
const normalise = (sql: string) => sql.replace(/\r\n/g, '\n').trim();
const migration = (name: string) =>
  readFileSync(join(root, `prisma/migrations/${name}/migration.sql`), 'utf8');
/** SQL statements without comment lines, in order, each ending with `;`. */
const statements = (sql: string) =>
  normalise(sql)
    .split('\n')
    .filter((line) => !line.trim().startsWith('--'))
    .join('\n')
    .split(/;\s*(?:\n|$)/)
    .map((statement) => statement.trim())
    .filter(Boolean)
    .map((statement) => `${statement};`);

// T009 (feature 004): 0002_voice adds the three voice columns of Message; 0001 stays as it was.
const VOICE_COLUMNS = ['"audio_key" TEXT', '"audio_duration_ms" INTEGER', '"words" JSONB'];
// T007 (feature 005): 0003_topics adds the topic columns of Session, three tables, two enums.
const TOPIC_COLUMNS = ['"topic_id" UUID', '"topic_snapshot" JSONB'];
/** Statements of the topic tables and enums (not the `topic` value of ConversationMode). */
const TOPIC_STATEMENT =
  /"(?:topics|topic_generations|target_word_uses)"|"Topic(?:Kind|Category)"|"sessions_topic_id_fkey"/;
// T008 (feature 012): 0004_corrections adds the mistakes table and its three enums.
const MISTAKE_STATEMENT =
  /"mistakes"|"(?:CorrectionMode|MistakeKind|MistakeCategory)"|"mistakes_(?:session|message)_id_/;
// T006 (feature 006): 0005_videos adds one column to Message and the message_videos table.
const VIDEO_COLUMNS = ['"video_offer_topic" VARCHAR(120)'];
const VIDEO_STATEMENT = /"message_videos"/;
// T018 (feature 007): 0006_images adds one column to Session, one to Message and the message_images table.
const IMAGE_COLUMNS = ['"image_theme" VARCHAR(24)', '"image_step" SMALLINT'];
const IMAGE_STATEMENT = /"message_images"/;
// FB-01 (feature 010): 0007_session_reports adds SessionReportStatus enum and session_reports table.
const REPORT_STATEMENT = /"session_reports"|"SessionReportStatus"/;
// Feature 010 report v2: 0008_report_v2 adds three columns to session_reports.
const REPORT_V2_COLUMNS = [
  '"good_phrases" JSONB NOT NULL DEFAULT \'[]\'',
  '"review_items" JSONB NOT NULL DEFAULT \'[]\'',
  '"practice_minutes" INTEGER NOT NULL DEFAULT 0',
];
// Feature 010 unavailable and retry: 0009_report_unavailable adds a status value and two columns.
const REPORT_RETRY_COLUMNS = [
  '"retry_count" SMALLINT NOT NULL DEFAULT 0',
  '"failure_kind" VARCHAR(24)',
];
// Feature 010 practice: 0010_report_practice adds two nullable JSON columns.
const REPORT_PRACTICE_COLUMNS = ['"practice" JSONB', '"goal_results" JSONB'];
// Feature 010 converge (T076): 0011_report_analysed_recent_only adds the truncation flag column.
const REPORT_RECENT_ONLY_COLUMNS = ['"analysed_recent_only" BOOLEAN NOT NULL DEFAULT false'];
// Feature 009: 0012_session_plan adds the six plan columns of Session.
const PLAN_COLUMNS = [
  '"length_min" SMALLINT',
  '"partner_role" VARCHAR(16)',
  '"mc_stage" VARCHAR(12)',
  '"mc_stage_turns" SMALLINT NOT NULL DEFAULT 0',
  '"mc_stage_started_at" TIMESTAMPTZ(3)',
  '"warmup_skipped" BOOLEAN NOT NULL DEFAULT false',
];
// Feature 014: 0013_weakness_focus adds one nullable jsonb column on Session.
const WEAKNESS_FOCUS_COLUMNS = ['"weakness_focus" JSONB'];
// T016 (feature 016): 0014_learner_memory adds the memories table, one column of Session, two of Mistake.
const MEMORY_COLUMNS = [
  '"memories_made_at" TIMESTAMPTZ(3)',
  '"rule" VARCHAR(80)',
  '"similar_mistake_id" UUID',
];
const MEMORY_STATEMENT = /"memories"|"MemoryKind"|"mistakes_similar_mistake_id_fkey"/;
const WITH_UNAVAILABLE = `'pending', 'ready', 'short', 'unavailable'`;
const WITHOUT_UNAVAILABLE = `'pending', 'ready', 'short'`;
const EXTRA_TOPIC_CATEGORIES = ['travel', 'health', 'technology', 'culture', 'society'] as const;
const WITH_EXTRA_CATEGORIES = `'everyday', 'situations', 'work_study', 'travel', 'health', 'technology', 'culture', 'society'`;
const INITIAL_CATEGORIES = `'everyday', 'situations', 'work_study'`;
const isColumn = (line: string, columns: string[]) =>
  columns.some((column) => line.trim() === `${column},`);

/** The whole schema as one script from an empty database. */
function expectedScript(): string {
  return execFileSync(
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
}

describe('prisma/migrations (0001_init … 0016_session_length_20)', () => {
  let expected: string;
  beforeAll(() => {
    expected = expectedScript();
  }, 60_000);

  it('0001 is the schema without the voice and topic parts', () => {
    // 0001 is the schema of feature 003: the expected script without later columns and statements.
    const withoutLater = statements(
      normalise(expected)
        .split('\n')
        .filter(
          (line) =>
            !isColumn(line, VOICE_COLUMNS) &&
            !isColumn(line, TOPIC_COLUMNS) &&
            !isColumn(line, VIDEO_COLUMNS) &&
            !isColumn(line, IMAGE_COLUMNS) &&
            !isColumn(line, REPORT_V2_COLUMNS) &&
            !isColumn(line, REPORT_RETRY_COLUMNS) &&
            !isColumn(line, REPORT_PRACTICE_COLUMNS) &&
            !isColumn(line, REPORT_RECENT_ONLY_COLUMNS) &&
            !isColumn(line, PLAN_COLUMNS) &&
            !isColumn(line, [...WEAKNESS_FOCUS_COLUMNS, ...MEMORY_COLUMNS]),
        )
        .join('\n'),
    ).filter(
      (statement) =>
        !TOPIC_STATEMENT.test(statement) &&
        !MISTAKE_STATEMENT.test(statement) &&
        !VIDEO_STATEMENT.test(statement) &&
        !IMAGE_STATEMENT.test(statement) &&
        !REPORT_STATEMENT.test(statement) &&
        !MEMORY_STATEMENT.test(statement),
    );
    expect(statements(migration('0001_init'))).toEqual(withoutLater);
  });

  it('0002 adds exactly the voice columns, as the schema defines them', () => {
    const statements = migration('0002_voice')
      .split('\n')
      .filter((line) => !line.trim().startsWith('--') && line.trim() !== '')
      .join(' ');
    expect(statements).toBe(
      `ALTER TABLE "messages" ADD COLUMN ${VOICE_COLUMNS.join(', ADD COLUMN ')};`,
    );
    for (const column of VOICE_COLUMNS) expect(normalise(expected)).toContain(`${column},`);
  });

  it('0003 adds exactly the topic statements of the schema, plus its check rules', () => {
    const [header, ...rest] = migration('0003_topics').split('-- Rules Prisma cannot express');
    const generated = statements(header ?? '');
    const addColumns = generated.filter((statement) =>
      statement.startsWith('ALTER TABLE "sessions" ADD COLUMN'),
    );
    expect(addColumns).toHaveLength(1);
    expect(addColumns[0]?.replace(/\s+/g, ' ')).toBe(
      `ALTER TABLE "sessions" ADD COLUMN ${TOPIC_COLUMNS.join(', ADD COLUMN ')};`.replace(
        /\s+/g,
        ' ',
      ),
    );
    const schemaTopicStatements = statements(
      normalise(expected).replace(WITH_EXTRA_CATEGORIES, INITIAL_CATEGORIES),
    ).filter((statement) => TOPIC_STATEMENT.test(statement));
    const migrationStatements = generated.filter((statement) => !addColumns.includes(statement));
    expect([...migrationStatements].sort()).toEqual([...schemaTopicStatements].sort());
    for (const column of TOPIC_COLUMNS) expect(normalise(expected)).toContain(`${column},`);

    const checks = rest.join('');
    for (const name of [
      'topics_kind_owner_check',
      'topics_level_check',
      'topics_title_length_check',
      'topics_summary_vi_length_check',
      'topics_request_length_check',
      'sessions_topic_snapshot_check',
    ]) {
      expect(checks).toContain(`ADD CONSTRAINT "${name}" CHECK`);
    }
  });

  it('0013 adds sessions.weakness_focus and its check constraint', () => {
    const [header, ...rest] = migration('0013_weakness_focus').split('-- Enforce null');
    const script = (header ?? '')
      .split('\n')
      .filter((line) => !line.trim().startsWith('--') && line.trim() !== '')
      .join(' ')
      .replace(/\s+/g, ' ');
    expect(script).toBe(`ALTER TABLE "sessions" ADD COLUMN ${WEAKNESS_FOCUS_COLUMNS[0]};`);
    expect(normalise(expected)).toContain(`${WEAKNESS_FOCUS_COLUMNS[0]},`);
    expect(rest.join('')).toContain('ADD CONSTRAINT "sessions_weakness_focus_check" CHECK');
  });

  it('0004 adds exactly the mistake statements of the schema, plus its check rules', () => {
    const [header, ...rest] = migration('0004_corrections').split('-- Rules Prisma cannot express');
    const withoutLater = normalise(expected)
      .split('\n')
      .filter((line) => !isColumn(line, MEMORY_COLUMNS))
      .join('\n');
    const schemaStatements = statements(withoutLater).filter(
      (statement) => MISTAKE_STATEMENT.test(statement) && !MEMORY_STATEMENT.test(statement),
    );
    expect([...statements(header ?? '')].sort()).toEqual([...schemaStatements].sort());
    const checks = rest.join('');
    for (const name of [
      'mistakes_position_check',
      'mistakes_wrong_length_check',
      'mistakes_corrected_length_check',
      'mistakes_natural_length_check',
      'mistakes_explanation_vi_length_check',
    ]) {
      expect(checks).toContain(`ADD CONSTRAINT "${name}" CHECK`);
    }
    // A learner's mistakes go with the session or the message.
    expect(migration('0004_corrections')).toContain(
      '"mistakes_session_id_fkey" FOREIGN KEY ("session_id") REFERENCES "sessions"("id") ON DELETE CASCADE',
    );
    expect(migration('0004_corrections')).toContain(
      '"mistakes_message_id_fkey" FOREIGN KEY ("message_id") REFERENCES "messages"("id") ON DELETE CASCADE',
    );
    expect(migration('0004_corrections')).toContain(
      'CREATE UNIQUE INDEX "mistakes_message_id_position_key"',
    );
  });

  it('0005 adds the offer column and exactly the video table statements of the schema, plus its check rules', () => {
    const [header, ...rest] = migration('0005_videos').split('-- Rules Prisma cannot express');
    const generated = statements(header ?? '');
    const addColumn = generated.filter((statement) =>
      statement.startsWith('ALTER TABLE "messages"'),
    );
    expect(addColumn.map((statement) => statement.replace(/\s+/g, ' '))).toEqual([
      `ALTER TABLE "messages" ADD COLUMN ${VIDEO_COLUMNS.join(', ADD COLUMN ')};`,
    ]);
    for (const column of VIDEO_COLUMNS) expect(normalise(expected)).toContain(`${column},`);
    const schemaStatements = statements(expected).filter((statement) =>
      VIDEO_STATEMENT.test(statement),
    );
    const tableStatements = generated.filter((statement) => !addColumn.includes(statement));
    expect([...tableStatements].sort()).toEqual([...schemaStatements].sort());
    const checks = rest.join('');
    for (const name of [
      'messages_video_offer_topic_check',
      'message_videos_position_check',
      'message_videos_video_id_check',
      'message_videos_duration_check',
      'message_videos_thumbnail_check',
    ]) {
      expect(checks).toContain(`ADD CONSTRAINT "${name}" CHECK`);
    }
    // Cards go with their message, and a message holds one card per position.
    expect(migration('0005_videos')).toContain(
      '"message_videos_message_id_fkey" FOREIGN KEY ("message_id") REFERENCES "messages"("id") ON DELETE CASCADE',
    );
    expect(migration('0005_videos')).toContain(
      'CREATE UNIQUE INDEX "message_videos_message_id_position_key"',
    );
  });

  it('0006 adds the theme and step columns and exactly the image table statements of the schema, plus its check rules', () => {
    const [header, ...rest] = migration('0006_images').split('-- Rules Prisma cannot express');
    const generated = statements(header ?? '');
    const addColumns = generated.filter(
      (statement) =>
        statement.startsWith('ALTER TABLE "sessions"') ||
        statement.startsWith('ALTER TABLE "messages"'),
    );
    expect(addColumns.map((statement) => statement.replace(/\s+/g, ' '))).toEqual([
      'ALTER TABLE "sessions" ADD COLUMN "image_theme" VARCHAR(24);',
      'ALTER TABLE "messages" ADD COLUMN "image_step" SMALLINT;',
    ]);
    for (const column of IMAGE_COLUMNS) expect(normalise(expected)).toContain(`${column},`);
    const schemaStatements = statements(expected).filter((statement) =>
      IMAGE_STATEMENT.test(statement),
    );
    const tableStatements = generated.filter((statement) => !addColumns.includes(statement));
    expect([...tableStatements].sort()).toEqual([...schemaStatements].sort());
    const checks = rest.join('');
    for (const name of [
      'sessions_image_theme_check',
      'messages_image_step_check',
      'message_images_position_check',
      'message_images_kind_check',
      'message_images_provider_check',
      'message_images_provider_image_id_check',
      'message_images_url_check',
      'message_images_thumb_url_check',
      'message_images_size_check',
      'message_images_report_url_check',
      'message_images_kind_columns_check',
    ]) {
      expect(checks).toContain(`ADD CONSTRAINT "${name}" CHECK`);
    }
    // Pictures go with their message, and a message holds one picture per position.
    expect(migration('0006_images')).toContain(
      '"message_images_message_id_fkey" FOREIGN KEY ("message_id") REFERENCES "messages"("id") ON DELETE CASCADE',
    );
    expect(migration('0006_images')).toContain(
      'CREATE UNIQUE INDEX "message_images_message_id_position_key"',
    );
  });

  it('0007 adds exactly the session_reports statements of the schema, plus its check rules', () => {
    const [header, ...rest] = migration('0007_session_reports').split(
      '-- Rules Prisma cannot express',
    );
    const withoutV2 = statements(
      normalise(expected)
        .replace(WITH_UNAVAILABLE, WITHOUT_UNAVAILABLE)
        .split('\n')
        .filter(
          (line) =>
            !isColumn(line, [
              ...REPORT_V2_COLUMNS,
              ...REPORT_RETRY_COLUMNS,
              ...REPORT_PRACTICE_COLUMNS,
              ...REPORT_RECENT_ONLY_COLUMNS,
            ]),
        )
        .join('\n'),
    ).filter((statement) => REPORT_STATEMENT.test(statement));
    expect([...statements(header ?? '')].sort()).toEqual([...withoutV2].sort());
    const checks = rest.join('');
    for (const name of [
      'session_reports_words_per_minute_check',
      'session_reports_filler_count_check',
      'session_reports_avg_turn_words_check',
      'session_reports_avg_pronunciation_score_check',
    ]) {
      expect(checks).toContain(`ADD CONSTRAINT "${name}" CHECK`);
    }
    expect(migration('0007_session_reports')).toContain(
      '"session_reports_session_id_fkey" FOREIGN KEY ("session_id") REFERENCES "sessions"("id") ON DELETE CASCADE',
    );
    expect(migration('0007_session_reports')).toContain(
      'CREATE UNIQUE INDEX "session_reports_session_id_key"',
    );
  });

  it('0008 adds exactly the report v2 columns, plus its check rules', () => {
    const [header, ...rest] = migration('0008_report_v2').split('-- Rules Prisma cannot express');
    const script = (header ?? '')
      .split('\n')
      .filter((line) => !line.trim().startsWith('--') && line.trim() !== '')
      .join(' ')
      .replace(/\s+/g, ' ');
    expect(script).toBe(
      `ALTER TABLE "session_reports" ADD COLUMN ${REPORT_V2_COLUMNS.join(', ADD COLUMN ')};`,
    );
    for (const column of REPORT_V2_COLUMNS) expect(normalise(expected)).toContain(`${column},`);
    const checks = rest.join('');
    for (const name of [
      'session_reports_good_phrases_check',
      'session_reports_review_items_check',
      'session_reports_practice_minutes_check',
    ]) {
      expect(checks).toContain(`ADD CONSTRAINT "${name}" CHECK`);
    }
  });

  it('0013 adds sessions.weakness_focus and its check constraint', () => {
    const [header, ...rest] = migration('0013_weakness_focus').split('-- Enforce null');
    const script = (header ?? '')
      .split('\n')
      .filter((line) => !line.trim().startsWith('--') && line.trim() !== '')
      .join(' ')
      .replace(/\s+/g, ' ');
    expect(script).toBe(`ALTER TABLE "sessions" ADD COLUMN ${WEAKNESS_FOCUS_COLUMNS[0]};`);
    expect(normalise(expected)).toContain(`${WEAKNESS_FOCUS_COLUMNS[0]},`);
    expect(rest.join('')).toContain('ADD CONSTRAINT "sessions_weakness_focus_check" CHECK');
  });

  it('0014 adds pgvector, the memory columns and exactly the memory statements of the schema', () => {
    const generated = statements(migration('0014_learner_memory'));
    const others = generated.filter((statement) => !MEMORY_STATEMENT.test(statement));
    expect(others.map((statement) => statement.replace(/\s+/g, ' '))).toEqual([
      'CREATE EXTENSION IF NOT EXISTS vector;',
      `ALTER TABLE "sessions" ADD COLUMN ${MEMORY_COLUMNS[0]};`,
      `ALTER TABLE "mistakes" ADD COLUMN ${MEMORY_COLUMNS.slice(1).join(', ADD COLUMN ')};`,
    ]);
    for (const column of MEMORY_COLUMNS) expect(normalise(expected)).toContain(`${column},`);
    const memoryStatements = (all: string[]) => all.filter((s) => MEMORY_STATEMENT.test(s)).sort();
    expect(memoryStatements(generated)).toEqual(memoryStatements(statements(expected)));
    // Memories go with their session or message; losing an earlier mistake only removes the link.
    const sql = migration('0014_learner_memory');
    expect(sql.match(/"memories_\w+_fkey".* ON DELETE CASCADE/g)).toHaveLength(2);
    expect(sql).toMatch(/"mistakes_similar_mistake_id_fkey".* ON DELETE SET NULL/);
  });

  it('0015 adds the five new topic categories to TopicCategory', () => {
    expect(statements(migration('0015_topic_categories'))).toEqual(
      EXTRA_TOPIC_CATEGORIES.map((value) => `ALTER TYPE "TopicCategory" ADD VALUE '${value}';`),
    );
    expect(normalise(expected)).toContain(WITH_EXTRA_CATEGORIES);
  });

  it('0016 lets a session last 20 minutes too', () => {
    expect(migration('0016_session_length_20')).toContain('"length_min" IN (5, 10, 15, 20)');
  });

  it('0010 adds the practice and goal result columns, plus its check rules', () => {
    const [header, ...rest] = migration('0010_report_practice').split(
      '-- Rules Prisma cannot express',
    );
    expect(statements(header ?? '').map((statement) => statement.replace(/\s+/g, ' '))).toEqual([
      `ALTER TABLE "session_reports" ADD COLUMN ${REPORT_PRACTICE_COLUMNS.join(', ADD COLUMN ')};`,
    ]);
    for (const column of REPORT_PRACTICE_COLUMNS) {
      expect(normalise(expected)).toContain(`${column},`);
    }
    const checks = rest.join('');
    for (const name of ['session_reports_practice_check', 'session_reports_goal_results_check']) {
      expect(checks).toContain(`ADD CONSTRAINT "${name}" CHECK`);
    }
    expect(checks).toContain('<= 5');
    expect(checks).toContain('<= 4');
  });

  it('0009 adds the unavailable status and the retry columns, plus its check rules', () => {
    const [header, ...rest] = migration('0009_report_unavailable').split(
      '-- Rules Prisma cannot express',
    );
    expect(statements(header ?? '').map((statement) => statement.replace(/\s+/g, ' '))).toEqual([
      `ALTER TYPE "SessionReportStatus" ADD VALUE 'unavailable';`,
      `ALTER TABLE "session_reports" ADD COLUMN ${REPORT_RETRY_COLUMNS.join(', ADD COLUMN ')};`,
    ]);
    expect(normalise(expected)).toContain(WITH_UNAVAILABLE);
    for (const column of REPORT_RETRY_COLUMNS) expect(normalise(expected)).toContain(`${column},`);
    const checks = rest.join('');
    for (const name of [
      'session_reports_retry_count_check',
      'session_reports_unavailable_failure_kind_check',
    ]) {
      expect(checks).toContain(`ADD CONSTRAINT "${name}" CHECK`);
    }
    // A value added in this migration cannot be used by it, so the rule compares the status as text.
    expect(checks).toContain(`"status"::text <> 'unavailable'`);
  });

  it('0011 adds the analysed_recent_only column with default false', () => {
    const script = migration('0011_report_analysed_recent_only')
      .split('\n')
      .filter((line) => !line.trim().startsWith('--') && line.trim() !== '')
      .join(' ')
      .replace(/\s+/g, ' ');
    expect(script).toBe(
      `ALTER TABLE "session_reports" ADD COLUMN ${REPORT_RECENT_ONLY_COLUMNS[0]};`,
    );
    expect(normalise(expected)).toContain(`${REPORT_RECENT_ONLY_COLUMNS[0]},`);
  });

  it('0012 adds exactly the plan columns of the schema, plus its check rules', () => {
    const [header, ...rest] = migration('0012_session_plan').split(
      '-- Rules Prisma cannot express',
    );
    const script = (header ?? '')
      .split('\n')
      .filter((line) => !line.trim().startsWith('--') && line.trim() !== '')
      .join(' ')
      .replace(/\s+/g, ' ');
    expect(script).toBe(`ALTER TABLE "sessions" ADD COLUMN ${PLAN_COLUMNS.join(', ADD COLUMN ')};`);
    for (const column of PLAN_COLUMNS) expect(normalise(expected)).toContain(`${column},`);
    const checks = rest.join('');
    for (const name of [
      'sessions_length_min_check',
      'sessions_partner_role_check',
      'sessions_mc_stage_check',
      'sessions_mc_stage_turns_check',
      'sessions_plan_all_or_none_check',
    ]) {
      expect(checks).toContain(`ADD CONSTRAINT "${name}" CHECK`);
    }
  });

  it('0013 adds sessions.weakness_focus and its check constraint', () => {
    const [header, ...rest] = migration('0013_weakness_focus').split('-- Enforce null');
    const script = (header ?? '')
      .split('\n')
      .filter((line) => !line.trim().startsWith('--') && line.trim() !== '')
      .join(' ')
      .replace(/\s+/g, ' ');
    expect(script).toBe(`ALTER TABLE "sessions" ADD COLUMN ${WEAKNESS_FOCUS_COLUMNS[0]};`);
    expect(normalise(expected)).toContain(`${WEAKNESS_FOCUS_COLUMNS[0]},`);
    expect(rest.join('')).toContain('ADD CONSTRAINT "sessions_weakness_focus_check" CHECK');
  });

  it('creates the tables of data-model.md with their indexes', () => {
    const initial = migration('0001_init');
    for (const table of ['sessions', 'messages', 'outbox_events']) {
      expect(initial).toContain(`CREATE TABLE "${table}"`);
    }
    // History pages newest first; messages ordered and unique per session.
    expect(initial).toContain('CREATE INDEX "sessions_user_id_started_at_idx"');
    expect(initial).toContain('CREATE UNIQUE INDEX "messages_session_id_seq_key"');
    expect(initial).toContain('ON DELETE CASCADE');

    const topics = migration('0003_topics');
    for (const table of ['topics', 'topic_generations', 'target_word_uses']) {
      expect(topics).toContain(`CREATE TABLE "${table}"`);
    }
    expect(topics).toContain('CREATE UNIQUE INDEX "topics_slug_key"');
    expect(topics).toContain(
      'CONSTRAINT "target_word_uses_pkey" PRIMARY KEY ("session_id","word")',
    );
    expect(topics).toContain('REFERENCES "topics"("id") ON DELETE SET NULL');
  });
});

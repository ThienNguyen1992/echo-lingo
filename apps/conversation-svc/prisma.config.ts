import { defineConfig } from 'prisma/config';

// Prisma CLI settings (Prisma 7). The URL is only needed by `migrate deploy`/`migrate dev`;
// `generate` and `migrate diff --from-empty` work without a database.
export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: { path: 'prisma/migrations' },
  datasource: { url: process.env['CONVERSATION_DB_URL'] ?? '' },
});

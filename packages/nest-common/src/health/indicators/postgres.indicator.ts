import { Pool } from 'pg';

import { DEPENDENCY_TIMEOUT_MS, missingSetting } from '../health-indicator';
import type { HealthIndicator } from '../health-indicator';

/** PostgreSQL is up when `SELECT 1` succeeds over a small dedicated pool (one connection). */
export function postgresIndicator(
  url: string | undefined,
  setting = 'DATABASE_URL',
): HealthIndicator {
  let pool: Pool | undefined;
  return {
    name: 'postgres',
    async check() {
      if (!url) throw missingSetting(setting);
      if (!pool) {
        pool = new Pool({
          connectionString: url,
          max: 1,
          connectionTimeoutMillis: DEPENDENCY_TIMEOUT_MS,
          idleTimeoutMillis: 30_000,
        });
        // An idle connection dropped by the server must not crash the process.
        pool.on('error', () => undefined);
      }
      await pool.query('SELECT 1');
    },
    async close() {
      await pool?.end();
      pool = undefined;
    },
  };
}

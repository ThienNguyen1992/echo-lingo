import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Reads `version` from `<dir>/package.json`. Services call it with `join(__dirname, '..')`, which
 * points at the app's package.json both from `src/` (tests) and `dist/` (runtime), so /health
 * reports the real version even when started with `node dist/main.js` (no npm env vars).
 */
export function readPackageVersion(dir: string): string {
  try {
    const pkg = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')) as {
      version?: unknown;
    };
    return typeof pkg.version === 'string' && pkg.version.length > 0 ? pkg.version : '0.0.0';
  } catch {
    return '0.0.0';
  }
}

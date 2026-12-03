import type { DependencyCheck, DependencyName } from '@echo-lingo/contracts';

/** Default time budget of one dependency check (the gateway waits 3 s for a whole /health). */
export const DEPENDENCY_TIMEOUT_MS = 2000;

/**
 * One dependency a service needs (data-model.md DependencyCheck). `check` resolves when the
 * dependency answers and rejects otherwise; `close` releases connections on shutdown.
 * Every dependency is required: one failing check makes the service `down`.
 */
export interface HealthIndicator {
  readonly name: DependencyName;
  check(): Promise<void>;
  close?(): Promise<void>;
}

/** Thrown by indicators whose connection setting is missing (fail-fast arrives in phase 6). */
export function missingSetting(setting: string): Error {
  return new Error(`${setting} is not set`);
}

const SYSTEM_CODE = /^E[A-Z0-9_]+$/;
const URL_CREDENTIALS = /([a-z][a-z0-9+.-]*:\/\/)[^\s/@]+@/gi;
const MAX_ERROR_LENGTH = 120;

function systemCode(error: unknown): string | undefined {
  for (let current = error, depth = 0; current && depth < 3; depth++) {
    const code = (current as { code?: unknown }).code;
    if (typeof code === 'string' && SYSTEM_CODE.test(code)) return code;
    current = (current as { cause?: unknown }).cause;
  }
  return undefined;
}

/**
 * Short, safe text for DependencyCheck.error: a system code (ECONNREFUSED, ENOTFOUND…) when there
 * is one, otherwise the message with credentials in URLs masked (constitution Principle VIII).
 */
export function describeError(error: unknown): string {
  const code = systemCode(error);
  if (code) return code;
  const message = error instanceof Error ? error.message : String(error);
  const safe = (message || (error as Error)?.name || 'error').replace(URL_CREDENTIALS, '$1***@');
  return safe.length > MAX_ERROR_LENGTH ? `${safe.slice(0, MAX_ERROR_LENGTH - 1)}…` : safe;
}

function withTimeout(promise: Promise<void>, timeoutMs: number): Promise<void> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => reject(new Error(`timed out after ${timeoutMs} ms`)), timeoutMs);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

/** Runs one indicator within its time budget and reports it as a DependencyCheck. */
export async function runIndicator(
  indicator: HealthIndicator,
  timeoutMs = DEPENDENCY_TIMEOUT_MS,
): Promise<DependencyCheck> {
  const started = performance.now();
  try {
    await withTimeout(indicator.check(), timeoutMs);
    return {
      name: indicator.name,
      status: 'up',
      latencyMs: Math.round(performance.now() - started),
    };
  } catch (error) {
    return {
      name: indicator.name,
      status: 'down',
      latencyMs: Math.round(performance.now() - started),
      error: describeError(error),
    };
  }
}

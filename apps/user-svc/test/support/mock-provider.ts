import { spawn } from 'node:child_process';
import type { ChildProcess } from 'node:child_process';
import { once } from 'node:events';
import { join } from 'node:path';
import { createInterface } from 'node:readline';

export interface MockProvider {
  issuer: string;
  /** Claims the provider adds to the next ID tokens (on top of iss/aud/exp/nonce). */
  setClaims(claims: Record<string, unknown>): Promise<void>;
  stop(): void;
}

/** Starts support/mock-oidc-provider.mjs in its own process (see why there). */
export async function startMockProvider(): Promise<MockProvider> {
  const child: ChildProcess = spawn(process.execPath, [join(__dirname, 'mock-oidc-provider.mjs')], {
    stdio: ['pipe', 'pipe', 'inherit'],
  });
  if (!child.stdout) throw new Error('no stdout from the mock provider');
  const lines = createInterface({ input: child.stdout });
  const [line] = (await once(lines, 'line')) as [string];
  const { issuer, control } = JSON.parse(line) as { issuer: string; control: string };
  return {
    issuer,
    async setClaims(claims) {
      const res = await fetch(`${control}/claims`, { method: 'PUT', body: JSON.stringify(claims) });
      if (res.status !== 204) throw new Error(`mock provider answered ${res.status}`);
    },
    stop: () => child.kill(),
  };
}

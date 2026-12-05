import { execFileSync } from 'node:child_process';
import { join } from 'node:path';

import { importPKCS8, importSPKI, jwtVerify, SignJWT } from 'jose';

/** Parses `KEY="…\n…"` lines the way docker compose and Node's .env loader do. */
function parseEnvLines(text: string): Record<string, string> {
  return Object.fromEntries(
    text
      .trim()
      .split(/\r?\n/)
      .map((line) => {
        const match = /^([A-Z_]+)="(.*)"$/.exec(line);
        if (!match) throw new Error(`not a KEY="value" line: ${line}`);
        return [match[1], (match[2] ?? '').replace(/\\n/g, '\n')];
      }),
  );
}

describe('npm run keys:jwt (T002)', () => {
  const output = execFileSync(
    process.execPath,
    [join(__dirname, '..', 'scripts', 'gen-jwt-keys.mjs')],
    {
      encoding: 'utf8',
    },
  );
  const env = parseEnvLines(output);

  it('prints exactly the two settings, one line each', () => {
    expect(Object.keys(env)).toEqual(['JWT_PRIVATE_KEY', 'JWT_PUBLIC_KEY']);
    expect(output.trim().split(/\r?\n/)).toHaveLength(2);
  });

  it('prints an Ed25519 pair that signs and verifies an EdDSA token', async () => {
    const privateKey = await importPKCS8(env.JWT_PRIVATE_KEY ?? '', 'EdDSA');
    const publicKey = await importSPKI(env.JWT_PUBLIC_KEY ?? '', 'EdDSA');
    const token = await new SignJWT({ onb: true })
      .setProtectedHeader({ alg: 'EdDSA' })
      .setSubject('7d0e8c1e-3d7b-4d7a-9a55-0c2b9a1f6b10')
      .setExpirationTime('15m')
      .sign(privateKey);
    const { payload } = await jwtVerify(token, publicKey);
    expect(payload).toMatchObject({ sub: '7d0e8c1e-3d7b-4d7a-9a55-0c2b9a1f6b10', onb: true });
  });

  it('prints a new pair every time', () => {
    const again = parseEnvLines(
      execFileSync(process.execPath, [join(__dirname, '..', 'scripts', 'gen-jwt-keys.mjs')], {
        encoding: 'utf8',
      }),
    );
    expect(again.JWT_PRIVATE_KEY).not.toBe(env.JWT_PRIVATE_KEY);
  });
});

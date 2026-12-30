// The scripts that talk to the running app delete the learners they sign up (test-accounts.mjs).
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { afterEach, beforeEach, describe, it } from 'node:test';

const MODULE = new URL('./test-accounts.mjs', import.meta.url).href;

describe('test accounts', () => {
  let gateway;
  let calls;
  let answers;

  beforeEach(async () => {
    calls = [];
    answers = [];
    gateway = createServer(async (req, res) => {
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      const token = req.headers.authorization?.replace('Bearer ', '');
      calls.push([req.method, req.url, token, JSON.parse(Buffer.concat(chunks).toString())]);
      const [status, body, headers] = answers.shift() ?? [204];
      res.writeHead(status, headers).end(body && JSON.stringify(body));
    });
    await once(gateway.listen(0, '127.0.0.1'), 'listening');
  });

  afterEach(() => gateway.close());

  async function run(code, env = {}) {
    const child = spawn(
      process.execPath,
      ['--input-type=module', '-e', `import * as t from '${MODULE}';\n${code}`],
      {
        env: {
          ...process.env,
          CI: '',
          GATEWAY_URL: `http://127.0.0.1:${gateway.address().port}`,
          ...env,
        },
      },
    );
    let output = '';
    for (const stream of [child.stdout, child.stderr])
      stream.on('data', (data) => (output += data));
    const [exitCode] = await once(child, 'close');
    return { exitCode, output };
  }

  const signUp = (email) => `t.deleteAtExit({ email: '${email}', password: 'pw', token: 'old' });`;

  it('deletes them when the script ends, keeping its exit code', async () => {
    const { exitCode } = await run(`${signUp('a@example.com')} process.exit(3);`);
    assert.equal(exitCode, 3);
    assert.deepEqual(calls, [['DELETE', '/api/users/me', 'old', { password: 'pw' }]]);
  });

  it('deletes them when the script crashes', async () => {
    const { exitCode } = await run(`${signUp('a@example.com')} throw new Error('no reply');`);
    assert.equal(exitCode, 1);
    assert.equal(calls.length, 1);
  });

  it('waits for the limit of the gateway and signs in again when the token is too old', async () => {
    answers = [[429, {}, { 'retry-after': '1' }], [401], [200, { accessToken: 'new' }], [204]];
    await run(signUp('a@example.com'));
    assert.deepEqual(
      calls.map(([method, path, token]) => [method, path, token]),
      [
        ['DELETE', '/api/users/me', 'old'],
        ['DELETE', '/api/users/me', 'old'],
        ['POST', '/api/auth/login', undefined],
        ['DELETE', '/api/users/me', 'new'],
      ],
    );
  });

  it('says how many are left when one cannot be deleted, and still deletes the others', async () => {
    answers = [[500], [204]];
    const { output } = await run(signUp('a@example.com') + signUp('b@example.com'));
    assert.equal(calls.length, 2);
    assert.match(output, /1 test account\(s\) are still there: delete answered 500/);
  });

  it('does not delete twice what the script has deleted itself', async () => {
    const account = "{ email: 'a@example.com', password: 'pw', token: 'old' }";
    await run(`${signUp('a@example.com')} await t.deleteAccount(${account});`);
    assert.equal(calls.length, 1);
  });

  it('leaves the stack of CI alone', async () => {
    await run(signUp('a@example.com'), { CI: 'true' });
    assert.deepEqual(calls, []);
  });
});

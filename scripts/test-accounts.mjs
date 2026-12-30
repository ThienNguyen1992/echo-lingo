// The learners that the measure, smoke and eval scripts sign up are deleted when the script ends, also after
// a failed check or Ctrl+C, so they do not pile up in the database of the running app.
import { spawnSync } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';

const GATEWAY = process.env.GATEWAY_URL ?? 'http://localhost:4000';
const ORIGIN = process.env.WEB_ORIGIN ?? 'http://localhost:3000';
// CI throws its stack away, and its smoke scripts share one limit of 5 deletions a minute.
const KEPT = process.env.CI || !['localhost', '127.0.0.1'].includes(new URL(GATEWAY).hostname);
// shortcut: the gateway deletes 5 accounts a minute, so about 10 go in this time and the rest are only
// counted; `measure-load.mjs` makes more, and asks for a stack of its own. Raise it if another script does.
const GIVE_UP_MS = 90_000;

/** email -> { email, password, token } */
const accounts = new Map();

/** Call it right after signing up; change `password` on the same object when the script changes it. */
export function deleteAtExit(account) {
  if (KEPT || !account.token) return;
  if (accounts.size === 0) {
    process.once('exit', deleteAll);
    process.once('SIGINT', () => process.exit(130));
  }
  accounts.set(account.email, account);
}

/** For a script that makes many learners: deletes one as soon as it is done with it. */
export async function deleteAccount(account) {
  const problem = await remove(account, Date.now() + GIVE_UP_MS);
  if (problem) throw new Error(`could not delete the test account: ${problem}`);
  accounts.delete(account.email);
}

/** An `exit` handler cannot wait for a request, so a child process sends them. */
function deleteAll() {
  if (accounts.size === 0) return;
  spawnSync(process.execPath, [import.meta.filename], {
    input: JSON.stringify([...accounts.values()]),
    stdio: ['pipe', 'inherit', 'inherit'],
  });
}

async function send(method, path, token, body, deadline) {
  for (;;) {
    const res = await fetch(new URL(path, GATEWAY), {
      method,
      headers: {
        origin: ORIGIN,
        'content-type': 'application/json',
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify(body),
    });
    const waitMs = Number(res.headers.get('retry-after') ?? 1) * 1000;
    if (res.status !== 429 || Date.now() + waitMs > deadline) return res;
    await sleep(waitMs);
  }
}

/** Answers what went wrong, or nothing when the account is gone. */
async function remove({ email, password, token }, deadline) {
  const erase = (bearer) => send('DELETE', '/api/users/me', bearer, { password }, deadline);
  let res = await erase(token);
  if (res.status === 401) {
    // The token is over 15 minutes old, or the script has deleted the account itself.
    const login = await send('POST', '/api/auth/login', undefined, { email, password }, deadline);
    if (login.status === 401) return undefined;
    if (login.status !== 200) return `sign-in answered ${login.status}`;
    res = await erase((await login.json()).accessToken);
  }
  return res.status === 204 ? undefined : `delete answered ${res.status}`;
}

if (process.argv[1] === import.meta.filename) {
  const chunks = [];
  for await (const chunk of process.stdin) chunks.push(chunk);
  const list = JSON.parse(Buffer.concat(chunks).toString());
  const deadline = Date.now() + GIVE_UP_MS;
  console.log(`deleting ${list.length} test account(s), at most 5 a minute…`);
  const problems = [];
  for (const account of list) {
    const problem = await remove(account, deadline).catch((error) => error.message);
    if (problem) problems.push(problem);
  }
  if (problems.length) {
    console.error(`${problems.length} test account(s) are still there: ${problems.at(-1)}`);
  }
}

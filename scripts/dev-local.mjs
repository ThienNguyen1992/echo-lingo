import { spawn, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';

const ROOT_DIR = process.cwd();
const IS_WIN = process.platform === 'win32';

const COLORS = ['\x1b[36m', '\x1b[33m', '\x1b[32m', '\x1b[35m', '\x1b[34m', '\x1b[96m'];
const RESET = '\x1b[0m';

/** Run npm via `cmd.exe /d /s /c` on Windows to avoid Node DEP0190 (`shell: true` with args). */
function npmCommand(args) {
  return IS_WIN
    ? { cmd: 'cmd.exe', args: ['/d', '/s', '/c', 'npm.cmd', ...args] }
    : { cmd: 'npm', args };
}

/** Resolve the Python uvicorn executable from `.venv` when present, falling back to PATH. */
function resolveUvicorn() {
  const venvBin = IS_WIN
    ? path.join(ROOT_DIR, '.venv', 'Scripts', 'uvicorn.exe')
    : path.join(ROOT_DIR, '.venv', 'bin', 'uvicorn');
  return existsSync(venvBin) ? venvBin : 'uvicorn';
}

/** Build shared TS packages once so NestJS watchers always start with fresh `dist/` files. */
function buildSharedPackages() {
  console.log('Building @echo-lingo/contracts and @echo-lingo/nest-common...');
  const { cmd, args } = npmCommand([
    'run',
    'build',
    '--workspace=@echo-lingo/contracts',
    '--workspace=@echo-lingo/nest-common',
  ]);
  const res = spawnSync(cmd, args, { cwd: ROOT_DIR, stdio: 'inherit' });
  if (res.status !== 0) {
    process.exit(res.status ?? 1);
  }
}

/** Database, Redis, RabbitMQ and MinIO run in WSL on Windows; without them the APIs never come up. */
function startInfra() {
  if (!IS_WIN) return;
  const res = spawnSync(process.execPath, ['scripts/infra.mjs', 'up'], {
    cwd: ROOT_DIR,
    stdio: 'inherit',
  });
  if (res.status !== 0) {
    console.warn('The infrastructure in WSL did not start; starting the apps anyway.');
  }
}

/** WSL shuts down, and the infrastructure with it, when no session is open: hold one. */
function wslKeepAlive() {
  if (!IS_WIN) return [];
  const distro = process.env.WSL_DISTRO ?? 'Ubuntu';
  return [{ name: 'wsl', cmd: 'wsl', args: ['-d', distro, '-e', 'sleep', 'infinity'] }];
}

function getServices() {
  const uvicorn = resolveUvicorn();
  const nodeApps = ['web', 'api-gateway', 'user-svc', 'conversation-svc', 'media-svc'];
  const tsPackages = ['@echo-lingo/contracts', '@echo-lingo/nest-common'];

  return [
    ...tsPackages.map((pkg) => ({
      name: pkg.replace('@echo-lingo/', ''),
      ...npmCommand(['run', 'dev', `--workspace=${pkg}`]),
    })),
    ...nodeApps.map((app) => ({
      name: app,
      ...npmCommand(['run', 'dev', `--workspace=${app}`]),
    })),
    {
      name: 'speech-svc',
      cmd: uvicorn,
      args: [
        'speech_svc.main:create_app',
        '--factory',
        '--reload',
        '--reload-dir',
        'apps/speech-svc/src',
        '--reload-dir',
        'packages/py-common/src',
        '--port',
        '8001',
        '--no-access-log',
      ],
    },
    {
      name: 'pronunciation-svc',
      cmd: uvicorn,
      args: [
        'pronunciation_svc.main:create_app',
        '--factory',
        '--reload',
        '--reload-dir',
        'apps/pronunciation-svc/src',
        '--reload-dir',
        'packages/py-common/src',
        '--port',
        '8002',
        '--no-access-log',
      ],
    },
    ...wslKeepAlive(),
  ];
}

function pipePrefixed(stream, prefix, target) {
  if (!stream) return;
  const rl = readline.createInterface({ input: stream, crlfDelay: Infinity });
  rl.on('line', (line) => {
    target.write(`${prefix} ${line}\n`);
  });
}

function terminateTree(child) {
  if (!child.pid || child.killed) return;
  if (IS_WIN) {
    spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
    return;
  }
  child.kill('SIGTERM');
}

function loadLocalEnv() {
  const envPath = path.join(ROOT_DIR, '.env');
  if (existsSync(envPath) && typeof process.loadEnvFile === 'function') {
    process.loadEnvFile(envPath);
  }
}

function main() {
  loadLocalEnv();
  buildSharedPackages();
  startInfra();

  const children = [];
  let shuttingDown = false;

  const shutdown = (code = 0) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log('\nStopping all dev watchers...');
    for (const child of children) terminateTree(child);
    process.exit(code);
  };

  process.on('SIGINT', () => shutdown(0));
  process.on('SIGTERM', () => shutdown(0));

  getServices().forEach((svc, index) => {
    const color = COLORS[index % COLORS.length];
    const prefix = `${color}[${svc.name}]${RESET}`;
    const child = spawn(svc.cmd, svc.args, {
      cwd: ROOT_DIR,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    children.push(child);
    pipePrefixed(child.stdout, prefix, process.stdout);
    pipePrefixed(child.stderr, prefix, process.stderr);
    child.on('exit', (code) => {
      if (!shuttingDown && code && code !== 0) {
        console.error(`${prefix} exited with code ${code}`);
      }
    });
  });
}

main();

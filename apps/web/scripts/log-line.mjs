// Turns one line printed by `next start` into a data-model.md LogRecord (FR-007), so the web
// container logs JSON like every other component.
// eslint-disable-next-line no-control-regex
const ANSI = /\u001b\[[0-9;]*m/g;

export function toLogRecord(line, stream, now = new Date()) {
  const msg = line.replace(ANSI, '').trim();
  if (!msg) return undefined;
  const level = stream === 'stderr' ? (/warn/i.test(msg) ? 'warn' : 'error') : 'info';
  return { time: now.toISOString(), level, service: 'web', msg };
}

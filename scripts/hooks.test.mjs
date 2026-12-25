// T104 (US6, FR-016): the project's git hooks, installed in a throw-away repository, reject a
// staged secret (secretlint via lint-staged) and a commit message that is not Conventional
// Commits (commitlint). Run with `npm run test:scripts`.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  chmodSync,
  cpSync,
  mkdtempSync,
  readdirSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';

const ROOT = path.resolve(import.meta.dirname, '..');
let repo;

function git(...args) {
  return spawnSync('git', args, { cwd: repo, encoding: 'utf8' });
}

function commit(file, content, message) {
  writeFileSync(path.join(repo, file), content);
  git('add', file);
  const result = git('commit', '-m', message);
  return { status: result.status, output: `${result.stdout}${result.stderr}` };
}

before(() => {
  repo = mkdtempSync(path.join(tmpdir(), 'echo-lingo-hooks-'));
  const files = ['package.json', '.gitignore', 'commitlint.config.mjs', '.secretlintrc.json'];
  for (const file of files) {
    cpSync(path.join(ROOT, file), path.join(repo, file));
  }
  cpSync(path.join(ROOT, '.husky'), path.join(repo, '.husky'), { recursive: true });
  for (const hook of readdirSync(path.join(repo, '.husky'))) {
    if (!hook.startsWith('_')) chmodSync(path.join(repo, '.husky', hook), 0o755);
  }
  for (const wrapper of readdirSync(path.join(repo, '.husky', '_'))) {
    chmodSync(path.join(repo, '.husky', '_', wrapper), 0o755);
  }
  // Hooks run the project's own tools: link its node_modules ('junction' works on Windows).
  symlinkSync(path.join(ROOT, 'node_modules'), path.join(repo, 'node_modules'), 'junction');
  git('init', '-q', '-b', 'main');
  git('config', 'user.name', 'Hook Test');
  git('config', 'user.email', 'hooks@example.invalid');
  git('config', 'commit.gpgsign', 'false');
  // Same layout as `husky` (run by npm's prepare script): wrappers in .husky/_ call our hooks.
  git('config', 'core.hooksPath', '.husky/_');
});

after(() => {
  rmSync(repo, { recursive: true, force: true });
});

describe('project git hooks', () => {
  it('accept a clean file with a Conventional Commits message', () => {
    const result = commit('notes.txt', 'hello\n', 'docs(hooks): T104 add a harmless note');
    assert.equal(result.status, 0, result.output);
  });

  it('reject a staged file containing an API token (secretlint)', () => {
    // Built at run time so this test file itself contains no token-shaped string.
    const token = ['ghp', '_', 'A1b2C3d4E5f6G7h8I9j0K1l2M3n4O5p6Q7r8'].join('');
    const result = commit('config.txt', `GITHUB_TOKEN=${token}\n`, 'chore(config): T104 add token');
    assert.notEqual(result.status, 0, 'the commit should have been rejected');
    assert.match(result.output, /secretlint|GitHub|token/i);
    git('reset', '-q', 'HEAD', 'config.txt');
  });

  it('reject the commit message "bad message" (commitlint)', () => {
    const result = commit('other.txt', 'fine\n', 'bad message');
    assert.notEqual(result.status, 0, 'the commit should have been rejected');
    assert.match(result.output, /subject may not be empty|type may not be empty/);
  });

  it('accept the phase commit format used by this project', () => {
    const header =
      'feat(feature-01-platform-foundation-phase-08-user-story-6): T001-T109 quality gates in ci';
    const body = `Done:\n- [x] T104 ${'x'.repeat(110)}\n\nFiles changed:\n- A scripts/hooks.test.mjs`;
    const result = commit('third.txt', 'ok\n', `${header}\n\n${body}`);
    assert.equal(result.status, 0, result.output);
  });
});

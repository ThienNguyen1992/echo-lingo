import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  AFTER_DELETE_PATH,
  canConfirmDeletion,
  confirmationKindOf,
  DELETE_ACCOUNT_COPY,
  deleteErrorMessage,
  deleteRequestBody,
} from './deletion.ts';

const here = dirname(fileURLToPath(import.meta.url));

describe('account deletion rules (feature 015)', () => {
  it('stays free of imports for node --test', () => {
    const source = readFileSync(join(here, 'deletion.ts'), 'utf8');
    assert.equal(/^\s*import\s+/m.test(source), false);
  });

  it('asks for the password when the account has one, the e-mail otherwise', () => {
    assert.equal(confirmationKindOf(true), 'password');
    assert.equal(confirmationKindOf(false), 'email');
  });

  it('sends exactly one field: the password as typed, the e-mail trimmed', () => {
    assert.deepEqual(deleteRequestBody('password', '  mat khau  '), { password: '  mat khau  ' });
    assert.deepEqual(deleteRequestBody('email', '  lan@example.com '), {
      confirmEmail: 'lan@example.com',
    });
  });

  it('enables the button only for a filled field', () => {
    assert.equal(canConfirmDeletion('password', ''), false);
    assert.equal(canConfirmDeletion('password', ' '), true);
    assert.equal(canConfirmDeletion('email', '   '), false);
    assert.equal(canConfirmDeletion('email', 'a@b.vn'), true);
  });

  it('explains a wrong confirmation without naming which part was wrong', () => {
    const wrong = { status: 403, code: 'ACCOUNT_CONFIRMATION_INVALID' };
    assert.equal(deleteErrorMessage('password', wrong), DELETE_ACCOUNT_COPY.wrongPassword);
    assert.equal(deleteErrorMessage('email', wrong), DELETE_ACCOUNT_COPY.wrongEmail);
  });

  it('has a message for rate limit, no connection and anything else', () => {
    assert.equal(
      deleteErrorMessage('password', { status: 429, code: 'RATE_LIMITED' }),
      DELETE_ACCOUNT_COPY.rateLimited,
    );
    assert.equal(deleteErrorMessage('password', { status: 0 }), DELETE_ACCOUNT_COPY.unreachable);
    assert.equal(deleteErrorMessage('password', { status: 500 }), DELETE_ACCOUNT_COPY.generic);
    assert.equal(deleteErrorMessage('password', null), DELETE_ACCOUNT_COPY.generic);
  });

  it('sends the learner to the login page with the notice flag', () => {
    assert.equal(AFTER_DELETE_PATH, '/login?deleted=1');
  });
});

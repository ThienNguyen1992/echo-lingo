// T062/T063: the Google button URL and the callback page's reading of `result` / `error`.
// `npm test --workspace=web` (Node runs the TypeScript module directly; contracts must be built).
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { googleErrorMessage, googleStartUrl, parseGoogleCallback } from './google-sign-in.ts';

const API = 'http://localhost:4000';

describe('googleStartUrl', () => {
  it('points at the gateway start route and keeps a local returnTo', () => {
    assert.equal(
      googleStartUrl(API, '/talk?topic=travel'),
      'http://localhost:4000/api/auth/google/start?returnTo=%2Ftalk%3Ftopic%3Dtravel',
    );
    assert.equal(googleStartUrl(API, null), 'http://localhost:4000/api/auth/google/start');
  });

  it('drops a returnTo that leaves the site', () => {
    for (const bad of ['https://evil.example', '//evil.example', '/\\evil.example', 'talk']) {
      assert.equal(googleStartUrl(API, bad), 'http://localhost:4000/api/auth/google/start');
    }
  });
});

describe('parseGoogleCallback', () => {
  const parse = (query) => parseGoogleCallback(new URLSearchParams(query));

  it('reads each result and a local returnTo', () => {
    for (const result of ['signed_in', 'created', 'linked']) {
      assert.deepEqual(parse(`result=${result}&returnTo=%2Fhistory`), {
        kind: 'result',
        result,
        returnTo: '/history',
      });
    }
    assert.deepEqual(parse('result=created&returnTo=https%3A%2F%2Fevil.example'), {
      kind: 'result',
      result: 'created',
      returnTo: null,
    });
  });

  it('turns every error code into Vietnamese, and unknown input into a generic message', () => {
    assert.equal(parse('error=CANCELLED').message, 'Bạn đã huỷ đăng nhập bằng Google.');
    assert.match(parse('error=GOOGLE_IDENTITY_CONFLICT').message, /tài khoản Google khác/);
    assert.match(parse('error=GOOGLE_EMAIL_UNVERIFIED').message, /chưa được Google xác minh/);
    assert.match(parse('error=OIDC_STATE_INVALID').message, /hết hạn hoặc không hợp lệ/);
    assert.match(parse('error=GOOGLE_UNAVAILABLE').message, /chưa kết nối được tới Google/);
    for (const query of ['', 'result=hacked', 'error=INTERNAL_ERROR', 'error=x&result=created']) {
      assert.equal(parse(query).kind, 'error');
    }
    assert.equal(googleErrorMessage(undefined), googleErrorMessage('SOMETHING_NEW'));
  });
});

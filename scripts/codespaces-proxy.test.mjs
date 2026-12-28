import assert from 'node:assert/strict';
import { test } from 'node:test';

import { publicOrigin, upstreamOf } from './codespaces-proxy.mjs';

test('the API and the socket go to the gateway, everything else to the web client', () => {
  for (const url of ['/api/health', '/api?x=1', '/socket.io/?EIO=4'])
    assert.equal(upstreamOf(url).host, 'api-gateway', url);
  for (const url of ['/', '/auth/google', '/status', '/apidocs'])
    assert.equal(upstreamOf(url).host, 'web', url);
});

test('only a localhost Origin is replaced by the public address', () => {
  const url = 'https://name-8080.app.github.dev';
  assert.equal(publicOrigin('http://localhost:8080', url), url);
  assert.equal(publicOrigin('https://evil.example', url), 'https://evil.example');
  assert.equal(publicOrigin('http://localhost.evil.example', url), 'http://localhost.evil.example');
  assert.equal(publicOrigin('http://localhost:8080', undefined), 'http://localhost:8080');
});

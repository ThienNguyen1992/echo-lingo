// A mock OpenID provider for google.e2e-spec.ts, run as its own Node process: oauth2-mock-server
// checks objects with `isPlainObject`, which fails inside Jest's sandbox (objects from another
// realm). Prints one JSON line `{ issuer, control }` when ready.
//
// Control port: `PUT /claims` with a JSON body sets the claims added to the next ID tokens
// (sub, email, email_verified, name, or a wrong nonce/aud/exp/iss for the negative tests).

import { createServer } from 'node:http';

import { OAuth2Server } from 'oauth2-mock-server';

let claims = {};

const provider = new OAuth2Server();
await provider.issuer.keys.generate('RS256');
await provider.start(0, 'localhost');
provider.service.on('beforeTokenSigning', (token) => {
  Object.assign(token.payload, claims);
});

const control = createServer((req, res) => {
  if (req.method !== 'PUT' || req.url !== '/claims') {
    res.writeHead(404).end();
    return;
  }
  let body = '';
  req.on('data', (chunk) => (body += chunk));
  req.on('end', () => {
    claims = JSON.parse(body || '{}');
    res.writeHead(204).end();
  });
});
control.listen(0, '127.0.0.1', () => {
  const { port } = control.address();
  process.stdout.write(
    `${JSON.stringify({ issuer: provider.issuer.url, control: `http://127.0.0.1:${port}` })}\n`,
  );
});

// Ends with the test run (stdin closes when Jest kills or leaves the child).
process.stdin.on('end', () => process.exit(0));
process.stdin.resume();

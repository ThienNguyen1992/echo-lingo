#!/usr/bin/env node
// Prints a fresh Ed25519 key pair for the access tokens (research: EdDSA JWT), as two lines to
// paste into .env:  npm run keys:jwt --workspace=user-svc
//   JWT_PRIVATE_KEY — PKCS8 PEM, only user-svc (signs)
//   JWT_PUBLIC_KEY  — SPKI PEM, user-svc and api-gateway (verify)
// Each PEM is one line with "\n" escapes inside double quotes, which both docker compose and
// Node's .env loader turn back into line breaks. Never commit the output.
import { generateKeyPairSync } from 'node:crypto';

const { privateKey, publicKey } = generateKeyPairSync('ed25519', {
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  publicKeyEncoding: { type: 'spki', format: 'pem' },
});

const oneLine = (pem) => pem.trim().replace(/\r?\n/g, '\\n');
console.log(`JWT_PRIVATE_KEY="${oneLine(privateKey)}"`);
console.log(`JWT_PUBLIC_KEY="${oneLine(publicKey)}"`);

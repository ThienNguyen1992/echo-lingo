#!/usr/bin/env node
// Adds the keys of .env.example that are missing from .env, with values that work for
// `npm run dev:local` (ADR-0001). Existing keys are never changed and no value is printed.
//   npm run env:local
// Secrets are generated: the JWT key pair, OIDC_COOKIE_SECRET, TOPIC_DRAFT_SECRET, DEMO_PASSWORD.
// RABBITMQ_URL is built from RABBITMQ_USER / RABBITMQ_PASSWORD. Other keys take the .env.example
// value; Google keys stay placeholders until a real OAuth client is set (feature 002 US6).
import { generateKeyPairSync, randomBytes } from 'node:crypto';
import { appendFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';

const KEY_LINE = /^([A-Z][A-Z0-9_]*)=(.*)$/;

function parse(text) {
  const entries = new Map();
  for (const line of text.split(/\r?\n/)) {
    const match = KEY_LINE.exec(line);
    if (match) entries.set(match[1], match[2]);
  }
  return entries;
}

const example = parse(readFileSync('.env.example', 'utf8'));
if (!existsSync('.env')) writeFileSync('.env', '');
const current = parse(readFileSync('.env', 'utf8'));
const unquote = (value = '') => value.replace(/^"(.*)"$/, '$1');

const oneLine = (pem) => `"${pem.trim().replace(/\r?\n/g, '\\n')}"`;
const keys = generateKeyPairSync('ed25519', {
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  publicKeyEncoding: { type: 'spki', format: 'pem' },
});
const secret = (bytes) => randomBytes(bytes).toString('base64url');

const generated = {
  JWT_PRIVATE_KEY: () => oneLine(keys.privateKey),
  JWT_PUBLIC_KEY: () => oneLine(keys.publicKey),
  OIDC_COOKIE_SECRET: () => secret(36),
  TOPIC_DRAFT_SECRET: () => secret(36),
  DEMO_PASSWORD: () => secret(12),
  RABBITMQ_URL: () => {
    const user = unquote(current.get('RABBITMQ_USER')) || 'echo';
    const password = unquote(current.get('RABBITMQ_PASSWORD'));
    return password ? `amqp://${user}:${password}@localhost:5672` : example.get('RABBITMQ_URL');
  },
};

if (current.has('JWT_PRIVATE_KEY') !== current.has('JWT_PUBLIC_KEY')) {
  console.error('Only one of JWT_PRIVATE_KEY / JWT_PUBLIC_KEY is set: remove it and run again.');
  process.exit(1);
}

const added = [];
const lines = [];
for (const [key, value] of example) {
  if (current.has(key)) continue;
  // Optional keys without a value use their default: nothing to add.
  if (value === '' && !generated[key]) continue;
  lines.push(`${key}=${generated[key]?.() ?? value}`);
  added.push(key);
}

if (!added.length) {
  console.log('.env already has every key of .env.example.');
} else {
  const header = `\n# ---- added by npm run env:local (${new Date().toISOString().slice(0, 10)}) ----\n`;
  appendFileSync('.env', `${header}${lines.join('\n')}\n`);
  console.log(`Added to .env: ${added.join(', ')}`);
  const placeholders = added.filter((key) => /change-me/.test(lines[added.indexOf(key)]));
  if (placeholders.length)
    console.log(`Still placeholders (fine for now): ${placeholders.join(', ')}`);
}

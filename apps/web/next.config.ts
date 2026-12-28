import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';

import type { NextConfig } from 'next';

// Next loads this file at build *and* at start, and the runtime image has no src/: keep its
// imports next to it.
import { validateWebEnv } from './env.config';

// Next only reads apps/web/.env*: also load the repository's .env (used by every other
// component) when it exists, without overriding variables that are already set.
const rootEnv = resolve(process.cwd(), '..', '..', '.env');
if (existsSync(rootEnv)) process.loadEnvFile(rootEnv);

// FR-010: refuse to build or serve without a valid gateway URL.
validateWebEnv();

// The browser only ever talks to the api-gateway (NEXT_PUBLIC_API_URL, baked in at build time);
// internal services are not reachable from the host (FR-003).
const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // The Docker image ships only the server and what it uses; local builds keep `next start`.
  ...(process.env.NEXT_OUTPUT === 'standalone' && {
    output: 'standalone' as const,
    outputFileTracingRoot: join(process.cwd(), '..', '..'),
  }),
  // Feature 007: the two photo services' own image hosts, and nothing else.
  images: {
    remotePatterns: [
      { protocol: 'https', hostname: 'images.unsplash.com' },
      { protocol: 'https', hostname: 'images.pexels.com' },
    ],
  },
};

export default nextConfig;

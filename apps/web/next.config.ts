import type { NextConfig } from 'next';

// The browser only ever talks to the api-gateway (NEXT_PUBLIC_API_URL, baked in at build time);
// internal services are not reachable from the host (FR-003).
const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
};

export default nextConfig;

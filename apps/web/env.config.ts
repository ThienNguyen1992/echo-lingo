import { z } from 'zod';

/** Settings of the web client (contracts/routing-and-logging.md): only the gateway's URL. */
export const webEnvSchema = z.object({
  /** Where the browser sends API calls; inlined into the bundle at build time. */
  NEXT_PUBLIC_API_URL: z.url({ protocol: /^https?$/, error: 'must be an http(s) URL' }),
});
export type WebConfig = z.infer<typeof webEnvSchema>;

/**
 * FR-010 for the web client: called by next.config.ts, so `next build` / `next dev` stop at once
 * with the setting named (an empty value counts as not set; the value itself is never printed).
 */
export function validateWebEnv(env: Record<string, string | undefined> = process.env): WebConfig {
  const result = webEnvSchema.safeParse({
    NEXT_PUBLIC_API_URL: env.NEXT_PUBLIC_API_URL || undefined,
  });
  if (result.success) return result.data;
  const problems = result.error.issues.map((issue) => {
    const key = String(issue.path[0]);
    return `${key} ${env[key] ? issue.message : 'is required but not set'}`;
  });
  throw new Error(`Invalid configuration for web (see .env.example): ${problems.join(' · ')}`);
}

import type { ComponentName } from '@echo-lingo/contracts';

import type { GatewayConfig } from '../config/env.schema';

/** data-model.md Component, as held by the gateway (routing + health registry). */
export interface Component {
  name: ComponentName;
  kind: 'app' | 'service';
  /** FR-003: only web and api-gateway are reachable from the host. */
  public: boolean;
  /** Internal base URL (services only), from its setting. */
  baseUrl?: string;
  healthUrl?: string;
  /** Public gateway prefixes routed to this component (SD-27). */
  routePrefixes: string[];
}

/** One public prefix → upstream path on a service (contracts/routing-and-logging.md, SD-27). */
export interface ProxyRoute {
  prefix: string;
  service: ComponentName;
  /** Replaces `prefix`: `/api/auth/login` → `/auth/login`; `/api/media/videos` → `/videos`. */
  upstreamPath: string;
}

/**
 * SD-27: user-svc and conversation-svc keep the resource name (`/api` is stripped, matching
 * specs/002 auth-api.md); media, speech and pronunciation lose their whole prefix. Longer
 * prefixes first. Feature 001 registers every route; missing endpoints answer the service's 404.
 */
export const PROXY_ROUTES: readonly ProxyRoute[] = [
  { prefix: '/api/auth', service: 'user-svc', upstreamPath: '/auth' },
  { prefix: '/api/users', service: 'user-svc', upstreamPath: '/users' },
  { prefix: '/api/review', service: 'user-svc', upstreamPath: '/review' },
  { prefix: '/api/topics', service: 'conversation-svc', upstreamPath: '/topics' },
  { prefix: '/api/sessions', service: 'conversation-svc', upstreamPath: '/sessions' },
  { prefix: '/api/weaknesses', service: 'conversation-svc', upstreamPath: '/weaknesses' },
  { prefix: '/api/memories', service: 'conversation-svc', upstreamPath: '/memories' },
  { prefix: '/api/ai', service: 'conversation-svc', upstreamPath: '/ai' },
  { prefix: '/api/recordings', service: 'conversation-svc', upstreamPath: '/recordings' },
  { prefix: '/api/media', service: 'media-svc', upstreamPath: '' },
  { prefix: '/api/speech/tts', service: 'speech-svc', upstreamPath: '/tts' },
  { prefix: '/api/speech/voices', service: 'speech-svc', upstreamPath: '/voices' },
  { prefix: '/api/pronunciation', service: 'pronunciation-svc', upstreamPath: '' },
];

/** The settings holding each internal service's base URL (env.schema.ts). */
export type ServiceUrls = Pick<
  GatewayConfig,
  | 'USER_SVC_URL'
  | 'CONVERSATION_SVC_URL'
  | 'MEDIA_SVC_URL'
  | 'SPEECH_SVC_URL'
  | 'PRONUNCIATION_SVC_URL'
>;

const SERVICES: { name: ComponentName; setting: keyof ServiceUrls }[] = [
  { name: 'user-svc', setting: 'USER_SVC_URL' },
  { name: 'conversation-svc', setting: 'CONVERSATION_SVC_URL' },
  { name: 'media-svc', setting: 'MEDIA_SVC_URL' },
  { name: 'speech-svc', setting: 'SPEECH_SVC_URL' },
  { name: 'pronunciation-svc', setting: 'PRONUNCIATION_SVC_URL' },
];

/** The full component table, with the service URLs from the validated settings. */
export function buildRoutingTable(urls: ServiceUrls): Component[] {
  const prefixesOf = (name: ComponentName) =>
    PROXY_ROUTES.filter((route) => route.service === name).map((route) => route.prefix);
  return [
    { name: 'web', kind: 'app', public: true, routePrefixes: [] },
    { name: 'api-gateway', kind: 'service', public: true, routePrefixes: ['/api/health'] },
    ...SERVICES.map(({ name, setting }): Component => {
      const baseUrl = urls[setting];
      return {
        name,
        kind: 'service',
        public: false,
        baseUrl,
        healthUrl: new URL('/health', baseUrl).toString(),
        routePrefixes: prefixesOf(name),
      };
    }),
  ];
}

export interface RouteMatch {
  route: ProxyRoute;
  /** Path + query to request on the upstream service. */
  upstreamUrl: string;
}

/** Finds the route for a public URL (`/api/media/videos/search?q=x`), if any. */
export function matchRoute(url: string): RouteMatch | undefined {
  const queryStart = url.indexOf('?');
  const path = queryStart === -1 ? url : url.slice(0, queryStart);
  const query = queryStart === -1 ? '' : url.slice(queryStart);
  const route = PROXY_ROUTES.find((r) => path === r.prefix || path.startsWith(`${r.prefix}/`));
  if (!route) return undefined;
  const upstreamPath = `${route.upstreamPath}${path.slice(route.prefix.length)}` || '/';
  return { route, upstreamUrl: `${upstreamPath}${query}` };
}

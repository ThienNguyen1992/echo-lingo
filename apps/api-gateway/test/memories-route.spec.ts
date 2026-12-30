import { matchRoute } from '../src/routing/routes';

// T022 (feature 016): /api/memories (and the model calls of the status page) reaches conversation-svc; the token is checked for every route.
it.each([
  ['/api/memories', '/memories'],
  ['/api/memories/42', '/memories/42'],
  ['/api/ai/activity', '/ai/activity'],
])('%s goes to conversation-svc %s', (url, upstreamUrl) => {
  expect(matchRoute(url)).toMatchObject({ route: { service: 'conversation-svc' }, upstreamUrl });
});

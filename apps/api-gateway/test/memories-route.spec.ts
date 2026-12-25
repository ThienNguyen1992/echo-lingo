import { matchRoute } from '../src/routing/routes';

// T022 (feature 016): /api/memories reaches conversation-svc; the token is checked for every route.
it.each([
  ['/api/memories', '/memories'],
  ['/api/memories/42', '/memories/42'],
])('%s goes to conversation-svc %s', (url, upstreamUrl) => {
  expect(matchRoute(url)).toMatchObject({ route: { service: 'conversation-svc' }, upstreamUrl });
});

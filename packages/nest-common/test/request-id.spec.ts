import { REQUEST_ID_PATTERN } from '@echo-lingo/contracts';

import { resolveRequestId } from '../src/correlation/request-id';

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

// data-model.md RequestContext.requestId: ^[A-Za-z0-9-]{8,64}$, otherwise a new UUID v4.
describe('resolveRequestId', () => {
  it.each(['demo-trace-0001', 'ABCDEFGH', 'a'.repeat(64)])('keeps the valid id %s', (id) => {
    expect(resolveRequestId(id)).toBe(id);
  });

  it.each([
    ['missing', undefined],
    ['empty', ''],
    ['too short', 'abc1234'],
    ['too long', 'a'.repeat(65)],
    ['with spaces', 'bad id!'],
    ['with injection characters', 'abc\r\nset-cookie: x'],
  ])('replaces a %s id with a UUID v4', (_label, id) => {
    const resolved = resolveRequestId(id);
    expect(resolved).toMatch(UUID_V4);
    expect(resolved).toMatch(REQUEST_ID_PATTERN);
  });

  it('uses the first value when the header is repeated', () => {
    expect(resolveRequestId(['first-id-0001', 'second-id-0002'])).toBe('first-id-0001');
  });

  it('generates a different id each time', () => {
    expect(resolveRequestId(undefined)).not.toBe(resolveRequestId(undefined));
  });
});

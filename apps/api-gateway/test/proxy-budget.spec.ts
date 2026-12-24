import { budgetFor } from '../src/routing/proxy.module';

// T022 (feature 014): the requests that wait for a model get a longer budget than the others.

const options = { timeoutMs: 1, sessionStartTimeoutMs: 2, practiceStartTimeoutMs: 3 };

describe('budgetFor', () => {
  it.each([
    ['POST', '/api/sessions', 2],
    ['POST', '/api/sessions/', 2],
    ['GET', '/api/sessions', 1],
    ['POST', '/api/sessions/abc/end', 1],
    ['POST', '/api/weaknesses/practice', 3],
    ['POST', '/api/weaknesses/practice?x=1', 3],
    ['GET', '/api/weaknesses/practice/preview', 1],
    ['GET', '/api/weaknesses', 1],
    ['POST', '/api/topics/drafts', 3],
    ['POST', '/api/topics/drafts/from-document', 3],
    ['POST', '/api/topics', 3],
    ['PATCH', '/api/topics/abc', 3],
    ['GET', '/api/topics?kind=own', 1],
    ['DELETE', '/api/topics/abc', 1],
  ])('%s %s', (method, url, expected) => {
    expect(budgetFor(method, url, options)).toBe(expected);
  });
});

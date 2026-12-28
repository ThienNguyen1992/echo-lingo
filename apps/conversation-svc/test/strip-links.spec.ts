import { LinkStripper } from '../src/llm/strip-links';

/** The same text cut into pieces of every size must come out the same. */
function stripped(text: string, size: number): string {
  const links = new LinkStripper();
  let out = '';
  for (let i = 0; i < text.length; i += size) out += links.push(text.slice(i, i + size));
  return out + links.end();
}

describe('LinkStripper', () => {
  it.each([
    ['Look! ![](https://i.imgur.com/pHrXt7E.png) Nice?', 'Look!  Nice?'],
    ['Here: [Video: A tie](https://www.youtube.com/watch?v=x) OK?', 'Here: Video: A tie OK?'],
    ['See https://example.com/a?b=1 now', 'See  now'],
    ['See https://example.com', 'See '],
    ['See https://example.com/a. Then go.', 'See . Then go.'],
    ['Try (https://a.com) now', 'Try  now'],
    ['For you *[Source: YouTube]* today', 'For you  today'],
    ['I like [this] one. Do you?', 'I like [this] one. Do you?'],
    ['No links here, it is 5 minutes long.', 'No links here, it is 5 minutes long.'],
    ['It ends with [', 'It ends with ['],
  ])('%s', (text, expected) => {
    for (const size of [1, 3, 7, 100]) expect(stripped(text, size)).toBe(expected);
  });

  it('does not hold the reply back for a bracket that never closes', () => {
    const links = new LinkStripper();
    expect(links.push(`[${'a'.repeat(401)}`)).toHaveLength(402);
  });
});

import { SentenceChunker } from '../src/speech/sentence-chunker';

// T038 (feature 004, US2): where a streamed reply is cut into sentences for speech (research R6).

function chunk(...pieces: string[]): string[] {
  const chunker = new SentenceChunker();
  return [...pieces.flatMap((piece) => chunker.push(piece)), ...chunker.flush()];
}

describe('SentenceChunker', () => {
  it('cuts at . ? ! once the next sentence starts', () => {
    expect(chunk('I like that idea. Do you play football? That is great!')).toEqual([
      'I like that idea.',
      'Do you play football?',
      'That is great!',
    ]);
  });

  it('waits for the next character before deciding a boundary', () => {
    const chunker = new SentenceChunker();
    expect(chunker.push('I like that idea.')).toEqual([]);
    expect(chunker.push(' ')).toEqual([]);
    expect(chunker.push('Do you')).toEqual(['I like that idea.']);
    expect(chunker.flush()).toEqual(['Do you']);
  });

  it('does not cut after abbreviations such as Mr. and e.g.', () => {
    expect(
      chunk('I met Mr. Smith at the station. We talked, e.g. about football, for an hour.'),
    ).toEqual(['I met Mr. Smith at the station.', 'We talked, e.g. about football, for an hour.']);
    expect(chunk('Dr. Lee arrives at 5 p.m. tomorrow. Please be ready.')).toEqual([
      'Dr. Lee arrives at 5 p.m. tomorrow.',
      'Please be ready.',
    ]);
  });

  it('does not cut inside decimals, even when a piece ends right after the dot', () => {
    expect(chunk('It costs 3.5 dollars today. Really.')).toEqual([
      'It costs 3.5 dollars today.',
      'Really.',
    ]);
    expect(chunk('It costs 3.', '5 dollars today. Fine with you?')).toEqual([
      'It costs 3.5 dollars today.',
      'Fine with you?',
    ]);
  });

  it('keeps a three-dot ellipsis inside the sentence but cuts at the … character', () => {
    expect(chunk('Well... I think that is a good plan. Shall we start?')).toEqual([
      'Well... I think that is a good plan.',
      'Shall we start?',
    ]);
    expect(chunk('I am not so sure… Let us think about it again.')).toEqual([
      'I am not so sure…',
      'Let us think about it again.',
    ]);
  });

  it('keeps closing quotes with their sentence', () => {
    expect(chunk('She said "see you tomorrow." Then she left the room.')).toEqual([
      'She said "see you tomorrow."',
      'Then she left the room.',
    ]);
  });

  it('joins a sentence under 12 characters with the next one', () => {
    expect(chunk('Oh! That sounds really great. Tell me more.')).toEqual([
      'Oh! That sounds really great.',
      'Tell me more.',
    ]);
  });

  it('says a short last sentence on its own, or with a short one before it', () => {
    expect(chunk('That sounds really great. Oh!')).toEqual(['That sounds really great.', 'Oh!']);
    expect(chunk('Hello! Yes.')).toEqual(['Hello! Yes.']);
  });

  it('splits a sentence over 220 characters at the last comma, else the last space', () => {
    const withCommas = `${'word, '.repeat(50)}end.`;
    const parts = chunk(withCommas);
    expect(parts.length).toBeGreaterThan(1);
    expect(parts.every((part) => part.length <= 220)).toBe(true);
    expect(parts.join(' ').replace(/\s+/g, ' ')).toBe(withCommas.trim());

    const noCommas = `${'word '.repeat(60)}end.`;
    const spaced = chunk(noCommas);
    expect(spaced.every((part) => part.length <= 220)).toBe(true);
    expect(spaced.join(' ')).toBe(noCommas);
  });

  it('flushes the rest of the stream as the last sentence', () => {
    expect(chunk('Nice to meet you. How are y', 'ou doing today')).toEqual([
      'Nice to meet you.',
      'How are you doing today',
    ]);
  });

  it('gives the same sentences however the text is split into pieces', () => {
    const text = 'Hi there, Mr. Brown. It costs 3.5 pounds... Is that fine? Yes, it is!';
    const whole = chunk(text);
    const bytes = chunk(...text.split(''));
    expect(bytes).toEqual(whole);
    expect(whole).toEqual([
      'Hi there, Mr. Brown.',
      'It costs 3.5 pounds... Is that fine?',
      'Yes, it is!',
    ]);
  });

  it('returns nothing for an empty stream', () => {
    expect(chunk()).toEqual([]);
    expect(chunk('   ')).toEqual([]);
  });
});

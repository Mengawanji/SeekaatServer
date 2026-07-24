import { TextChunkerService } from '../application/services/text-chunker.service';
import { MAX_CHUNK_CHARS } from '../ai.constants';

describe('TextChunkerService', () => {
  let chunker: TextChunkerService;

  beforeEach(() => {
    chunker = new TextChunkerService();
  });

  it('returns [] for empty/whitespace-only text', () => {
    expect(chunker.chunk('')).toEqual([]);
    expect(chunker.chunk('   \n\n  ')).toEqual([]);
  });

  it('returns a single chunk for short text', () => {
    expect(chunker.chunk('A short lesson about TypeScript.')).toEqual([
      'A short lesson about TypeScript.',
    ]);
  });

  it('packs multiple short paragraphs into one chunk when they fit', () => {
    const text = 'First paragraph.\n\nSecond paragraph.\n\nThird paragraph.';
    expect(chunker.chunk(text)).toEqual([
      'First paragraph.\n\nSecond paragraph.\n\nThird paragraph.',
    ]);
  });

  it('starts a new chunk once adding the next paragraph would exceed MAX_CHUNK_CHARS', () => {
    const first = 'A'.repeat(MAX_CHUNK_CHARS - 10);
    const second = 'B'.repeat(50);
    const chunks = chunker.chunk(`${first}\n\n${second}`);

    expect(chunks).toEqual([first, second]);
  });

  it('splits a single paragraph longer than MAX_CHUNK_CHARS on sentence boundaries', () => {
    const sentence = `${'A'.repeat(700)}. `;
    const paragraph = (sentence + `${'B'.repeat(700)}.`).trim();
    expect(paragraph.length).toBeGreaterThan(MAX_CHUNK_CHARS);

    const chunks = chunker.chunk(paragraph);

    expect(chunks.length).toBeGreaterThan(1);
    for (const chunk of chunks) {
      expect(chunk.length).toBeLessThanOrEqual(MAX_CHUNK_CHARS);
    }
    expect(chunks.join(' ')).toContain('A'.repeat(700));
    expect(chunks.join(' ')).toContain('B'.repeat(700));
  });

  it('hard-splits a single run-on sentence with no punctuation at all', () => {
    const runOn = 'A'.repeat(MAX_CHUNK_CHARS * 2 + 100);

    const chunks = chunker.chunk(runOn);

    expect(chunks.length).toBe(3);
    for (const chunk of chunks) {
      expect(chunk.length).toBeLessThanOrEqual(MAX_CHUNK_CHARS);
    }
    expect(chunks.join('')).toBe(runOn);
  });

  it('trims and drops blank paragraphs produced by extra blank lines', () => {
    const text = 'First.\n\n\n\n   \n\nSecond.';
    expect(chunker.chunk(text)).toEqual(['First.\n\nSecond.']);
  });
});

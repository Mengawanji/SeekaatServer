import { Injectable } from '@nestjs/common';
import { MAX_CHUNK_CHARS } from '../../ai.constants';

/**
 * Deterministic, dependency-free chunker: greedily packs paragraphs (then
 * sentences, then hard character windows as a last resort for a single
 * run-on unit longer than `MAX_CHUNK_CHARS`) into chunks up to
 * `MAX_CHUNK_CHARS`. No ML/tokenizer dependency — good enough for RAG-style
 * retrieval granularity and fully unit-testable without network calls.
 */
@Injectable()
export class TextChunkerService {
  chunk(text: string): string[] {
    const trimmed = text.trim();
    if (!trimmed) {
      return [];
    }

    const paragraphs = trimmed
      .split(/\n\s*\n/)
      .map((paragraph) => paragraph.trim())
      .filter(Boolean);

    return this.pack(paragraphs, '\n\n');
  }

  /** Greedily packs `units` (joined by `separator` when combined) into `MAX_CHUNK_CHARS`-bounded chunks. */
  private pack(units: string[], separator: string): string[] {
    const chunks: string[] = [];
    let current = '';

    for (const unit of units) {
      const candidate = current ? `${current}${separator}${unit}` : unit;
      if (candidate.length <= MAX_CHUNK_CHARS) {
        current = candidate;
        continue;
      }

      if (current) {
        chunks.push(current);
        current = '';
      }

      if (unit.length <= MAX_CHUNK_CHARS) {
        current = unit;
      } else {
        chunks.push(...this.packSentences(unit));
      }
    }

    if (current) {
      chunks.push(current);
    }
    return chunks;
  }

  private packSentences(paragraph: string): string[] {
    const sentences = paragraph
      .split(/(?<=[.!?])\s+/)
      .map((sentence) => sentence.trim())
      .filter(Boolean);

    const chunks: string[] = [];
    let current = '';
    for (const sentence of sentences) {
      const candidate = current ? `${current} ${sentence}` : sentence;
      if (candidate.length <= MAX_CHUNK_CHARS) {
        current = candidate;
        continue;
      }
      if (current) {
        chunks.push(current);
        current = '';
      }
      if (sentence.length <= MAX_CHUNK_CHARS) {
        current = sentence;
      } else {
        chunks.push(...this.hardSplit(sentence));
      }
    }
    if (current) {
      chunks.push(current);
    }
    return chunks;
  }

  /** Last resort for a single run of text with no sentence-ending punctuation to split on. */
  private hardSplit(text: string): string[] {
    const chunks: string[] = [];
    for (let offset = 0; offset < text.length; offset += MAX_CHUNK_CHARS) {
      chunks.push(text.slice(offset, offset + MAX_CHUNK_CHARS));
    }
    return chunks;
  }
}

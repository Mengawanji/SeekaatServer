import { AssetType } from '@prisma/client';
import {
  matchesDeclaredType,
  MAGIC_BYTES_HEAD_SIZE,
} from '../application/validation/magic-bytes.validator';

describe('matchesDeclaredType', () => {
  it('accepts an ISO-BMFF (mp4/quicktime) header for VIDEO', () => {
    const head = Buffer.from([
      0x00, 0x00, 0x00, 0x20, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d,
    ]);
    expect(matchesDeclaredType(head, AssetType.VIDEO)).toBe(true);
  });

  it('accepts a WebM/EBML header for VIDEO', () => {
    const head = Buffer.from([0x1a, 0x45, 0xdf, 0xa3, 0, 0, 0, 0, 0, 0, 0, 0]);
    expect(matchesDeclaredType(head, AssetType.VIDEO)).toBe(true);
  });

  it('rejects non-video content declared as VIDEO', () => {
    const head = Buffer.from('this is not a video file');
    expect(matchesDeclaredType(head, AssetType.VIDEO)).toBe(false);
  });

  it('accepts a %PDF header for PDF', () => {
    const head = Buffer.from('%PDF-1.4');
    expect(matchesDeclaredType(head, AssetType.PDF)).toBe(true);
  });

  it('rejects non-PDF content declared as PDF', () => {
    const head = Buffer.from('not a pdf');
    expect(matchesDeclaredType(head, AssetType.PDF)).toBe(false);
  });

  it('accepts anything for TEXT (no reliable signature)', () => {
    const head = Buffer.from('plain text content');
    expect(matchesDeclaredType(head, AssetType.TEXT)).toBe(true);
  });

  it('MAGIC_BYTES_HEAD_SIZE covers every checked signature', () => {
    expect(MAGIC_BYTES_HEAD_SIZE).toBeGreaterThanOrEqual(8);
  });
});

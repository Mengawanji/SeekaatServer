import { AssetType } from '@prisma/client';

/** Enough leading bytes to cover every signature checked below. */
export const MAGIC_BYTES_HEAD_SIZE = 12;

const PDF_SIGNATURE = Buffer.from('%PDF');
const WEBM_SIGNATURE = Buffer.from([0x1a, 0x45, 0xdf, 0xa3]);
const ISO_BMFF_BRAND_OFFSET = 4;
const ISO_BMFF_BRAND = Buffer.from('ftyp');

/**
 * Best-effort content sniffing (coding-standards.md §5: "Validate declared
 * MIME type against actual content (magic bytes) before transitioning
 * `Asset.status` out of `PENDING`"). Only asset types with a reliable
 * signature are checked — TEXT has none, so it's accepted unconditionally.
 */
export function matchesDeclaredType(head: Buffer, type: AssetType): boolean {
  switch (type) {
    case AssetType.VIDEO:
      // video/mp4 and video/quicktime are both ISO-BMFF containers (an
      // `ftyp` box at offset 4); video/webm is an EBML container.
      return (
        head.subarray(0, WEBM_SIGNATURE.length).equals(WEBM_SIGNATURE) ||
        head
          .subarray(
            ISO_BMFF_BRAND_OFFSET,
            ISO_BMFF_BRAND_OFFSET + ISO_BMFF_BRAND.length,
          )
          .equals(ISO_BMFF_BRAND)
      );
    case AssetType.PDF:
      return head.subarray(0, PDF_SIGNATURE.length).equals(PDF_SIGNATURE);
    case AssetType.TEXT:
      return true;
  }
}

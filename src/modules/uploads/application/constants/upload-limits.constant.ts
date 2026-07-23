import { AssetType } from '@prisma/client';

/** Server-side allowlist — api-spec.md: "Server validates size/type before issuing URL." */
export const ALLOWED_MIME_TYPES: Record<AssetType, string[]> = {
  [AssetType.VIDEO]: ['video/mp4', 'video/quicktime', 'video/webm'],
  [AssetType.PDF]: ['application/pdf'],
  [AssetType.TEXT]: ['text/plain', 'text/markdown'],
};

export const MAX_SIZE_BYTES: Record<AssetType, number> = {
  [AssetType.VIDEO]: 5 * 1024 * 1024 * 1024, // 5GB
  [AssetType.PDF]: 50 * 1024 * 1024, // 50MB
  [AssetType.TEXT]: 5 * 1024 * 1024, // 5MB
};

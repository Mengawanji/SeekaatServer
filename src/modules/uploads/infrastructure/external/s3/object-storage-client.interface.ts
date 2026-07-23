export const OBJECT_STORAGE_CLIENT = Symbol('OBJECT_STORAGE_CLIENT');

/**
 * Mockable S3 boundary — module-checklist.md's "external clients isolated,
 * mockable via interface." The API process only ever issues presigned URLs
 * through this (never streams file bytes itself — coding-standards.md §5);
 * the transcode worker uses the download/upload methods to move bytes
 * to/from local disk for FFmpeg.
 */
export interface IObjectStorageClient {
  /** Presigned `PUT` URL, scoped to `key` and `contentType`, short expiry. */
  createPresignedPutUrl(key: string, contentType: string): Promise<string>;
  downloadToFile(key: string, destinationPath: string): Promise<void>;
  uploadFile(
    key: string,
    sourcePath: string,
    contentType: string,
  ): Promise<void>;
  /** Ranged read of the object's first `byteCount` bytes — used to sniff actual content against the declared type (coding-standards.md §5). */
  readHeadBytes(key: string, byteCount: number): Promise<Buffer>;
}

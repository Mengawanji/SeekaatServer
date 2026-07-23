export const ASSET_URL_SIGNER = Symbol('ASSET_URL_SIGNER');

/**
 * Mockable signed-URL boundary — module-checklist.md's "external clients
 * isolated, mockable via interface." Placed in `lessons` only as an interim
 * measure: dependency-graph.md's intended owner is `uploads` (Phase 6),
 * which will export this and `lessons` will switch to importing it then.
 */
export interface IAssetUrlSigner {
  /** Returns a short-expiry signed CloudFront URL for the given S3 key. */
  sign(key: string): string;
}

export const ASSET_URL_SIGNER = Symbol('ASSET_URL_SIGNER');

/**
 * Mockable signed-URL boundary — module-checklist.md's "external clients
 * isolated, mockable via interface." Exported by `UploadsModule` (this
 * token's provider) for `lessons`' `GET /lessons/:id` to sign asset playback
 * URLs — relocated here from an interim placement inside `lessons` itself
 * once `uploads` (this module) was built, per dependency-graph.md.
 */
export interface IAssetUrlSigner {
  /** Returns a short-expiry signed CloudFront URL for the given S3 key. */
  sign(key: string): string;
}

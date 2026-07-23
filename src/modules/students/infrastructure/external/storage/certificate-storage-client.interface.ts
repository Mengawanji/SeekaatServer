export const CERTIFICATE_STORAGE_CLIENT = Symbol('CERTIFICATE_STORAGE_CLIENT');

export interface ICertificateStorageClient {
  /**
   * Uploads the generated PDF and returns its permanent, publicly-reachable
   * CDN URL. Unlike `uploads`' `IAssetUrlSigner` (short-expiry signed URLs
   * for paid lesson content), certificates are meant to be shared/verified
   * without auth (api-spec.md: `GET /certificates/verify/:code` is 🌐), so no
   * signing is applied — the URL is stable for the life of the object.
   */
  upload(key: string, pdf: Buffer): Promise<string>;
}

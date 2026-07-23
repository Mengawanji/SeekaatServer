import { Injectable } from '@nestjs/common';
import { getSignedUrl } from '@aws-sdk/cloudfront-signer';
import { AppConfigService } from '../../../../../config/app-config.service';
import { IAssetUrlSigner } from './asset-url-signer.interface';

/** Signed URLs are generated per-request with a short, finite expiry (coding-standards.md §5), never long-lived. */
const SIGNED_URL_TTL_MS = 60 * 60 * 1000;

@Injectable()
export class CloudFrontAssetUrlSigner implements IAssetUrlSigner {
  private readonly domain: string;
  private readonly keyPairId: string;
  private readonly privateKey: string;

  constructor(appConfig: AppConfigService) {
    const { cloudFrontDomain, cloudFrontKeyPairId, cloudFrontPrivateKey } =
      appConfig.aws;
    this.domain = cloudFrontDomain;
    this.keyPairId = cloudFrontKeyPairId;
    this.privateKey = cloudFrontPrivateKey;
  }

  sign(key: string): string {
    const url = `https://${this.domain}/${key}`;
    const dateLessThan = new Date(Date.now() + SIGNED_URL_TTL_MS).toISOString();

    return getSignedUrl({
      url,
      keyPairId: this.keyPairId,
      privateKey: this.privateKey,
      dateLessThan,
    });
  }
}

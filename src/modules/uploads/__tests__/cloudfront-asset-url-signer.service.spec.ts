import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { CloudFrontAssetUrlSigner } from '../infrastructure/external/cloudfront/cloudfront-asset-url-signer.service';
import { AppConfigService } from '../../../config/app-config.service';

const TEST_PRIVATE_KEY = readFileSync(
  join(process.cwd(), 'test/fixtures/cloudfront-test-private-key.pem'),
  'utf8',
);

describe('CloudFrontAssetUrlSigner', () => {
  it('produces a signed URL scoped to the given key, the configured domain, and a finite expiry', () => {
    const appConfig = {
      aws: {
        cloudFrontDomain: 'd123456789.cloudfront.net',
        cloudFrontKeyPairId: 'K2TESTKEYPAIRID',
        cloudFrontPrivateKey: TEST_PRIVATE_KEY,
      },
    } as unknown as AppConfigService;

    const signer = new CloudFrontAssetUrlSigner(appConfig);
    const url = signer.sign('videos/lesson-1/master.m3u8');

    expect(
      url.startsWith(
        'https://d123456789.cloudfront.net/videos/lesson-1/master.m3u8?',
      ),
    ).toBe(true);
    expect(url).toContain('Key-Pair-Id=K2TESTKEYPAIRID');
    expect(url).toContain('Signature=');
    expect(url).toContain('Expires=');
  });
});

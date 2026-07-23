import { Injectable } from '@nestjs/common';
import { PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { AppConfigService } from '../../../../../config/app-config.service';
import { ICertificateStorageClient } from './certificate-storage-client.interface';

@Injectable()
export class S3CertificateStorageClient implements ICertificateStorageClient {
  private readonly client: S3Client;
  private readonly bucket: string;
  private readonly cloudFrontDomain: string;

  constructor(appConfig: AppConfigService) {
    const { region, accessKeyId, secretAccessKey, s3Bucket, s3Endpoint } =
      appConfig.aws;
    this.bucket = s3Bucket;
    this.cloudFrontDomain = appConfig.aws.cloudFrontDomain;
    this.client = new S3Client({
      region,
      credentials: { accessKeyId, secretAccessKey },
      // Same checksum/path-style rationale as uploads' S3ObjectStorageClient
      // (see that file's comment) — this client PUTs directly, not via a
      // presigned URL, but the same LocalStack path-style requirement holds
      // for dev/test.
      requestChecksumCalculation: 'WHEN_REQUIRED',
      ...(s3Endpoint && { endpoint: s3Endpoint, forcePathStyle: true }),
    });
  }

  async upload(key: string, pdf: Buffer): Promise<string> {
    await this.client.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: key,
        Body: pdf,
        ContentType: 'application/pdf',
      }),
    );
    return `https://${this.cloudFrontDomain}/${key}`;
  }
}

import { createReadStream, createWriteStream } from 'node:fs';
import { pipeline } from 'node:stream/promises';
import { Readable } from 'node:stream';
import { Injectable } from '@nestjs/common';
import {
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { AppConfigService } from '../../../../../config/app-config.service';
import { IObjectStorageClient } from './object-storage-client.interface';

/** Short expiry (coding-standards.md §5) — long enough for a client to start a large video PUT. */
const PRESIGNED_PUT_URL_TTL_SECONDS = 15 * 60;

@Injectable()
export class S3ObjectStorageClient implements IObjectStorageClient {
  private readonly client: S3Client;
  private readonly bucket: string;

  constructor(appConfig: AppConfigService) {
    const { region, accessKeyId, secretAccessKey, s3Bucket, s3Endpoint } =
      appConfig.aws;
    this.bucket = s3Bucket;
    this.client = new S3Client({
      region,
      credentials: { accessKeyId, secretAccessKey },
      // AWS SDK v3's default ('WHEN_SUPPORTED') bakes a flexible-checksum
      // requirement (`x-amz-checksum-crc32` etc.) into presigned PUT URLs;
      // a plain client PUT (architecture.md: "client uploads directly to
      // S3") won't send that header and the request is rejected. Discovered
      // against LocalStack during Phase 6 implementation — applies to real
      // S3 too, since it's SDK-side signing behavior, not a LocalStack quirk.
      requestChecksumCalculation: 'WHEN_REQUIRED',
      // LocalStack (dev/test) requires path-style addressing; real AWS uses
      // virtual-hosted-style and needs no endpoint override at all.
      ...(s3Endpoint && { endpoint: s3Endpoint, forcePathStyle: true }),
    });
  }

  async createPresignedPutUrl(
    key: string,
    contentType: string,
  ): Promise<string> {
    const command = new PutObjectCommand({
      Bucket: this.bucket,
      Key: key,
      ContentType: contentType,
    });
    return getSignedUrl(this.client, command, {
      expiresIn: PRESIGNED_PUT_URL_TTL_SECONDS,
    });
  }

  async downloadToFile(key: string, destinationPath: string): Promise<void> {
    const response = await this.client.send(
      new GetObjectCommand({ Bucket: this.bucket, Key: key }),
    );
    if (!response.Body) {
      throw new Error(`S3 object has no body: ${key}`);
    }
    await pipeline(
      response.Body as Readable,
      createWriteStream(destinationPath),
    );
  }

  async uploadFile(
    key: string,
    sourcePath: string,
    contentType: string,
  ): Promise<void> {
    await this.client.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: key,
        Body: createReadStream(sourcePath),
        ContentType: contentType,
      }),
    );
  }

  async readHeadBytes(key: string, byteCount: number): Promise<Buffer> {
    const response = await this.client.send(
      new GetObjectCommand({
        Bucket: this.bucket,
        Key: key,
        Range: `bytes=0-${byteCount - 1}`,
      }),
    );
    if (!response.Body) {
      throw new Error(`S3 object has no body: ${key}`);
    }
    const chunks: Buffer[] = [];
    for await (const chunk of response.Body as Readable) {
      chunks.push(chunk as Buffer);
    }
    return Buffer.concat(chunks);
  }
}

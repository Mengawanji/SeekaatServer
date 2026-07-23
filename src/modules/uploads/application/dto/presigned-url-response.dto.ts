import { ApiProperty } from '@nestjs/swagger';

export class PresignedUrlResponseDto {
  @ApiProperty()
  assetId: string;

  @ApiProperty({
    description: 'Presigned S3 PUT URL the client uploads directly to',
  })
  uploadUrl: string;

  @ApiProperty({ description: 'S3 object key the client must PUT to' })
  key: string;

  @ApiProperty({ description: 'When `uploadUrl` expires' })
  expiresAt: Date;

  constructor(
    assetId: string,
    uploadUrl: string,
    key: string,
    expiresAt: Date,
  ) {
    this.assetId = assetId;
    this.uploadUrl = uploadUrl;
    this.key = key;
    this.expiresAt = expiresAt;
  }
}

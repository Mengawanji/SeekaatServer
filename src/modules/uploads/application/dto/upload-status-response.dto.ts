import { ApiProperty } from '@nestjs/swagger';
import { Exclude, Expose, Type } from 'class-transformer';
import { AssetStatus } from '@prisma/client';
import { TranscodeJobResponseDto } from './transcode-job-response.dto';

/** `GET /uploads/:assetId/status` — polls `Asset.status` / `TranscodeJob.status` (api-spec.md). */
@Exclude()
export class UploadStatusResponseDto {
  @Expose()
  @ApiProperty()
  assetId: string;

  @Expose()
  @ApiProperty({ enum: AssetStatus })
  assetStatus: AssetStatus;

  @Expose()
  @Type(() => TranscodeJobResponseDto)
  @ApiProperty({ type: TranscodeJobResponseDto, nullable: true })
  transcodeJob: TranscodeJobResponseDto | null;
}

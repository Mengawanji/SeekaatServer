import { ApiProperty } from '@nestjs/swagger';
import { AssetType } from '@prisma/client';
import {
  IsEnum,
  IsInt,
  IsString,
  IsUUID,
  Min,
  MaxLength,
} from 'class-validator';

/** `POST /uploads/presigned-url` body (api-spec.md). */
export class RequestPresignedUrlDto {
  @ApiProperty()
  @IsUUID()
  lessonId: string;

  @ApiProperty({ enum: AssetType })
  @IsEnum(AssetType)
  type: AssetType;

  @ApiProperty()
  @IsString()
  @MaxLength(255)
  mimeType: string;

  @ApiProperty({ minimum: 1 })
  @IsInt()
  @Min(1)
  sizeBytes: number;
}

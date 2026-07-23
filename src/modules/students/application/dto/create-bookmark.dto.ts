import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Min,
  MaxLength,
} from 'class-validator';

/** `POST /enrollments/:id/bookmarks` body (api-spec.md). */
export class CreateBookmarkDto {
  @ApiProperty()
  @IsUUID()
  lessonId: string;

  @ApiPropertyOptional({
    minimum: 0,
    description: 'Bookmark a specific point in a video',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  timestampSec?: number;

  @ApiPropertyOptional({ maxLength: 1000 })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  note?: string;
}

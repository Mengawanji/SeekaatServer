import { ApiProperty } from '@nestjs/swagger';
import { Exclude, Expose, Type } from 'class-transformer';
import { AssetResponseDto } from './asset-response.dto';

@Exclude()
export class LessonResponseDto {
  @Expose()
  @ApiProperty()
  id: string;

  @Expose()
  @ApiProperty()
  sectionId: string;

  @Expose()
  @ApiProperty()
  title: string;

  @Expose()
  @ApiProperty()
  order: number;

  @Expose()
  @ApiProperty({ nullable: true, type: String })
  textContent: string | null;

  @Expose()
  @ApiProperty({ nullable: true, type: Number })
  durationSec: number | null;

  @Expose()
  @ApiProperty()
  isPreview: boolean;

  @Expose()
  @ApiProperty()
  createdAt: Date;

  @Expose()
  @ApiProperty()
  updatedAt: Date;

  @Expose()
  @Type(() => AssetResponseDto)
  @ApiProperty({ type: [AssetResponseDto] })
  assets: AssetResponseDto[];
}

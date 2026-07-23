import { ApiProperty } from '@nestjs/swagger';
import { Exclude, Expose } from 'class-transformer';

@Exclude()
export class BookmarkResponseDto {
  @Expose()
  @ApiProperty()
  id: string;

  @Expose()
  @ApiProperty()
  lessonId: string;

  @Expose()
  @ApiProperty({ nullable: true, type: Number })
  timestampSec: number | null;

  @Expose()
  @ApiProperty({ nullable: true, type: String })
  note: string | null;

  @Expose()
  @ApiProperty()
  createdAt: Date;
}

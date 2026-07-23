import { ApiProperty } from '@nestjs/swagger';
import { Exclude, Expose } from 'class-transformer';

@Exclude()
export class ReviewResponseDto {
  @Expose()
  @ApiProperty()
  id: string;

  @Expose()
  @ApiProperty()
  courseId: string;

  @Expose()
  @ApiProperty()
  studentId: string;

  @Expose()
  @ApiProperty()
  rating: number;

  @Expose()
  @ApiProperty({ nullable: true, type: String })
  comment: string | null;

  @Expose()
  @ApiProperty()
  createdAt: Date;

  @Expose()
  @ApiProperty()
  updatedAt: Date;
}

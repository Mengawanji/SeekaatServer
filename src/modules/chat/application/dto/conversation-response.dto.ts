import { ApiProperty } from '@nestjs/swagger';
import { Exclude, Expose } from 'class-transformer';
import { ConversationStatus } from '@prisma/client';

@Exclude()
export class ConversationResponseDto {
  @Expose()
  @ApiProperty()
  id: string;

  @Expose()
  @ApiProperty()
  courseId: string;

  @Expose()
  @ApiProperty({ enum: ConversationStatus })
  status: ConversationStatus;

  @Expose()
  @ApiProperty()
  createdAt: Date;
}

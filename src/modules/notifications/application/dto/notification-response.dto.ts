import { ApiProperty } from '@nestjs/swagger';
import { Exclude, Expose } from 'class-transformer';
import { NotificationType } from '@prisma/client';

@Exclude()
export class NotificationResponseDto {
  @Expose()
  @ApiProperty()
  id: string;

  @Expose()
  @ApiProperty({ enum: NotificationType })
  type: NotificationType;

  @Expose()
  @ApiProperty()
  title: string;

  @Expose()
  @ApiProperty()
  body: string;

  @Expose()
  @ApiProperty({ nullable: true, type: Object })
  metadata: Record<string, unknown> | null;

  @Expose()
  @ApiProperty()
  isRead: boolean;

  @Expose()
  @ApiProperty({ nullable: true, type: Date })
  readAt: Date | null;

  @Expose()
  @ApiProperty()
  createdAt: Date;
}

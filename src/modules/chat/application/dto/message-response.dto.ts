import { ApiProperty } from '@nestjs/swagger';
import { Exclude, Expose } from 'class-transformer';
import { MessageRole } from '@prisma/client';

@Exclude()
export class MessageResponseDto {
  @Expose()
  @ApiProperty()
  id: string;

  @Expose()
  @ApiProperty()
  conversationId: string;

  @Expose()
  @ApiProperty({ enum: MessageRole })
  role: MessageRole;

  @Expose()
  @ApiProperty()
  content: string;

  @Expose()
  @ApiProperty({ nullable: true, type: String })
  lessonId: string | null;

  @Expose()
  @ApiProperty({ nullable: true, type: Number })
  confidenceScore: number | null;

  @Expose()
  @ApiProperty()
  createdAt: Date;
}

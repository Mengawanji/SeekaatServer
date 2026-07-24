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

  // Deliberately not `@Expose()`d — `toMessageResponseDto` sets this field
  // by hand instead. class-transformer's `plainToInstance` crashes on a
  // non-null Prisma `Decimal` value here: with no `@Type()` given, it falls
  // back to treating the *source value's own constructor* (decimal.js'
  // `Decimal`) as the target type and calls `new Decimal()` with no
  // arguments to clone it, which decimal.js itself throws on
  // ("Invalid argument: undefined") — a general class-transformer/Decimal
  // interaction, not specific to this field's data. `@Expose()` is exactly
  // what triggers that automatic per-property transform, so it must stay
  // off this one field for the manual conversion below to ever run.
  @ApiProperty({ nullable: true, type: Number })
  confidenceScore: number | null;

  @Expose()
  @ApiProperty()
  createdAt: Date;
}

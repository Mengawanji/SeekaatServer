import { plainToInstance } from 'class-transformer';
import { Message } from '@prisma/client';
import { MessageResponseDto } from '../dto/message-response.dto';

export function toMessageResponseDto(message: Message): MessageResponseDto {
  const dto = plainToInstance(MessageResponseDto, message, {
    excludeExtraneousValues: true,
  });
  // Prisma's `Decimal` (from `@db.Decimal(3,1)`) isn't a plain number —
  // convert explicitly rather than relying on class-transformer to know how.
  dto.confidenceScore = message.confidenceScore
    ? Number(message.confidenceScore)
    : null;
  return dto;
}

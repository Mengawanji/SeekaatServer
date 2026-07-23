import { plainToInstance } from 'class-transformer';
import { Escalation } from '@prisma/client';
import { EscalationResponseDto } from '../dto/escalation-response.dto';

export function toEscalationResponseDto(
  escalation: Escalation,
): EscalationResponseDto {
  return plainToInstance(EscalationResponseDto, escalation, {
    excludeExtraneousValues: true,
  });
}

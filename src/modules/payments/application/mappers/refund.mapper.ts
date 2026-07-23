import { plainToInstance } from 'class-transformer';
import { Refund } from '@prisma/client';
import { RefundResponseDto } from '../dto/refund-response.dto';

export function toRefundResponseDto(refund: Refund): RefundResponseDto {
  return plainToInstance(RefundResponseDto, refund, {
    excludeExtraneousValues: true,
  });
}

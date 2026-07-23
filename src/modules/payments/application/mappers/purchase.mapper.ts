import { plainToInstance } from 'class-transformer';
import { Purchase } from '@prisma/client';
import { PurchaseResponseDto } from '../dto/purchase-response.dto';

export function toPurchaseResponseDto(purchase: Purchase): PurchaseResponseDto {
  return plainToInstance(PurchaseResponseDto, purchase, {
    excludeExtraneousValues: true,
  });
}

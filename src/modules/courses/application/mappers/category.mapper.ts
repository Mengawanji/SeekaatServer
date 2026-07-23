import { plainToInstance } from 'class-transformer';
import { Category } from '@prisma/client';
import { CategoryResponseDto } from '../dto/category-response.dto';

export function toCategoryResponseDto(category: Category): CategoryResponseDto {
  return plainToInstance(CategoryResponseDto, category, {
    excludeExtraneousValues: true,
  });
}

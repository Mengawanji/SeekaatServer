import { plainToInstance } from 'class-transformer';
import { Section } from '@prisma/client';
import { SectionResponseDto } from '../dto/section-response.dto';

export function toSectionResponseDto(section: Section): SectionResponseDto {
  return plainToInstance(SectionResponseDto, section, {
    excludeExtraneousValues: true,
  });
}

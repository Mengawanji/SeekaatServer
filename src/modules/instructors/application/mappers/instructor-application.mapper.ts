import { plainToInstance } from 'class-transformer';
import { InstructorProfile } from '@prisma/client';
import { InstructorApplicationResponseDto } from '../dto/instructor-application-response.dto';
import { InstructorApplicationWithApplicant } from '../../domain/repositories/instructor-profile.repository.interface';

export function toInstructorApplicationResponseDto(
  profile: InstructorProfile | InstructorApplicationWithApplicant,
): InstructorApplicationResponseDto {
  return plainToInstance(InstructorApplicationResponseDto, profile, {
    excludeExtraneousValues: true,
  });
}

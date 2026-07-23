import { plainToInstance } from 'class-transformer';
import { EnrollmentWithCourse } from '../../domain/repositories/enrollment.repository.interface';
import { EnrollmentResponseDto } from '../dto/enrollment-response.dto';

export function toEnrollmentResponseDto(
  enrollment: EnrollmentWithCourse,
): EnrollmentResponseDto {
  return plainToInstance(EnrollmentResponseDto, enrollment, {
    excludeExtraneousValues: true,
  });
}

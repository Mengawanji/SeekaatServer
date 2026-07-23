import { plainToInstance } from 'class-transformer';
import { Course } from '@prisma/client';
import { CourseResponseDto } from '../dto/course-response.dto';

export function toCourseResponseDto(course: Course): CourseResponseDto {
  return plainToInstance(CourseResponseDto, course, {
    excludeExtraneousValues: true,
  });
}

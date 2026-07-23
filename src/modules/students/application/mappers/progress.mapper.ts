import { plainToInstance } from 'class-transformer';
import { Progress } from '@prisma/client';
import { LessonProgressDto } from '../dto/lesson-progress.dto';

export function toLessonProgressDto(progress: Progress): LessonProgressDto {
  return plainToInstance(LessonProgressDto, progress, {
    excludeExtraneousValues: true,
  });
}

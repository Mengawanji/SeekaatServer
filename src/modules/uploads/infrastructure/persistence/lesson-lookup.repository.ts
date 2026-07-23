import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../../database/prisma/prisma.service';
import {
  ILessonLookupRepository,
  LessonLookup,
} from '../../domain/repositories/lesson-lookup.repository.interface';

@Injectable()
export class LessonLookupRepository implements ILessonLookupRepository {
  constructor(private readonly prisma: PrismaService) {}

  async findById(lessonId: string): Promise<LessonLookup | null> {
    const lesson = await this.prisma.lesson.findUnique({
      where: { id: lessonId },
      select: {
        id: true,
        section: { select: { course: { select: { instructorId: true } } } },
      },
    });
    if (!lesson) {
      return null;
    }
    return { id: lesson.id, instructorId: lesson.section.course.instructorId };
  }
}

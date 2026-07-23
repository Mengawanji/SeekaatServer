import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../../database/prisma/prisma.service';
import {
  ICourseContentLookupRepository,
  LessonCourseRef,
} from '../../domain/repositories/course-content-lookup.repository.interface';

@Injectable()
export class CourseContentLookupRepository implements ICourseContentLookupRepository {
  constructor(private readonly prisma: PrismaService) {}

  async findLessonCourseRef(lessonId: string): Promise<LessonCourseRef | null> {
    const lesson = await this.prisma.lesson.findUnique({
      where: { id: lessonId },
      select: { id: true, section: { select: { courseId: true } } },
    });
    if (!lesson) {
      return null;
    }
    return { id: lesson.id, courseId: lesson.section.courseId };
  }

  countLessons(courseId: string): Promise<number> {
    return this.prisma.lesson.count({
      where: { section: { courseId } },
    });
  }
}

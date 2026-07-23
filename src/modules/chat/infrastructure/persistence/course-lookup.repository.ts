import { Injectable } from '@nestjs/common';
import { CourseStatus } from '@prisma/client';
import { PrismaService } from '../../../../database/prisma/prisma.service';
import {
  ChatCourseRef,
  ICourseLookupRepository,
} from '../../domain/repositories/course-lookup.repository.interface';

@Injectable()
export class CourseLookupRepository implements ICourseLookupRepository {
  constructor(private readonly prisma: PrismaService) {}

  findPublishedById(courseId: string): Promise<ChatCourseRef | null> {
    return this.prisma.course.findFirst({
      where: { id: courseId, status: CourseStatus.PUBLISHED, deletedAt: null },
      select: { id: true, title: true, instructorId: true },
    });
  }
}

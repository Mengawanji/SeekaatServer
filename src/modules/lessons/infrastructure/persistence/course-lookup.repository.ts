import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../../database/prisma/prisma.service';
import {
  CourseLookup,
  ICourseLookupRepository,
} from '../../domain/repositories/course-lookup.repository.interface';

@Injectable()
export class CourseLookupRepository implements ICourseLookupRepository {
  constructor(private readonly prisma: PrismaService) {}

  async findById(courseId: string): Promise<CourseLookup | null> {
    return this.prisma.course.findFirst({
      where: { id: courseId, deletedAt: null },
      select: { id: true, instructorId: true, status: true },
    });
  }
}

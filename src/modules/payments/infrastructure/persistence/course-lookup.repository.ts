import { Injectable } from '@nestjs/common';
import { CourseStatus } from '@prisma/client';
import { PrismaService } from '../../../../database/prisma/prisma.service';
import {
  ICourseLookupRepository,
  PurchasableCourse,
} from '../../domain/repositories/course-lookup.repository.interface';

@Injectable()
export class CourseLookupRepository implements ICourseLookupRepository {
  constructor(private readonly prisma: PrismaService) {}

  findPurchasableById(courseId: string): Promise<PurchasableCourse | null> {
    return this.prisma.course.findFirst({
      where: { id: courseId, status: CourseStatus.PUBLISHED, deletedAt: null },
      select: { id: true, title: true, priceCents: true },
    });
  }
}

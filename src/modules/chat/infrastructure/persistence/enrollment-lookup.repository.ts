import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../../database/prisma/prisma.service';
import { IEnrollmentLookupRepository } from '../../domain/repositories/enrollment-lookup.repository.interface';

@Injectable()
export class EnrollmentLookupRepository implements IEnrollmentLookupRepository {
  constructor(private readonly prisma: PrismaService) {}

  async hasActiveEnrollment(
    studentId: string,
    courseId: string,
  ): Promise<boolean> {
    const enrollment = await this.prisma.enrollment.findUnique({
      where: { studentId_courseId: { studentId, courseId } },
      select: { id: true },
    });
    return !!enrollment;
  }
}

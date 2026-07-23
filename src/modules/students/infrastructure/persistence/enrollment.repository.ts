import { Injectable } from '@nestjs/common';
import { Enrollment, Prisma } from '@prisma/client';
import { PrismaService } from '../../../../database/prisma/prisma.service';
import {
  CreateFromPurchaseInput,
  EnrollmentCertificateContext,
  IEnrollmentRepository,
  PaginatedEnrollments,
} from '../../domain/repositories/enrollment.repository.interface';

const COURSE_SUMMARY_SELECT = {
  id: true,
  title: true,
  slug: true,
  thumbnailUrl: true,
};

@Injectable()
export class EnrollmentRepository implements IEnrollmentRepository {
  constructor(private readonly prisma: PrismaService) {}

  findById(id: string): Promise<Enrollment | null> {
    return this.prisma.enrollment.findUnique({ where: { id } });
  }

  async listByStudent(
    studentId: string,
    page: number,
    limit: number,
  ): Promise<PaginatedEnrollments> {
    const [data, total] = await Promise.all([
      this.prisma.enrollment.findMany({
        where: { studentId },
        include: { course: { select: COURSE_SUMMARY_SELECT } },
        orderBy: { enrolledAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.enrollment.count({ where: { studentId } }),
    ]);

    return { data, total };
  }

  async createFromPurchase(
    input: CreateFromPurchaseInput,
  ): Promise<Enrollment> {
    try {
      return await this.prisma.enrollment.create({
        data: {
          studentId: input.studentId,
          courseId: input.courseId,
          purchaseId: input.purchaseId,
        },
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        const existing = await this.prisma.enrollment.findUnique({
          where: { purchaseId: input.purchaseId },
        });
        if (existing) {
          return existing;
        }
      }
      throw error;
    }
  }

  async findCertificateContext(
    enrollmentId: string,
  ): Promise<EnrollmentCertificateContext | null> {
    const enrollment = await this.prisma.enrollment.findUnique({
      where: { id: enrollmentId },
      select: {
        studentId: true,
        courseId: true,
        student: { select: { firstName: true, lastName: true } },
        course: { select: { title: true } },
      },
    });
    if (!enrollment) {
      return null;
    }

    return {
      studentId: enrollment.studentId,
      courseId: enrollment.courseId,
      studentName: `${enrollment.student.firstName} ${enrollment.student.lastName}`,
      courseTitle: enrollment.course.title,
    };
  }
}

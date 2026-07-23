import { Injectable } from '@nestjs/common';
import { Certificate, Prisma } from '@prisma/client';
import { PrismaService } from '../../../../database/prisma/prisma.service';
import {
  CertificateVerification,
  CertificateWithCourse,
  CreateCertificateInput,
  EnrollmentMissingCertificate,
  ICertificateRepository,
  PaginatedCertificates,
} from '../../domain/repositories/certificate.repository.interface';

const COURSE_SUMMARY_SELECT = {
  id: true,
  title: true,
  slug: true,
  thumbnailUrl: true,
};

@Injectable()
export class CertificateRepository implements ICertificateRepository {
  constructor(private readonly prisma: PrismaService) {}

  findByEnrollmentId(enrollmentId: string): Promise<Certificate | null> {
    return this.prisma.certificate.findUnique({ where: { enrollmentId } });
  }

  async findByVerificationCode(
    code: string,
  ): Promise<CertificateVerification | null> {
    const certificate = await this.prisma.certificate.findUnique({
      where: { verificationCode: code },
      include: {
        enrollment: {
          select: {
            student: { select: { firstName: true, lastName: true } },
            course: { select: { title: true } },
          },
        },
      },
    });
    if (!certificate) {
      return null;
    }

    const { enrollment, ...rest } = certificate;
    return {
      verificationCode: rest.verificationCode,
      pdfUrl: rest.pdfUrl,
      issuedAt: rest.issuedAt,
      studentName: `${enrollment.student.firstName} ${enrollment.student.lastName}`,
      courseTitle: enrollment.course.title,
    };
  }

  async listByStudent(
    studentId: string,
    page: number,
    limit: number,
  ): Promise<PaginatedCertificates> {
    const where: Prisma.CertificateWhereInput = {
      enrollment: { studentId },
    };

    const [rows, total] = await Promise.all([
      this.prisma.certificate.findMany({
        where,
        include: {
          enrollment: {
            select: { course: { select: COURSE_SUMMARY_SELECT } },
          },
        },
        orderBy: { issuedAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.certificate.count({ where }),
    ]);

    const data: CertificateWithCourse[] = rows.map(
      ({ enrollment, ...certificate }) => ({
        ...certificate,
        course: enrollment.course,
      }),
    );

    return { data, total };
  }

  async create(input: CreateCertificateInput): Promise<Certificate> {
    try {
      return await this.prisma.certificate.create({
        data: {
          enrollmentId: input.enrollmentId,
          verificationCode: input.verificationCode,
          pdfUrl: input.pdfUrl,
        },
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        const existing = await this.prisma.certificate.findUnique({
          where: { enrollmentId: input.enrollmentId },
        });
        if (existing) {
          return existing;
        }
      }
      throw error;
    }
  }

  async findCompletedWithoutCertificate(
    limit: number,
  ): Promise<EnrollmentMissingCertificate[]> {
    const enrollments = await this.prisma.enrollment.findMany({
      where: { completedAt: { not: null }, certificate: null },
      select: { id: true },
      take: limit,
    });
    return enrollments.map((enrollment) => ({
      enrollmentId: enrollment.id,
    }));
  }
}

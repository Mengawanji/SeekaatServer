import { Injectable } from '@nestjs/common';
import { AuditAction, PurchaseStatus, Review } from '@prisma/client';
import { PrismaService } from '../../../../database/prisma/prisma.service';
import {
  CreateReviewInput,
  IReviewRepository,
  PaginatedReviews,
} from '../../domain/repositories/review.repository.interface';
import { ReviewAlreadyExistsException } from '../../domain/exceptions/review-already-exists.exception';
import { ReviewNotFoundException } from '../../domain/exceptions/review-not-found.exception';

/** Polymorphic AuditLog.targetType — see database-schema.md §1. */
const AUDIT_TARGET_TYPE_REVIEW = 'Review';

@Injectable()
export class ReviewRepository implements IReviewRepository {
  constructor(private readonly prisma: PrismaService) {}

  async hasPurchaseOrEnrollment(
    studentId: string,
    courseId: string,
  ): Promise<boolean> {
    const [purchase, enrollment] = await Promise.all([
      this.prisma.purchase.findFirst({
        where: { studentId, courseId, status: PurchaseStatus.COMPLETED },
        select: { id: true },
      }),
      this.prisma.enrollment.findFirst({
        where: { studentId, courseId },
        select: { id: true },
      }),
    ]);
    return !!purchase || !!enrollment;
  }

  async create(
    courseId: string,
    studentId: string,
    input: CreateReviewInput,
  ): Promise<Review> {
    const existing = await this.prisma.review.findUnique({
      where: { courseId_studentId: { courseId, studentId } },
    });
    if (existing) {
      throw new ReviewAlreadyExistsException();
    }

    return this.prisma.review.create({
      data: {
        courseId,
        studentId,
        rating: input.rating,
        comment: input.comment,
      },
    });
  }

  async findByCourse(
    courseId: string,
    cursor: string | undefined,
    limit: number,
  ): Promise<PaginatedReviews> {
    const rows = await this.prisma.review.findMany({
      where: { courseId, deletedAt: null },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: limit + 1,
      ...(cursor && { cursor: { id: cursor }, skip: 1 }),
    });

    const hasMore = rows.length > limit;
    const data = hasMore ? rows.slice(0, limit) : rows;
    const nextCursor = hasMore ? data[data.length - 1].id : null;

    return { data, nextCursor };
  }

  findById(id: string): Promise<Review | null> {
    return this.prisma.review.findFirst({ where: { id, deletedAt: null } });
  }

  async softDelete(id: string, actorId: string): Promise<Review> {
    const review = await this.findById(id);
    if (!review) {
      throw new ReviewNotFoundException();
    }

    const [updated] = await this.prisma.$transaction([
      this.prisma.review.update({
        where: { id },
        data: { deletedAt: new Date() },
      }),
      this.prisma.auditLog.create({
        data: {
          action: AuditAction.REVIEW_REMOVED,
          actorId,
          targetId: id,
          targetType: AUDIT_TARGET_TYPE_REVIEW,
          metadata: { courseId: review.courseId, studentId: review.studentId },
        },
      }),
    ]);

    return updated;
  }
}

import { Injectable } from '@nestjs/common';
import { AuditAction, Course, CourseStatus, Prisma } from '@prisma/client';
import { PrismaService } from '../../../../database/prisma/prisma.service';
import { slugify } from '../../../../utils/slugify.util';
import {
  CourseListFilters,
  CreateCourseInput,
  ICourseRepository,
  PaginatedCourses,
  UpdateCourseInput,
} from '../../domain/repositories/course.repository.interface';
import { CourseNotFoundException } from '../../domain/exceptions/course-not-found.exception';
import { CourseNotDraftException } from '../../domain/exceptions/course-not-draft.exception';
import { CourseSubmissionIncompleteException } from '../../domain/exceptions/course-submission-incomplete.exception';
import { CourseNotInReviewException } from '../../domain/exceptions/course-not-in-review.exception';
import { CourseNotPublishedException } from '../../domain/exceptions/course-not-published.exception';

const MAX_SLUG_ATTEMPTS = 20;
/** Polymorphic AuditLog.targetType — see database-schema.md §1. */
const AUDIT_TARGET_TYPE_COURSE = 'Course';

@Injectable()
export class CourseRepository implements ICourseRepository {
  constructor(private readonly prisma: PrismaService) {}

  findById(id: string): Promise<Course | null> {
    return this.prisma.course.findFirst({ where: { id, deletedAt: null } });
  }

  findBySlug(slug: string): Promise<Course | null> {
    return this.prisma.course.findFirst({ where: { slug, deletedAt: null } });
  }

  async create(input: CreateCourseInput): Promise<Course> {
    const slug = await this.generateUniqueSlug(input.title);
    return this.prisma.course.create({
      data: {
        title: input.title,
        subtitle: input.subtitle,
        description: input.description,
        thumbnailUrl: input.thumbnailUrl,
        priceCents: input.priceCents,
        level: input.level,
        categoryId: input.categoryId,
        instructorId: input.instructorId,
        slug,
      },
    });
  }

  update(id: string, input: UpdateCourseInput): Promise<Course> {
    return this.prisma.course.update({
      where: { id },
      data: {
        title: input.title,
        subtitle: input.subtitle,
        description: input.description,
        thumbnailUrl: input.thumbnailUrl,
        priceCents: input.priceCents,
        level: input.level,
        categoryId: input.categoryId,
      },
    });
  }

  countLessons(courseId: string): Promise<number> {
    return this.prisma.lesson.count({ where: { section: { courseId } } });
  }

  async search(
    filters: CourseListFilters,
    page: number,
    limit: number,
  ): Promise<PaginatedCourses> {
    if (filters.q) {
      return this.searchWithFullTextSearch(filters, page, limit);
    }

    const where: Prisma.CourseWhereInput = {
      status: filters.status,
      deletedAt: null,
      categoryId: filters.categoryId,
      instructorId: filters.instructorId,
      level: filters.level,
      priceCents:
        filters.minPrice !== undefined || filters.maxPrice !== undefined
          ? { gte: filters.minPrice, lte: filters.maxPrice }
          : undefined,
    };

    const [data, total] = await this.prisma.$transaction([
      this.prisma.course.findMany({
        where,
        skip: (page - 1) * limit,
        take: limit,
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.course.count({ where }),
    ]);

    return { data, total };
  }

  /**
   * Postgres full-text search over `searchVector` (database-schema.md §3.4).
   * Both the data and count queries share the same set of parameterized
   * `Prisma.sql` conditions — composed via `Prisma.join`, never string
   * concatenation (coding-standards.md §2).
   */
  private async searchWithFullTextSearch(
    filters: CourseListFilters,
    page: number,
    limit: number,
  ): Promise<PaginatedCourses> {
    const conditions: Prisma.Sql[] = [
      Prisma.sql`"searchVector" @@ plainto_tsquery('english', ${filters.q})`,
      Prisma.sql`"deletedAt" IS NULL`,
    ];
    if (filters.status) {
      conditions.push(Prisma.sql`status = ${filters.status}::"CourseStatus"`);
    }
    if (filters.instructorId) {
      conditions.push(Prisma.sql`"instructorId" = ${filters.instructorId}`);
    }
    if (filters.categoryId) {
      conditions.push(Prisma.sql`"categoryId" = ${filters.categoryId}`);
    }
    if (filters.level) {
      conditions.push(Prisma.sql`"level" = ${filters.level}::"CourseLevel"`);
    }
    if (filters.minPrice !== undefined) {
      conditions.push(Prisma.sql`"priceCents" >= ${filters.minPrice}`);
    }
    if (filters.maxPrice !== undefined) {
      conditions.push(Prisma.sql`"priceCents" <= ${filters.maxPrice}`);
    }
    const whereClause = Prisma.join(conditions, ' AND ');
    const offset = (page - 1) * limit;

    // Explicit column list, not `SELECT *`: `searchVector` is declared
    // `Unsupported("tsvector")` in the schema (database-schema.md §3.4) and
    // Prisma's query engine cannot deserialize it even when merely present
    // in a $queryRaw result row.
    const [data, countRows] = await Promise.all([
      this.prisma.$queryRaw<Course[]>`
        SELECT
          id, title, slug, subtitle, description, "thumbnailUrl",
          "priceCents", level, status, "categoryId", "instructorId",
          "submittedAt", "reviewedAt", "reviewedByAdminId", "rejectionReason",
          "publishedAt", "archivedAt", "createdAt", "updatedAt", "deletedAt"
        FROM courses
        WHERE ${whereClause}
        ORDER BY ts_rank("searchVector", plainto_tsquery('english', ${filters.q})) DESC
        LIMIT ${limit} OFFSET ${offset}
      `,
      this.prisma.$queryRaw<{ count: bigint }[]>`
        SELECT COUNT(*)::bigint AS count FROM courses
        WHERE ${whereClause}
      `,
    ]);

    return { data, total: Number(countRows[0]?.count ?? 0) };
  }

  async submitForReview(courseId: string): Promise<Course> {
    const course = await this.findById(courseId);
    if (!course) {
      throw new CourseNotFoundException();
    }
    if (course.status !== CourseStatus.DRAFT) {
      throw new CourseNotDraftException();
    }
    const lessonCount = await this.countLessons(courseId);
    if (lessonCount === 0) {
      throw new CourseSubmissionIncompleteException();
    }

    return this.prisma.course.update({
      where: { id: courseId },
      data: { status: CourseStatus.IN_REVIEW, submittedAt: new Date() },
    });
  }

  async approve(courseId: string, actorId: string): Promise<Course> {
    await this.assertInReview(courseId);

    const [updated] = await this.prisma.$transaction([
      this.prisma.course.update({
        where: { id: courseId },
        data: {
          status: CourseStatus.PUBLISHED,
          reviewedByAdminId: actorId,
          reviewedAt: new Date(),
          publishedAt: new Date(),
        },
      }),
      this.prisma.auditLog.create({
        data: {
          action: AuditAction.COURSE_APPROVED,
          actorId,
          targetId: courseId,
          targetType: AUDIT_TARGET_TYPE_COURSE,
          metadata: {},
        },
      }),
    ]);

    return updated;
  }

  async reject(
    courseId: string,
    actorId: string,
    reason: string,
  ): Promise<Course> {
    await this.assertInReview(courseId);

    const [updated] = await this.prisma.$transaction([
      this.prisma.course.update({
        where: { id: courseId },
        data: {
          status: CourseStatus.DRAFT,
          reviewedByAdminId: actorId,
          reviewedAt: new Date(),
          rejectionReason: reason,
        },
      }),
      this.prisma.auditLog.create({
        data: {
          action: AuditAction.COURSE_REJECTED,
          actorId,
          targetId: courseId,
          targetType: AUDIT_TARGET_TYPE_COURSE,
          metadata: { reason },
        },
      }),
    ]);

    return updated;
  }

  async archive(courseId: string, actorId: string): Promise<Course> {
    const course = await this.findById(courseId);
    if (!course) {
      throw new CourseNotFoundException();
    }
    if (course.status !== CourseStatus.PUBLISHED) {
      throw new CourseNotPublishedException();
    }

    const [updated] = await this.prisma.$transaction([
      this.prisma.course.update({
        where: { id: courseId },
        data: { status: CourseStatus.ARCHIVED, archivedAt: new Date() },
      }),
      this.prisma.auditLog.create({
        data: {
          action: AuditAction.COURSE_ARCHIVED,
          actorId,
          targetId: courseId,
          targetType: AUDIT_TARGET_TYPE_COURSE,
          metadata: {},
        },
      }),
    ]);

    return updated;
  }

  private async assertInReview(courseId: string): Promise<Course> {
    const course = await this.findById(courseId);
    if (!course) {
      throw new CourseNotFoundException();
    }
    if (course.status !== CourseStatus.IN_REVIEW) {
      throw new CourseNotInReviewException();
    }
    return course;
  }

  private async generateUniqueSlug(title: string): Promise<string> {
    const base = slugify(title);
    for (let attempt = 0; attempt < MAX_SLUG_ATTEMPTS; attempt++) {
      const candidate = attempt === 0 ? base : `${base}-${attempt + 1}`;
      const collision = await this.prisma.course.findUnique({
        where: { slug: candidate },
      });
      if (!collision) {
        return candidate;
      }
    }
    throw new Error(
      `Could not generate a unique course slug from "${title}" after ${MAX_SLUG_ATTEMPTS} attempts`,
    );
  }
}

import { Course, CourseLevel, CourseStatus } from '@prisma/client';

export const COURSE_REPOSITORY = Symbol('COURSE_REPOSITORY');

export interface CreateCourseInput {
  title: string;
  subtitle?: string;
  description: string;
  thumbnailUrl?: string;
  priceCents: number;
  level?: CourseLevel;
  categoryId: string;
  instructorId: string;
}

export interface UpdateCourseInput {
  title?: string;
  subtitle?: string;
  description?: string;
  thumbnailUrl?: string;
  priceCents?: number;
  level?: CourseLevel;
  categoryId?: string;
}

export interface CourseListFilters {
  categoryId?: string;
  level?: CourseLevel;
  minPrice?: number;
  maxPrice?: number;
  /** Postgres full-text search term against `searchVector` (database-schema.md §3). */
  q?: string;
  instructorId?: string;
  /**
   * When omitted, no status restriction is applied at this layer — the
   * caller (`CourseService.list`) is responsible for resolving this to
   * `PUBLISHED` for anonymous/student/other-instructor callers before it
   * ever reaches the repository. This layer is a dumb data-access filter,
   * not a permission boundary.
   */
  status?: CourseStatus;
}

export interface PaginatedCourses {
  data: Course[];
  total: number;
}

/**
 * Owns the `Course` write path and public catalog read path (list/search,
 * get-by-slug). Category CRUD lives in `ICategoryRepository`; Review CRUD in
 * `IReviewRepository` — each aggregate root gets its own repository per
 * folder-structure.md.
 */
export interface ICourseRepository {
  findById(id: string): Promise<Course | null>;
  findBySlug(slug: string): Promise<Course | null>;

  /** Derives a unique slug from `title` internally. Creates with `status=DRAFT`. */
  create(input: CreateCourseInput): Promise<Course>;

  update(id: string, input: UpdateCourseInput): Promise<Course>;

  /**
   * Catalog listing/search. Applies `filters.status`/`filters.instructorId`
   * as plain equality filters with no permission logic of its own — see
   * `CourseListFilters.status`. When `filters.q` is set, uses the raw-SQL
   * Postgres FTS query (database-schema.md §3.4); otherwise a standard
   * filtered query.
   */
  search(
    filters: CourseListFilters,
    page: number,
    limit: number,
  ): Promise<PaginatedCourses>;

  /** Total lessons across all of the course's sections — used by the submit-for-review completeness check. */
  countLessons(courseId: string): Promise<number>;

  /**
   * `DRAFT → IN_REVIEW`. Throws `CourseNotFoundException` /
   * `CourseNotDraftException` / `CourseSubmissionIncompleteException`.
   */
  submitForReview(courseId: string): Promise<Course>;

  /**
   * `IN_REVIEW → PUBLISHED`; writes `AuditLog(COURSE_APPROVED)` atomically.
   * Throws `CourseNotFoundException` / `CourseNotInReviewException`.
   */
  approve(courseId: string, actorId: string): Promise<Course>;

  /**
   * `IN_REVIEW → DRAFT`; writes `AuditLog(COURSE_REJECTED)` atomically.
   * Throws `CourseNotFoundException` / `CourseNotInReviewException`.
   */
  reject(courseId: string, actorId: string, reason: string): Promise<Course>;

  /**
   * `PUBLISHED → ARCHIVED`; writes `AuditLog(COURSE_ARCHIVED)` atomically
   * regardless of whether the actor is the owning instructor or an admin
   * (coding-standards.md §5: any `AuditAction` write requires an audit row).
   * Throws `CourseNotFoundException` / `CourseNotPublishedException`.
   */
  archive(courseId: string, actorId: string): Promise<Course>;
}

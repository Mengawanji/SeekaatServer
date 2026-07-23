import { Inject, Injectable } from '@nestjs/common';
import { Enrollment } from '@prisma/client';
import {
  type IEnrollmentRepository,
  ENROLLMENT_REPOSITORY,
} from '../../domain/repositories/enrollment.repository.interface';
import {
  type ICourseContentLookupRepository,
  COURSE_CONTENT_LOOKUP_REPOSITORY,
} from '../../domain/repositories/course-content-lookup.repository.interface';
import { EnrollmentNotFoundException } from '../../domain/exceptions/enrollment-not-found.exception';
import { LessonNotFoundException } from '../../domain/exceptions/lesson-not-found.exception';
import { OwnershipViolationException } from '../../../../common/exceptions/ownership-violation.exception';

/**
 * Small, single-purpose service (coding-standards.md §12) shared by
 * `ProgressService`, `BookmarkService`, and `NoteService` — every
 * `🔒 Ownership-checked` `/enrollments/:id/...` route needs the identical
 * "does this enrollment belong to the caller, and does this lesson actually
 * belong to the enrollment's course" checks.
 */
@Injectable()
export class EnrollmentAccessService {
  constructor(
    @Inject(ENROLLMENT_REPOSITORY)
    private readonly enrollmentRepository: IEnrollmentRepository,
    @Inject(COURSE_CONTENT_LOOKUP_REPOSITORY)
    private readonly courseContentLookupRepository: ICourseContentLookupRepository,
  ) {}

  /** Throws `EnrollmentNotFoundException` / `OwnershipViolationException`. */
  async requireOwnedEnrollment(
    enrollmentId: string,
    callerId: string,
  ): Promise<Enrollment> {
    const enrollment = await this.enrollmentRepository.findById(enrollmentId);
    if (!enrollment) {
      throw new EnrollmentNotFoundException();
    }
    if (enrollment.studentId !== callerId) {
      throw new OwnershipViolationException();
    }
    return enrollment;
  }

  /** Throws `LessonNotFoundException` if the lesson doesn't exist or isn't part of `courseId`. */
  async requireLessonInCourse(
    courseId: string,
    lessonId: string,
  ): Promise<void> {
    const lessonRef =
      await this.courseContentLookupRepository.findLessonCourseRef(lessonId);
    if (!lessonRef || lessonRef.courseId !== courseId) {
      throw new LessonNotFoundException();
    }
  }
}

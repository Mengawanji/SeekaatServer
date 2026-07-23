import { Inject, Injectable } from '@nestjs/common';
import {
  type IProgressRepository,
  PROGRESS_REPOSITORY,
} from '../../domain/repositories/progress.repository.interface';
import {
  type ICourseContentLookupRepository,
  COURSE_CONTENT_LOOKUP_REPOSITORY,
} from '../../domain/repositories/course-content-lookup.repository.interface';
import { EnrollmentAccessService } from './enrollment-access.service';
import { CertificateIssuanceService } from './certificate-issuance.service';
import { UpdateProgressDto } from '../dto/update-progress.dto';
import { LessonProgressDto } from '../dto/lesson-progress.dto';
import { EnrollmentProgressResponseDto } from '../dto/enrollment-progress-response.dto';
import { toLessonProgressDto } from '../mappers/progress.mapper';

@Injectable()
export class ProgressService {
  constructor(
    @Inject(PROGRESS_REPOSITORY)
    private readonly progressRepository: IProgressRepository,
    @Inject(COURSE_CONTENT_LOOKUP_REPOSITORY)
    private readonly courseContentLookupRepository: ICourseContentLookupRepository,
    private readonly enrollmentAccessService: EnrollmentAccessService,
    private readonly certificateIssuanceService: CertificateIssuanceService,
  ) {}

  async getByEnrollment(
    enrollmentId: string,
    callerId: string,
  ): Promise<EnrollmentProgressResponseDto> {
    const enrollment =
      await this.enrollmentAccessService.requireOwnedEnrollment(
        enrollmentId,
        callerId,
      );

    const [totalLessons, progressRows] = await Promise.all([
      this.courseContentLookupRepository.countLessons(enrollment.courseId),
      this.progressRepository.findByEnrollment(enrollmentId),
    ]);

    const completedLessons = progressRows.filter(
      (row) => row.isCompleted,
    ).length;

    return new EnrollmentProgressResponseDto(
      enrollmentId,
      totalLessons,
      completedLessons,
      progressRows.map(toLessonProgressDto),
    );
  }

  async updateProgress(
    enrollmentId: string,
    callerId: string,
    lessonId: string,
    dto: UpdateProgressDto,
  ): Promise<LessonProgressDto> {
    const enrollment =
      await this.enrollmentAccessService.requireOwnedEnrollment(
        enrollmentId,
        callerId,
      );
    await this.enrollmentAccessService.requireLessonInCourse(
      enrollment.courseId,
      lessonId,
    );

    const totalLessons = await this.courseContentLookupRepository.countLessons(
      enrollment.courseId,
    );

    const { progress, justCompletedEnrollment } =
      await this.progressRepository.upsertAndCheckCompletion(
        {
          enrollmentId,
          lessonId,
          isCompleted: dto.isCompleted,
          lastPositionSec: dto.lastPositionSec,
        },
        totalLessons,
      );

    if (justCompletedEnrollment) {
      await this.certificateIssuanceService.issueForEnrollment(enrollmentId);
    }

    return toLessonProgressDto(progress);
  }
}

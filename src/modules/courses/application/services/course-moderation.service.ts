import { Inject, Injectable } from '@nestjs/common';
import {
  type ICourseRepository,
  COURSE_REPOSITORY,
} from '../../domain/repositories/course.repository.interface';
import { CoursePublishDecidedEvent } from '../../domain/events/course-publish-decided.event';
import { EventPublisherService } from '../../../../queues/producers/event-publisher.service';
import { CourseResponseDto } from '../dto/course-response.dto';
import { toCourseResponseDto } from '../mappers/course.mapper';

/**
 * Admin review queue for `Course` submissions: `IN_REVIEW → PUBLISHED` /
 * `IN_REVIEW → DRAFT`. Kept separate from `CourseService`'s instructor-facing
 * write path (architecture.md §3's "kept separate" pattern, mirrored from
 * `instructors`' application/analytics split).
 */
@Injectable()
export class CourseModerationService {
  constructor(
    @Inject(COURSE_REPOSITORY)
    private readonly courseRepository: ICourseRepository,
    private readonly eventPublisher: EventPublisherService,
  ) {}

  async approve(courseId: string, actorId: string): Promise<CourseResponseDto> {
    const course = await this.courseRepository.approve(courseId, actorId);

    await this.eventPublisher.publish(
      new CoursePublishDecidedEvent(course.id, course.instructorId, 'APPROVED'),
    );

    return toCourseResponseDto(course);
  }

  async reject(
    courseId: string,
    actorId: string,
    reason: string,
  ): Promise<CourseResponseDto> {
    const course = await this.courseRepository.reject(
      courseId,
      actorId,
      reason,
    );

    await this.eventPublisher.publish(
      new CoursePublishDecidedEvent(
        course.id,
        course.instructorId,
        'REJECTED',
        reason,
      ),
    );

    return toCourseResponseDto(course);
  }
}

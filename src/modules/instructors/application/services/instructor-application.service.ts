import { Inject, Injectable } from '@nestjs/common';
import {
  type IInstructorProfileRepository,
  INSTRUCTOR_PROFILE_REPOSITORY,
} from '../../domain/repositories/instructor-profile.repository.interface';
import { InstructorApprovalDecidedEvent } from '../../domain/events/instructor-approval-decided.event';
import { EventPublisherService } from '../../../../queues/producers/event-publisher.service';
import { ApplyInstructorDto } from '../dto/apply-instructor.dto';
import { ListApplicationsQueryDto } from '../dto/list-applications-query.dto';
import { ListApplicationsResponseDto } from '../dto/list-applications-response.dto';
import { InstructorApplicationResponseDto } from '../dto/instructor-application-response.dto';
import { toInstructorApplicationResponseDto } from '../mappers/instructor-application.mapper';
import { OffsetPaginationMetaDto } from '../../../../common/base-classes/paginated-response.dto';

/**
 * Owns the `InstructorProfile` write path: application submission and the
 * admin approve/reject review flow. The read-heavy analytics query lives in
 * `InstructorAnalyticsService` instead (architecture.md §3).
 */
@Injectable()
export class InstructorApplicationService {
  constructor(
    @Inject(INSTRUCTOR_PROFILE_REPOSITORY)
    private readonly instructorProfileRepository: IInstructorProfileRepository,
    private readonly eventPublisher: EventPublisherService,
  ) {}

  async apply(
    userId: string,
    dto: ApplyInstructorDto,
  ): Promise<InstructorApplicationResponseDto> {
    const profile = await this.instructorProfileRepository.submitApplication(
      userId,
      dto,
    );
    return toInstructorApplicationResponseDto(profile);
  }

  async listApplications(
    query: ListApplicationsQueryDto,
  ): Promise<ListApplicationsResponseDto> {
    const { page, limit, status } = query;
    const { data, total } = await this.instructorProfileRepository.findMany(
      { status },
      page,
      limit,
    );

    return new ListApplicationsResponseDto(
      data.map(toInstructorApplicationResponseDto),
      new OffsetPaginationMetaDto(page, limit, total),
    );
  }

  async approve(
    applicationId: string,
    actorId: string,
  ): Promise<InstructorApplicationResponseDto> {
    const profile = await this.instructorProfileRepository.approve(
      applicationId,
      actorId,
    );

    await this.eventPublisher.publish(
      new InstructorApprovalDecidedEvent(
        profile.id,
        profile.userId,
        'APPROVED',
      ),
    );

    return toInstructorApplicationResponseDto(profile);
  }

  async reject(
    applicationId: string,
    actorId: string,
    reason: string,
  ): Promise<InstructorApplicationResponseDto> {
    const profile = await this.instructorProfileRepository.reject(
      applicationId,
      actorId,
      reason,
    );

    await this.eventPublisher.publish(
      new InstructorApprovalDecidedEvent(
        profile.id,
        profile.userId,
        'REJECTED',
        reason,
      ),
    );

    return toInstructorApplicationResponseDto(profile);
  }
}

import { Inject, Injectable } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import {
  type IInstructorAnalyticsRepository,
  INSTRUCTOR_ANALYTICS_REPOSITORY,
} from '../../domain/repositories/instructor-analytics.repository.interface';
import { InstructorAnalyticsResponseDto } from '../dto/instructor-analytics-response.dto';

/**
 * Read-heavy aggregation query service, kept separate from the
 * `InstructorApplicationService` write path (architecture.md §3).
 */
@Injectable()
export class InstructorAnalyticsService {
  constructor(
    @Inject(INSTRUCTOR_ANALYTICS_REPOSITORY)
    private readonly instructorAnalyticsRepository: IInstructorAnalyticsRepository,
  ) {}

  async getMyAnalytics(
    instructorUserId: string,
  ): Promise<InstructorAnalyticsResponseDto> {
    const analytics =
      await this.instructorAnalyticsRepository.getAnalytics(instructorUserId);

    return plainToInstance(InstructorAnalyticsResponseDto, analytics, {
      excludeExtraneousValues: true,
    });
  }
}

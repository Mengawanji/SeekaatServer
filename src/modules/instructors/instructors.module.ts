import { Module } from '@nestjs/common';
import { QueuesModule } from '../../queues/queues.module';
import { InstructorsController } from './presentation/controllers/instructors.controller';
import { InstructorApplicationService } from './application/services/instructor-application.service';
import { InstructorAnalyticsService } from './application/services/instructor-analytics.service';
import { INSTRUCTOR_PROFILE_REPOSITORY } from './domain/repositories/instructor-profile.repository.interface';
import { InstructorProfileRepository } from './infrastructure/persistence/instructor-profile.repository';
import { INSTRUCTOR_ANALYTICS_REPOSITORY } from './domain/repositories/instructor-analytics.repository.interface';
import { InstructorAnalyticsRepository } from './infrastructure/persistence/instructor-analytics.repository';

@Module({
  imports: [QueuesModule],
  controllers: [InstructorsController],
  providers: [
    InstructorApplicationService,
    InstructorAnalyticsService,
    {
      provide: INSTRUCTOR_PROFILE_REPOSITORY,
      useClass: InstructorProfileRepository,
    },
    {
      provide: INSTRUCTOR_ANALYTICS_REPOSITORY,
      useClass: InstructorAnalyticsRepository,
    },
  ],
})
export class InstructorsModule {}

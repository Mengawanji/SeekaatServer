import { Module } from '@nestjs/common';
import { QueuesModule } from '../../queues/queues.module';
import { UploadsModule } from '../uploads/uploads.module';
import { SectionsController } from './presentation/controllers/sections.controller';
import { LessonsController } from './presentation/controllers/lessons.controller';
import { SectionService } from './application/services/section.service';
import { LessonService } from './application/services/lesson.service';
import { SECTION_REPOSITORY } from './domain/repositories/section.repository.interface';
import { SectionRepository } from './infrastructure/persistence/section.repository';
import { LESSON_REPOSITORY } from './domain/repositories/lesson.repository.interface';
import { LessonRepository } from './infrastructure/persistence/lesson.repository';
import { COURSE_LOOKUP_REPOSITORY } from './domain/repositories/course-lookup.repository.interface';
import { CourseLookupRepository } from './infrastructure/persistence/course-lookup.repository';

@Module({
  // `UploadsModule` exports `ASSET_URL_SIGNER` (dependency-graph.md:
  // `lessons ────► ... uploads`) — used by `LessonService` to sign asset
  // playback URLs for `GET /lessons/:id`.
  imports: [QueuesModule, UploadsModule],
  controllers: [SectionsController, LessonsController],
  providers: [
    SectionService,
    LessonService,
    { provide: SECTION_REPOSITORY, useClass: SectionRepository },
    { provide: LESSON_REPOSITORY, useClass: LessonRepository },
    { provide: COURSE_LOOKUP_REPOSITORY, useClass: CourseLookupRepository },
  ],
})
export class LessonsModule {}

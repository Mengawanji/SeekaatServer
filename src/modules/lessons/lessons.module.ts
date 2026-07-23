import { Module } from '@nestjs/common';
import { QueuesModule } from '../../queues/queues.module';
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
import { ASSET_URL_SIGNER } from './infrastructure/external/cloudfront/asset-url-signer.interface';
import { CloudFrontAssetUrlSigner } from './infrastructure/external/cloudfront/cloudfront-asset-url-signer.service';

@Module({
  imports: [QueuesModule],
  controllers: [SectionsController, LessonsController],
  providers: [
    SectionService,
    LessonService,
    { provide: SECTION_REPOSITORY, useClass: SectionRepository },
    { provide: LESSON_REPOSITORY, useClass: LessonRepository },
    { provide: COURSE_LOOKUP_REPOSITORY, useClass: CourseLookupRepository },
    { provide: ASSET_URL_SIGNER, useClass: CloudFrontAssetUrlSigner },
  ],
})
export class LessonsModule {}

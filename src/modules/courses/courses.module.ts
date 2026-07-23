import { Module } from '@nestjs/common';
import { QueuesModule } from '../../queues/queues.module';
import { CategoriesController } from './presentation/controllers/categories.controller';
import { CoursesController } from './presentation/controllers/courses.controller';
import { ReviewsController } from './presentation/controllers/reviews.controller';
import { CategoryService } from './application/services/category.service';
import { CourseService } from './application/services/course.service';
import { CourseModerationService } from './application/services/course-moderation.service';
import { ReviewService } from './application/services/review.service';
import { CATEGORY_REPOSITORY } from './domain/repositories/category.repository.interface';
import { CategoryRepository } from './infrastructure/persistence/category.repository';
import { COURSE_REPOSITORY } from './domain/repositories/course.repository.interface';
import { CourseRepository } from './infrastructure/persistence/course.repository';
import { REVIEW_REPOSITORY } from './domain/repositories/review.repository.interface';
import { ReviewRepository } from './infrastructure/persistence/review.repository';

@Module({
  imports: [QueuesModule],
  controllers: [CategoriesController, CoursesController, ReviewsController],
  providers: [
    CategoryService,
    CourseService,
    CourseModerationService,
    ReviewService,
    { provide: CATEGORY_REPOSITORY, useClass: CategoryRepository },
    { provide: COURSE_REPOSITORY, useClass: CourseRepository },
    { provide: REVIEW_REPOSITORY, useClass: ReviewRepository },
  ],
})
export class CoursesModule {}

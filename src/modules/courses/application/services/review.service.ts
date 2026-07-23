import { Inject, Injectable } from '@nestjs/common';
import {
  type IReviewRepository,
  REVIEW_REPOSITORY,
} from '../../domain/repositories/review.repository.interface';
import {
  type ICourseRepository,
  COURSE_REPOSITORY,
} from '../../domain/repositories/course.repository.interface';
import { CourseNotFoundException } from '../../domain/exceptions/course-not-found.exception';
import { ReviewNotEligibleException } from '../../domain/exceptions/review-not-eligible.exception';
import { CreateReviewDto } from '../dto/create-review.dto';
import { ListReviewsQueryDto } from '../dto/list-reviews-query.dto';
import { ListReviewsResponseDto } from '../dto/list-reviews-response.dto';
import { ReviewResponseDto } from '../dto/review-response.dto';
import { MessageResponseDto } from '../dto/message-response.dto';
import { toReviewResponseDto } from '../mappers/review.mapper';
import { CursorPaginationMetaDto } from '../../../../common/base-classes/paginated-response.dto';

@Injectable()
export class ReviewService {
  constructor(
    @Inject(REVIEW_REPOSITORY)
    private readonly reviewRepository: IReviewRepository,
    @Inject(COURSE_REPOSITORY)
    private readonly courseRepository: ICourseRepository,
  ) {}

  async create(
    courseId: string,
    studentId: string,
    dto: CreateReviewDto,
  ): Promise<ReviewResponseDto> {
    const course = await this.courseRepository.findById(courseId);
    if (!course) {
      throw new CourseNotFoundException();
    }

    const eligible = await this.reviewRepository.hasPurchaseOrEnrollment(
      studentId,
      courseId,
    );
    if (!eligible) {
      throw new ReviewNotEligibleException();
    }

    const review = await this.reviewRepository.create(courseId, studentId, dto);
    return toReviewResponseDto(review);
  }

  async listByCourse(
    courseId: string,
    query: ListReviewsQueryDto,
  ): Promise<ListReviewsResponseDto> {
    const { data, nextCursor } = await this.reviewRepository.findByCourse(
      courseId,
      query.cursor,
      query.limit,
    );

    return new ListReviewsResponseDto(
      data.map(toReviewResponseDto),
      new CursorPaginationMetaDto(nextCursor),
    );
  }

  async remove(reviewId: string, actorId: string): Promise<MessageResponseDto> {
    await this.reviewRepository.softDelete(reviewId, actorId);
    return new MessageResponseDto('Review removed');
  }
}

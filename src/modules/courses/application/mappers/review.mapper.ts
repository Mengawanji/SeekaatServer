import { plainToInstance } from 'class-transformer';
import { Review } from '@prisma/client';
import { ReviewResponseDto } from '../dto/review-response.dto';

export function toReviewResponseDto(review: Review): ReviewResponseDto {
  return plainToInstance(ReviewResponseDto, review, {
    excludeExtraneousValues: true,
  });
}

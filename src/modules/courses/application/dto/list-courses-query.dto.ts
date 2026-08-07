import { ApiPropertyOptional } from '@nestjs/swagger';
import { CourseLevel, CourseStatus } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Min,
  MaxLength,
} from 'class-validator';
import { OffsetPaginationQueryDto } from '../../../../common/base-classes/pagination-query.dto';

/**
 * `GET /courses [offset]` — public filters: categoryId, level, minPrice,
 * maxPrice, q (Postgres FTS). `instructorId`/`mine`/`status` are
 * permission-guarded in `CourseService.list` (not just validated here): a
 * non-owning, non-admin caller can never use them to see another
 * instructor's non-published courses (api-spec.md).
 */
export class ListCoursesQueryDto extends OffsetPaginationQueryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  categoryId?: string;

  @ApiPropertyOptional({ enum: CourseLevel })
  @IsOptional()
  @IsEnum(CourseLevel)
  level?: CourseLevel;

  @ApiPropertyOptional({ minimum: 0 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  minPrice?: number;

  @ApiPropertyOptional({ minimum: 0 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  maxPrice?: number;

  @ApiPropertyOptional({ description: 'Postgres full-text search term' })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  q?: string;

  @ApiPropertyOptional({
    description:
      "Scope to a specific instructor. Only the owning instructor or an admin may use this to see that instructor's non-published courses; otherwise it behaves as a plain published-course filter.",
  })
  @IsOptional()
  @IsUUID()
  instructorId?: string;

  @ApiPropertyOptional({
    description:
      "Instructor-only: scope to the caller's own courses regardless of status. No effect for unauthenticated/student/admin callers.",
  })
  @IsOptional()
  @Type(() => Boolean)
  @IsBoolean()
  mine?: boolean;

  @ApiPropertyOptional({
    enum: CourseStatus,
    description:
      'Filter by status. Ignored (forced to PUBLISHED) for unauthenticated/student callers and for instructors viewing a catalog that is not their own.',
  })
  @IsOptional()
  @IsEnum(CourseStatus)
  status?: CourseStatus;
}

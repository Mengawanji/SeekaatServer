import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { Role } from '@prisma/client';
import { Roles } from '../../../../decorators/roles.decorator';
import { Public } from '../../../../decorators/public.decorator';
import { CurrentUser } from '../../../../decorators/current-user.decorator';
import { OptionalJwtAuthGuard } from '../../../../guards/optional-jwt-auth.guard';
import type { JwtPayload } from '../../../../common/types/jwt-payload.type';
import { CreateCourseDto } from '../../application/dto/create-course.dto';
import { UpdateCourseDto } from '../../application/dto/update-course.dto';
import { ListCoursesQueryDto } from '../../application/dto/list-courses-query.dto';
import { ListCoursesResponseDto } from '../../application/dto/list-courses-response.dto';
import { RejectCourseDto } from '../../application/dto/reject-course.dto';
import { CourseResponseDto } from '../../application/dto/course-response.dto';
import { CreateReviewDto } from '../../application/dto/create-review.dto';
import { ListReviewsQueryDto } from '../../application/dto/list-reviews-query.dto';
import { ListReviewsResponseDto } from '../../application/dto/list-reviews-response.dto';
import { ReviewResponseDto } from '../../application/dto/review-response.dto';
import { CourseService } from '../../application/services/course.service';
import { CourseModerationService } from '../../application/services/course-moderation.service';
import { ReviewService } from '../../application/services/review.service';

@ApiTags('courses')
@Controller('courses')
export class CoursesController {
  constructor(
    private readonly courseService: CourseService,
    private readonly courseModerationService: CourseModerationService,
    private readonly reviewService: ReviewService,
  ) {}

  @Get()
  @Public()
  @UseGuards(OptionalJwtAuthGuard)
  @ApiOperation({
    summary:
      'Course catalog: list/search PUBLISHED courses (categoryId, level, minPrice, maxPrice, q filters). ' +
      'instructorId/mine/status are permission-guarded: only the owning instructor (mine=true, or instructorId=own id) ' +
      'or an admin can see non-published courses through them',
  })
  @ApiResponse({ status: 200, type: ListCoursesResponseDto })
  list(
    @Query() query: ListCoursesQueryDto,
    @Req() req: Request,
  ): Promise<ListCoursesResponseDto> {
    return this.courseService.list(query, req.user);
  }

  @Post()
  @Roles(Role.INSTRUCTOR)
  @ApiOperation({ summary: 'Create a course; creates status=DRAFT' })
  @ApiResponse({ status: 201, type: CourseResponseDto })
  create(
    @CurrentUser() user: JwtPayload,
    @Body() dto: CreateCourseDto,
  ): Promise<CourseResponseDto> {
    return this.courseService.create(user.sub, dto);
  }

  @Get(':slug')
  @Public()
  @UseGuards(OptionalJwtAuthGuard)
  @ApiOperation({
    summary:
      'Get a course by slug; only PUBLISHED unless the caller is the owning instructor or an admin',
  })
  @ApiResponse({ status: 200, type: CourseResponseDto })
  @ApiResponse({ status: 404, description: 'Course not found' })
  getBySlug(
    @Param('slug') slug: string,
    @Req() req: Request,
  ): Promise<CourseResponseDto> {
    return this.courseService.getBySlug(slug, req.user);
  }

  @Patch(':id')
  @Roles(Role.INSTRUCTOR)
  @ApiOperation({
    summary:
      'Update a course; ownership-checked, blocked while IN_REVIEW until reviewed',
  })
  @ApiResponse({ status: 200, type: CourseResponseDto })
  @ApiResponse({ status: 403, description: 'Caller does not own this course' })
  @ApiResponse({ status: 409, description: 'Course is awaiting review' })
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: JwtPayload,
    @Body() dto: UpdateCourseDto,
  ): Promise<CourseResponseDto> {
    return this.courseService.update(id, user.sub, dto);
  }

  @Post(':id/submit-for-review')
  @HttpCode(HttpStatus.OK)
  @Roles(Role.INSTRUCTOR)
  @ApiOperation({
    summary:
      'DRAFT → IN_REVIEW; requires at least one section with at least one lesson',
  })
  @ApiResponse({ status: 200, type: CourseResponseDto })
  @ApiResponse({ status: 409, description: 'Course is not a draft' })
  @ApiResponse({
    status: 422,
    description: 'Course has no section with a lesson',
  })
  submitForReview(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: JwtPayload,
  ): Promise<CourseResponseDto> {
    return this.courseService.submitForReview(id, user.sub);
  }

  @Patch(':id/approve')
  @Roles(Role.ADMIN)
  @ApiOperation({
    summary:
      'Admin: IN_REVIEW → PUBLISHED, writes AuditLog(COURSE_APPROVED), publishes CoursePublishDecidedEvent',
  })
  @ApiResponse({ status: 200, type: CourseResponseDto })
  @ApiResponse({ status: 404, description: 'Course not found' })
  @ApiResponse({ status: 409, description: 'Course is not awaiting review' })
  approve(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() admin: JwtPayload,
  ): Promise<CourseResponseDto> {
    return this.courseModerationService.approve(id, admin.sub);
  }

  @Patch(':id/reject')
  @Roles(Role.ADMIN)
  @ApiOperation({
    summary:
      'Admin: IN_REVIEW → DRAFT, writes AuditLog(COURSE_REJECTED), publishes CoursePublishDecidedEvent',
  })
  @ApiResponse({ status: 200, type: CourseResponseDto })
  @ApiResponse({ status: 404, description: 'Course not found' })
  @ApiResponse({ status: 409, description: 'Course is not awaiting review' })
  reject(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() admin: JwtPayload,
    @Body() dto: RejectCourseDto,
  ): Promise<CourseResponseDto> {
    return this.courseModerationService.reject(id, admin.sub, dto.reason);
  }

  @Patch(':id/archive')
  @Roles(Role.INSTRUCTOR, Role.ADMIN)
  @ApiOperation({
    summary:
      'PUBLISHED → ARCHIVED; owning instructor or admin, writes AuditLog(COURSE_ARCHIVED)',
  })
  @ApiResponse({ status: 200, type: CourseResponseDto })
  @ApiResponse({ status: 403, description: 'Caller does not own this course' })
  @ApiResponse({ status: 409, description: 'Course is not published' })
  archive(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: JwtPayload,
  ): Promise<CourseResponseDto> {
    return this.courseService.archive(id, { sub: user.sub, role: user.role });
  }

  @Get(':id/reviews')
  @Public()
  @ApiOperation({ summary: 'List reviews for a course' })
  @ApiResponse({ status: 200, type: ListReviewsResponseDto })
  listReviews(
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: ListReviewsQueryDto,
  ): Promise<ListReviewsResponseDto> {
    return this.reviewService.listByCourse(id, query);
  }

  @Post(':id/reviews')
  @ApiOperation({
    summary:
      'Add a review; only if the caller has a completed Purchase or active Enrollment for this course',
  })
  @ApiResponse({ status: 201, type: ReviewResponseDto })
  @ApiResponse({
    status: 403,
    description: 'Caller has not purchased/enrolled in this course',
  })
  @ApiResponse({
    status: 409,
    description: 'Caller has already reviewed this course',
  })
  createReview(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: JwtPayload,
    @Body() dto: CreateReviewDto,
  ): Promise<ReviewResponseDto> {
    return this.reviewService.create(id, user.sub, dto);
  }
}

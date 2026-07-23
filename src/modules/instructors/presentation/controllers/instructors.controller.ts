import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { Roles } from '../../../../decorators/roles.decorator';
import { CurrentUser } from '../../../../decorators/current-user.decorator';
import type { JwtPayload } from '../../../../common/types/jwt-payload.type';
import { ApplyInstructorDto } from '../../application/dto/apply-instructor.dto';
import { ListApplicationsQueryDto } from '../../application/dto/list-applications-query.dto';
import { ListApplicationsResponseDto } from '../../application/dto/list-applications-response.dto';
import { RejectApplicationDto } from '../../application/dto/reject-application.dto';
import { InstructorApplicationResponseDto } from '../../application/dto/instructor-application-response.dto';
import { InstructorAnalyticsResponseDto } from '../../application/dto/instructor-analytics-response.dto';
import { InstructorApplicationService } from '../../application/services/instructor-application.service';
import { InstructorAnalyticsService } from '../../application/services/instructor-analytics.service';

@ApiTags('instructors')
@Controller('instructors')
export class InstructorsController {
  constructor(
    private readonly instructorApplicationService: InstructorApplicationService,
    private readonly instructorAnalyticsService: InstructorAnalyticsService,
  ) {}

  @Post('apply')
  @ApiOperation({
    summary:
      'Apply to become an instructor; creates an InstructorProfile(status=PENDING)',
  })
  @ApiResponse({ status: 201, type: InstructorApplicationResponseDto })
  @ApiResponse({
    status: 409,
    description: 'Already pending review, or already an approved instructor',
  })
  apply(
    @CurrentUser() user: JwtPayload,
    @Body() dto: ApplyInstructorDto,
  ): Promise<InstructorApplicationResponseDto> {
    return this.instructorApplicationService.apply(user.sub, dto);
  }

  @Get('applications')
  @Roles(Role.ADMIN)
  @ApiOperation({
    summary: 'Admin: list instructor applications, filterable by status',
  })
  @ApiResponse({ status: 200, type: ListApplicationsResponseDto })
  @ApiResponse({ status: 403, description: 'Caller is not an admin' })
  listApplications(
    @Query() query: ListApplicationsQueryDto,
  ): Promise<ListApplicationsResponseDto> {
    return this.instructorApplicationService.listApplications(query);
  }

  @Patch('applications/:id/approve')
  @Roles(Role.ADMIN)
  @ApiOperation({
    summary:
      'Admin: approve a pending application, sets role=INSTRUCTOR, writes AuditLog(INSTRUCTOR_APPROVED), publishes InstructorApprovalDecidedEvent',
  })
  @ApiResponse({ status: 200, type: InstructorApplicationResponseDto })
  @ApiResponse({ status: 404, description: 'Application not found' })
  @ApiResponse({ status: 409, description: 'Application already reviewed' })
  approve(
    @Param('id', ParseUUIDPipe) applicationId: string,
    @CurrentUser() admin: JwtPayload,
  ): Promise<InstructorApplicationResponseDto> {
    return this.instructorApplicationService.approve(applicationId, admin.sub);
  }

  @Patch('applications/:id/reject')
  @Roles(Role.ADMIN)
  @ApiOperation({
    summary:
      'Admin: reject a pending application, writes AuditLog(INSTRUCTOR_REJECTED), publishes InstructorApprovalDecidedEvent',
  })
  @ApiResponse({ status: 200, type: InstructorApplicationResponseDto })
  @ApiResponse({ status: 404, description: 'Application not found' })
  @ApiResponse({ status: 409, description: 'Application already reviewed' })
  reject(
    @Param('id', ParseUUIDPipe) applicationId: string,
    @CurrentUser() admin: JwtPayload,
    @Body() dto: RejectApplicationDto,
  ): Promise<InstructorApplicationResponseDto> {
    return this.instructorApplicationService.reject(
      applicationId,
      admin.sub,
      dto.reason,
    );
  }

  @Get('me/analytics')
  @Roles(Role.INSTRUCTOR)
  @ApiOperation({
    summary:
      'Enrollment counts, completion rate, revenue, escalation volume for the current instructor',
  })
  @ApiResponse({ status: 200, type: InstructorAnalyticsResponseDto })
  @ApiResponse({
    status: 403,
    description: 'Caller is not an approved instructor',
  })
  getMyAnalytics(
    @CurrentUser() user: JwtPayload,
  ): Promise<InstructorAnalyticsResponseDto> {
    return this.instructorAnalyticsService.getMyAnalytics(user.sub);
  }
}

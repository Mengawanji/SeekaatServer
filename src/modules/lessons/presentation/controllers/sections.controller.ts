import {
  Body,
  Controller,
  Delete,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
} from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { Roles } from '../../../../decorators/roles.decorator';
import { CurrentUser } from '../../../../decorators/current-user.decorator';
import type { JwtPayload } from '../../../../common/types/jwt-payload.type';
import { CreateSectionDto } from '../../application/dto/create-section.dto';
import { UpdateSectionDto } from '../../application/dto/update-section.dto';
import { SectionResponseDto } from '../../application/dto/section-response.dto';
import { CreateLessonDto } from '../../application/dto/create-lesson.dto';
import { LessonResponseDto } from '../../application/dto/lesson-response.dto';
import { MessageResponseDto } from '../../application/dto/message-response.dto';
import { SectionService } from '../../application/services/section.service';
import { LessonService } from '../../application/services/lesson.service';

@ApiTags('sections')
@Controller()
export class SectionsController {
  constructor(
    private readonly sectionService: SectionService,
    private readonly lessonService: LessonService,
  ) {}

  @Post('courses/:courseId/sections')
  @Roles(Role.INSTRUCTOR)
  @ApiOperation({
    summary: 'Create a section within a course (ownership-checked)',
  })
  @ApiResponse({ status: 201, type: SectionResponseDto })
  @ApiResponse({ status: 403, description: 'Caller does not own this course' })
  create(
    @Param('courseId', ParseUUIDPipe) courseId: string,
    @CurrentUser() user: JwtPayload,
    @Body() dto: CreateSectionDto,
  ): Promise<SectionResponseDto> {
    return this.sectionService.create(courseId, user.sub, dto);
  }

  @Patch('sections/:id')
  @Roles(Role.INSTRUCTOR)
  @ApiOperation({ summary: 'Update a section (ownership-checked)' })
  @ApiResponse({ status: 200, type: SectionResponseDto })
  @ApiResponse({ status: 403, description: 'Caller does not own this section' })
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: JwtPayload,
    @Body() dto: UpdateSectionDto,
  ): Promise<SectionResponseDto> {
    return this.sectionService.update(id, user.sub, dto);
  }

  @Delete('sections/:id')
  @Roles(Role.INSTRUCTOR)
  @ApiOperation({
    summary: 'Delete a section (ownership-checked); cascades to its lessons',
  })
  @ApiResponse({ status: 200, type: MessageResponseDto })
  @ApiResponse({ status: 403, description: 'Caller does not own this section' })
  async remove(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: JwtPayload,
  ): Promise<MessageResponseDto> {
    await this.sectionService.remove(id, user.sub);
    return new MessageResponseDto('Section deleted');
  }

  @Post('sections/:id/lessons')
  @Roles(Role.INSTRUCTOR)
  @ApiOperation({
    summary: 'Create a lesson within a section (ownership-checked)',
  })
  @ApiResponse({ status: 201, type: LessonResponseDto })
  @ApiResponse({ status: 403, description: 'Caller does not own this section' })
  createLesson(
    @Param('id', ParseUUIDPipe) sectionId: string,
    @CurrentUser() user: JwtPayload,
    @Body() dto: CreateLessonDto,
  ): Promise<LessonResponseDto> {
    return this.lessonService.create(sectionId, user.sub, dto);
  }
}

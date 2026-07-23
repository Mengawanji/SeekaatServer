import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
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
import { UpdateLessonDto } from '../../application/dto/update-lesson.dto';
import { LessonResponseDto } from '../../application/dto/lesson-response.dto';
import { MessageResponseDto } from '../../application/dto/message-response.dto';
import { LessonService } from '../../application/services/lesson.service';

@ApiTags('lessons')
@Controller('lessons')
export class LessonsController {
  constructor(private readonly lessonService: LessonService) {}

  @Patch(':id')
  @Roles(Role.INSTRUCTOR)
  @ApiOperation({
    summary:
      'Update a lesson (ownership-checked); content edits recompute contentHash and publish LessonContentUpdatedEvent on an actual change',
  })
  @ApiResponse({ status: 200, type: LessonResponseDto })
  @ApiResponse({ status: 403, description: 'Caller does not own this lesson' })
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: JwtPayload,
    @Body() dto: UpdateLessonDto,
  ): Promise<LessonResponseDto> {
    return this.lessonService.update(id, user.sub, dto);
  }

  @Get(':id')
  @Public()
  @UseGuards(OptionalJwtAuthGuard)
  @ApiOperation({
    summary:
      'Get a lesson; enrolled students, the owning instructor, or an admin — or anyone if isPreview=true. Returns signed CloudFront URLs for assets',
  })
  @ApiResponse({ status: 200, type: LessonResponseDto })
  @ApiResponse({
    status: 403,
    description: 'Caller is not enrolled in this course',
  })
  @ApiResponse({ status: 404, description: 'Lesson not found' })
  getById(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: Request,
  ): Promise<LessonResponseDto> {
    return this.lessonService.getById(id, req.user);
  }

  @Delete(':id')
  @Roles(Role.INSTRUCTOR)
  @ApiOperation({ summary: 'Delete a lesson (ownership-checked)' })
  @ApiResponse({ status: 200, type: MessageResponseDto })
  @ApiResponse({ status: 403, description: 'Caller does not own this lesson' })
  async remove(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: JwtPayload,
  ): Promise<MessageResponseDto> {
    await this.lessonService.remove(id, user.sub);
    return new MessageResponseDto('Lesson deleted');
  }
}

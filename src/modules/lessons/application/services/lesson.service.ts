import { Inject, Injectable } from '@nestjs/common';
import { Role } from '@prisma/client';
import {
  type ILessonRepository,
  LESSON_REPOSITORY,
} from '../../domain/repositories/lesson.repository.interface';
import {
  type ISectionRepository,
  SECTION_REPOSITORY,
} from '../../domain/repositories/section.repository.interface';
import {
  type IAssetUrlSigner,
  ASSET_URL_SIGNER,
} from '../../../uploads/infrastructure/external/cloudfront/asset-url-signer.interface';
import { SectionNotFoundException } from '../../domain/exceptions/section-not-found.exception';
import { LessonNotFoundException } from '../../domain/exceptions/lesson-not-found.exception';
import { LessonAccessDeniedException } from '../../domain/exceptions/lesson-access-denied.exception';
import { OwnershipViolationException } from '../../../../common/exceptions/ownership-violation.exception';
import { LessonContentUpdatedEvent } from '../../domain/events/lesson-content-updated.event';
import { EventPublisherService } from '../../../../queues/producers/event-publisher.service';
import { computeContentHash } from '../../../../utils/content-hash.util';
import { CreateLessonDto } from '../dto/create-lesson.dto';
import { UpdateLessonDto } from '../dto/update-lesson.dto';
import { LessonResponseDto } from '../dto/lesson-response.dto';
import { toLessonResponseDto } from '../mappers/lesson.mapper';

export interface LessonViewer {
  sub: string;
  role: Role;
}

/**
 * Owns Lesson CRUD, `contentHash` recomputation, and the
 * `LessonContentUpdatedEvent` publish decision (implementation-plan.md's
 * Phase 5 exit criterion: exactly one event per meaningful content change).
 */
@Injectable()
export class LessonService {
  constructor(
    @Inject(LESSON_REPOSITORY)
    private readonly lessonRepository: ILessonRepository,
    @Inject(SECTION_REPOSITORY)
    private readonly sectionRepository: ISectionRepository,
    @Inject(ASSET_URL_SIGNER)
    private readonly assetUrlSigner: IAssetUrlSigner,
    private readonly eventPublisher: EventPublisherService,
  ) {}

  async create(
    sectionId: string,
    instructorId: string,
    dto: CreateLessonDto,
  ): Promise<LessonResponseDto> {
    const section = await this.sectionRepository.findByIdWithCourse(sectionId);
    if (!section) {
      throw new SectionNotFoundException();
    }
    if (section.course.instructorId !== instructorId) {
      throw new OwnershipViolationException();
    }

    // A brand-new lesson's content (even empty) is inherently a meaningful
    // change from "did not exist" — always hash it and publish once.
    const contentHash = computeContentHash([dto.textContent ?? '']);
    const lesson = await this.lessonRepository.create({
      sectionId,
      title: dto.title,
      order: dto.order,
      textContent: dto.textContent,
      isPreview: dto.isPreview,
      contentHash,
    });

    await this.eventPublisher.publish(
      new LessonContentUpdatedEvent(lesson.id, section.course.id),
    );

    return toLessonResponseDto({ ...lesson, assets: [] }, this.assetUrlSigner);
  }

  async update(
    lessonId: string,
    instructorId: string,
    dto: UpdateLessonDto,
  ): Promise<LessonResponseDto> {
    const context = await this.lessonRepository.findByIdWithContext(lessonId);
    if (!context) {
      throw new LessonNotFoundException();
    }
    if (context.course.instructorId !== instructorId) {
      throw new OwnershipViolationException();
    }

    let contentHash: string | undefined;
    if (dto.textContent !== undefined) {
      const transcripts =
        await this.lessonRepository.getAssetTranscripts(lessonId);
      const newHash = computeContentHash([dto.textContent, ...transcripts]);
      if (newHash !== context.contentHash) {
        contentHash = newHash;
      }
    }

    const updated = await this.lessonRepository.update(lessonId, {
      title: dto.title,
      order: dto.order,
      textContent: dto.textContent,
      isPreview: dto.isPreview,
      contentHash,
    });

    if (contentHash !== undefined) {
      await this.eventPublisher.publish(
        new LessonContentUpdatedEvent(lessonId, context.course.id),
      );
    }

    return toLessonResponseDto(
      { ...updated, assets: context.assets },
      this.assetUrlSigner,
    );
  }

  async getById(
    lessonId: string,
    viewer: LessonViewer | undefined,
  ): Promise<LessonResponseDto> {
    const context = await this.lessonRepository.findByIdWithContext(lessonId);
    if (!context) {
      throw new LessonNotFoundException();
    }

    if (!(await this.canView(context, viewer))) {
      throw new LessonAccessDeniedException();
    }

    return toLessonResponseDto(context, this.assetUrlSigner);
  }

  async remove(lessonId: string, instructorId: string): Promise<void> {
    const context = await this.lessonRepository.findByIdWithContext(lessonId);
    if (!context) {
      throw new LessonNotFoundException();
    }
    if (context.course.instructorId !== instructorId) {
      throw new OwnershipViolationException();
    }

    await this.lessonRepository.delete(lessonId);
  }

  /**
   * api-spec.md: "🔒 (enrolled) or 🌐 if isPreview=true". Extended (matching
   * `courses`' `GET /:slug` sibling pattern) to also allow the owning
   * instructor and admins to view their own non-preview lesson content.
   */
  private async canView(
    context: {
      isPreview: boolean;
      course: { id: string; instructorId: string };
    },
    viewer: LessonViewer | undefined,
  ): Promise<boolean> {
    if (context.isPreview) {
      return true;
    }
    if (!viewer) {
      return false;
    }
    if (
      viewer.role === Role.ADMIN ||
      viewer.sub === context.course.instructorId
    ) {
      return true;
    }
    return this.lessonRepository.hasEnrollmentOrPurchase(
      viewer.sub,
      context.course.id,
    );
  }
}

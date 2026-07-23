import { Injectable } from '@nestjs/common';
import { Lesson, PurchaseStatus } from '@prisma/client';
import { PrismaService } from '../../../../database/prisma/prisma.service';
import {
  CreateLessonInput,
  ILessonRepository,
  LessonWithContext,
  UpdateLessonInput,
} from '../../domain/repositories/lesson.repository.interface';

@Injectable()
export class LessonRepository implements ILessonRepository {
  constructor(private readonly prisma: PrismaService) {}

  findById(id: string): Promise<Lesson | null> {
    return this.prisma.lesson.findUnique({ where: { id } });
  }

  async findByIdWithContext(id: string): Promise<LessonWithContext | null> {
    const lesson = await this.prisma.lesson.findUnique({
      where: { id },
      include: {
        section: {
          include: { course: { select: { id: true, instructorId: true } } },
        },
        assets: true,
      },
    });
    if (!lesson) {
      return null;
    }

    const { section, assets, ...rest } = lesson;
    return {
      ...rest,
      section: { id: section.id, courseId: section.courseId },
      course: {
        id: section.course.id,
        instructorId: section.course.instructorId,
      },
      assets,
    };
  }

  async create(input: CreateLessonInput): Promise<Lesson> {
    const order =
      input.order ??
      (await this.prisma.lesson.count({
        where: { sectionId: input.sectionId },
      })) + 1;

    return this.prisma.lesson.create({
      data: {
        sectionId: input.sectionId,
        title: input.title,
        order,
        textContent: input.textContent,
        isPreview: input.isPreview,
        contentHash: input.contentHash,
      },
    });
  }

  update(id: string, input: UpdateLessonInput): Promise<Lesson> {
    return this.prisma.lesson.update({
      where: { id },
      data: {
        title: input.title,
        order: input.order,
        textContent: input.textContent,
        isPreview: input.isPreview,
        contentHash: input.contentHash,
      },
    });
  }

  async delete(id: string): Promise<void> {
    await this.prisma.lesson.delete({ where: { id } });
  }

  async getAssetTranscripts(lessonId: string): Promise<string[]> {
    const assets = await this.prisma.asset.findMany({
      where: { lessonId },
      orderBy: { createdAt: 'asc' },
      select: { transcriptText: true },
    });
    return assets.map((asset) => asset.transcriptText ?? '');
  }

  async hasEnrollmentOrPurchase(
    studentId: string,
    courseId: string,
  ): Promise<boolean> {
    const [purchase, enrollment] = await Promise.all([
      this.prisma.purchase.findFirst({
        where: { studentId, courseId, status: PurchaseStatus.COMPLETED },
        select: { id: true },
      }),
      this.prisma.enrollment.findFirst({
        where: { studentId, courseId },
        select: { id: true },
      }),
    ]);
    return !!purchase || !!enrollment;
  }
}

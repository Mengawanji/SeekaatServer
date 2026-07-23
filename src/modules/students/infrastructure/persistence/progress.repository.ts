import { Injectable } from '@nestjs/common';
import { Progress } from '@prisma/client';
import { PrismaService } from '../../../../database/prisma/prisma.service';
import {
  IProgressRepository,
  ProgressUpsertResult,
  UpsertProgressInput,
} from '../../domain/repositories/progress.repository.interface';

@Injectable()
export class ProgressRepository implements IProgressRepository {
  constructor(private readonly prisma: PrismaService) {}

  findByEnrollment(enrollmentId: string): Promise<Progress[]> {
    return this.prisma.progress.findMany({ where: { enrollmentId } });
  }

  async upsertAndCheckCompletion(
    input: UpsertProgressInput,
    totalLessons: number,
  ): Promise<ProgressUpsertResult> {
    return this.prisma.$transaction(async (tx) => {
      const completedAt =
        input.isCompleted === undefined
          ? undefined
          : input.isCompleted
            ? new Date()
            : null;

      const progress = await tx.progress.upsert({
        where: {
          enrollmentId_lessonId: {
            enrollmentId: input.enrollmentId,
            lessonId: input.lessonId,
          },
        },
        create: {
          enrollmentId: input.enrollmentId,
          lessonId: input.lessonId,
          isCompleted: input.isCompleted ?? false,
          lastPositionSec: input.lastPositionSec,
          completedAt: completedAt ?? null,
        },
        update: {
          ...(input.isCompleted !== undefined && {
            isCompleted: input.isCompleted,
            completedAt,
          }),
          ...(input.lastPositionSec !== undefined && {
            lastPositionSec: input.lastPositionSec,
          }),
        },
      });

      let justCompletedEnrollment = false;
      if (input.isCompleted && totalLessons > 0) {
        const completedCount = await tx.progress.count({
          where: { enrollmentId: input.enrollmentId, isCompleted: true },
        });

        if (completedCount >= totalLessons) {
          const enrollment = await tx.enrollment.findUniqueOrThrow({
            where: { id: input.enrollmentId },
          });
          if (!enrollment.completedAt) {
            await tx.enrollment.update({
              where: { id: input.enrollmentId },
              data: { completedAt: new Date() },
            });
            justCompletedEnrollment = true;
          }
        }
      }

      return { progress, justCompletedEnrollment };
    });
  }
}

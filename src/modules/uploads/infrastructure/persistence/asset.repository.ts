import { Injectable } from '@nestjs/common';
import { Asset, AssetStatus, TranscodeJobStatus } from '@prisma/client';
import { PrismaService } from '../../../../database/prisma/prisma.service';
import {
  AssetWithOwnership,
  AssetWithTranscodeJob,
  CreateAssetInput,
  IAssetRepository,
} from '../../domain/repositories/asset.repository.interface';

@Injectable()
export class AssetRepository implements IAssetRepository {
  constructor(private readonly prisma: PrismaService) {}

  create(input: CreateAssetInput): Promise<Asset> {
    return this.prisma.asset.create({
      data: {
        id: input.id,
        lessonId: input.lessonId,
        type: input.type,
        originalKey: input.originalKey,
        mimeType: input.mimeType,
        sizeBytes: input.sizeBytes,
      },
    });
  }

  findById(id: string): Promise<Asset | null> {
    return this.prisma.asset.findUnique({ where: { id } });
  }

  async findByIdWithOwnership(id: string): Promise<AssetWithOwnership | null> {
    const asset = await this.prisma.asset.findUnique({
      where: { id },
      include: {
        lesson: {
          select: {
            section: { select: { course: { select: { instructorId: true } } } },
          },
        },
      },
    });
    if (!asset) {
      return null;
    }
    const { lesson, ...rest } = asset;
    return { ...rest, instructorId: lesson.section.course.instructorId };
  }

  async findByIdWithTranscodeJob(
    id: string,
  ): Promise<AssetWithTranscodeJob | null> {
    const asset = await this.prisma.asset.findUnique({
      where: { id },
      include: {
        transcodeJob: true,
        lesson: {
          select: {
            section: { select: { course: { select: { instructorId: true } } } },
          },
        },
      },
    });
    if (!asset) {
      return null;
    }
    const { lesson, transcodeJob, ...rest } = asset;
    return {
      ...rest,
      transcodeJob,
      instructorId: lesson.section.course.instructorId,
    };
  }

  async startTranscode(assetId: string) {
    const [asset, transcodeJob] = await this.prisma.$transaction([
      this.prisma.asset.update({
        where: { id: assetId },
        data: { status: AssetStatus.PROCESSING },
      }),
      this.prisma.transcodeJob.create({ data: { assetId } }),
    ]);
    return { asset, transcodeJob };
  }

  markReadyDirect(assetId: string, processedKey: string): Promise<Asset> {
    return this.prisma.asset.update({
      where: { id: assetId },
      data: { status: AssetStatus.READY, processedKey },
    });
  }

  async markTranscodeRunning(assetId: string) {
    const current = await this.prisma.transcodeJob.findUniqueOrThrow({
      where: { assetId },
    });
    return this.prisma.transcodeJob.update({
      where: { assetId },
      data: {
        status: TranscodeJobStatus.RUNNING,
        attempts: current.attempts + 1,
        startedAt: new Date(),
      },
    });
  }

  async markTranscodeCompleted(
    assetId: string,
    processedKey: string,
    durationSec: number,
  ): Promise<void> {
    const asset = await this.prisma.asset.findUniqueOrThrow({
      where: { id: assetId },
    });
    await this.prisma.$transaction([
      this.prisma.transcodeJob.update({
        where: { assetId },
        data: { status: TranscodeJobStatus.COMPLETED, completedAt: new Date() },
      }),
      this.prisma.asset.update({
        where: { id: assetId },
        data: { status: AssetStatus.READY, processedKey },
      }),
      this.prisma.lesson.update({
        where: { id: asset.lessonId },
        data: { durationSec },
      }),
    ]);
  }

  async markTranscodeFailedTerminal(
    assetId: string,
    errorMessage: string,
  ): Promise<void> {
    await this.prisma.$transaction([
      this.prisma.transcodeJob.update({
        where: { assetId },
        data: { status: TranscodeJobStatus.FAILED, errorMessage },
      }),
      this.prisma.asset.update({
        where: { id: assetId },
        data: { status: AssetStatus.FAILED },
      }),
    ]);
  }
}

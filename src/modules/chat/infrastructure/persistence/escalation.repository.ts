import { Injectable } from '@nestjs/common';
import { Escalation, EscalationStatus, Prisma } from '@prisma/client';
import { PrismaService } from '../../../../database/prisma/prisma.service';
import {
  CreateEscalationInput,
  EscalationFilters,
  EscalationWithContext,
  IEscalationRepository,
  PaginatedEscalations,
} from '../../domain/repositories/escalation.repository.interface';
import { EscalationNotFoundException } from '../../domain/exceptions/escalation-not-found.exception';
import { EscalationNotOpenException } from '../../domain/exceptions/escalation-not-open.exception';

@Injectable()
export class EscalationRepository implements IEscalationRepository {
  constructor(private readonly prisma: PrismaService) {}

  create(input: CreateEscalationInput): Promise<Escalation> {
    return this.prisma.escalation.create({
      data: {
        messageId: input.messageId,
        courseId: input.courseId,
        instructorId: input.instructorId,
        expiresAt: input.expiresAt,
      },
    });
  }

  async findById(id: string): Promise<EscalationWithContext | null> {
    const escalation = await this.prisma.escalation.findUnique({
      where: { id },
      include: this.conversationInclude(),
    });
    return escalation ? this.withConversationContext(escalation) : null;
  }

  async findByInstructor(
    instructorId: string,
    filters: EscalationFilters,
    page: number,
    limit: number,
  ): Promise<PaginatedEscalations> {
    const where: Prisma.EscalationWhereInput = {
      instructorId,
      status: filters.status,
    };

    const [data, total] = await this.prisma.$transaction([
      this.prisma.escalation.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.escalation.count({ where }),
    ]);

    return { data, total };
  }

  countOpenForConversation(conversationId: string): Promise<number> {
    return this.prisma.escalation.count({
      where: {
        status: EscalationStatus.OPEN,
        message: { conversationId },
      },
    });
  }

  async answer(
    escalationId: string,
    instructorAnswer: string,
  ): Promise<Escalation> {
    await this.assertOpen(escalationId);

    return this.prisma.escalation.update({
      where: { id: escalationId },
      data: {
        status: EscalationStatus.ANSWERED,
        instructorAnswer,
        answeredAt: new Date(),
      },
    });
  }

  async findExpiredOpen(limit: number): Promise<EscalationWithContext[]> {
    const rows = await this.prisma.escalation.findMany({
      where: { status: EscalationStatus.OPEN, expiresAt: { lt: new Date() } },
      include: this.conversationInclude(),
      take: limit,
    });
    return rows.map((row) => this.withConversationContext(row));
  }

  async markExpired(escalationId: string): Promise<Escalation> {
    return this.prisma.escalation.update({
      where: { id: escalationId },
      data: { status: EscalationStatus.EXPIRED },
    });
  }

  private async assertOpen(escalationId: string): Promise<Escalation> {
    const escalation = await this.prisma.escalation.findUnique({
      where: { id: escalationId },
    });
    if (!escalation) {
      throw new EscalationNotFoundException();
    }
    if (escalation.status !== EscalationStatus.OPEN) {
      throw new EscalationNotOpenException();
    }
    return escalation;
  }

  /** Shared join shape for `findById`/`findExpiredOpen` — both need the owning `Conversation`'s (id, studentId, courseId) and `lessonId` via `Message`. */
  private conversationInclude() {
    return {
      message: {
        select: {
          lessonId: true,
          conversation: {
            select: { id: true, studentId: true, courseId: true },
          },
        },
      },
    } satisfies Prisma.EscalationInclude;
  }

  private withConversationContext(
    escalation: Escalation & {
      message: {
        lessonId: string | null;
        conversation: { id: string; studentId: string; courseId: string };
      };
    },
  ): EscalationWithContext {
    const { message, ...rest } = escalation;
    return {
      ...rest,
      conversation: message.conversation,
      messageLessonId: message.lessonId,
    };
  }
}

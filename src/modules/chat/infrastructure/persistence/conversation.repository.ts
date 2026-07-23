import { Injectable } from '@nestjs/common';
import {
  Conversation,
  ConversationStatus,
  EscalationStatus,
} from '@prisma/client';
import { PrismaService } from '../../../../database/prisma/prisma.service';
import {
  ConversationWithCourse,
  IConversationRepository,
} from '../../domain/repositories/conversation.repository.interface';

@Injectable()
export class ConversationRepository implements IConversationRepository {
  constructor(private readonly prisma: PrismaService) {}

  findById(id: string): Promise<Conversation | null> {
    return this.prisma.conversation.findUnique({ where: { id } });
  }

  async findByIdWithCourse(id: string): Promise<ConversationWithCourse | null> {
    const conversation = await this.prisma.conversation.findUnique({
      where: { id },
      include: {
        course: { select: { id: true, title: true, instructorId: true } },
      },
    });
    return conversation;
  }

  getOrCreate(studentId: string, courseId: string): Promise<Conversation> {
    return this.prisma.conversation.upsert({
      where: { studentId_courseId: { studentId, courseId } },
      update: {},
      create: { studentId, courseId },
    });
  }

  async markEscalated(conversationId: string): Promise<void> {
    await this.prisma.conversation.update({
      where: { id: conversationId },
      data: { status: ConversationStatus.ESCALATED },
    });
  }

  async reactivateIfResolved(conversationId: string): Promise<void> {
    const openCount = await this.prisma.escalation.count({
      where: {
        status: EscalationStatus.OPEN,
        message: { conversationId },
      },
    });
    if (openCount === 0) {
      await this.prisma.conversation.update({
        where: { id: conversationId },
        data: { status: ConversationStatus.ACTIVE },
      });
    }
  }
}

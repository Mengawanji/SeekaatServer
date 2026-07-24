import { Escalation, EscalationStatus } from '@prisma/client';

export const ESCALATION_REPOSITORY = Symbol('ESCALATION_REPOSITORY');

export interface CreateEscalationInput {
  messageId: string;
  courseId: string;
  instructorId: string;
  expiresAt: Date;
}

export interface EscalationConversationRef {
  id: string;
  studentId: string;
  courseId: string;
}

export interface EscalationWithContext extends Escalation {
  conversation: EscalationConversationRef;
  /** The linked `Message`'s `lessonId` (nullable — see `EscalationAnsweredEvent`'s doc comment). */
  messageLessonId: string | null;
}

export interface EscalationFilters {
  status?: EscalationStatus;
}

export interface PaginatedEscalations {
  data: Escalation[];
  total: number;
}

export interface IEscalationRepository {
  create(input: CreateEscalationInput): Promise<Escalation>;

  /** Joined through `Message` to the owning `Conversation` — needed to notify the right student/room. */
  findById(id: string): Promise<EscalationWithContext | null>;

  findByInstructor(
    instructorId: string,
    filters: EscalationFilters,
    page: number,
    limit: number,
  ): Promise<PaginatedEscalations>;

  countOpenForConversation(conversationId: string): Promise<number>;

  /**
   * Atomically: `status → ANSWERED`, stores `instructorAnswer`/`answeredAt`.
   * Throws `EscalationNotFoundException` / `EscalationNotOpenException`.
   */
  answer(escalationId: string, instructorAnswer: string): Promise<Escalation>;

  /** `OPEN` escalations past `expiresAt` — the sweep job's expiry scan (database-schema.md §2). Joined context, same as `findById`, so the sweep doesn't need a second lookup per row. */
  findExpiredOpen(limit: number): Promise<EscalationWithContext[]>;

  markExpired(escalationId: string): Promise<Escalation>;
}

import { Conversation } from '@prisma/client';

export const CONVERSATION_REPOSITORY = Symbol('CONVERSATION_REPOSITORY');

export interface ConversationCourseRef {
  id: string;
  title: string;
  instructorId: string;
}

export interface ConversationWithCourse extends Conversation {
  course: ConversationCourseRef;
}

export interface IConversationRepository {
  findById(id: string): Promise<Conversation | null>;

  findByIdWithCourse(id: string): Promise<ConversationWithCourse | null>;

  /** Creates the (studentId, courseId) thread if it doesn't already exist — enforced at the DB level by `@@unique([studentId, courseId])`. */
  getOrCreate(studentId: string, courseId: string): Promise<Conversation>;

  markEscalated(conversationId: string): Promise<void>;

  /** Sets `status` back to `ACTIVE` only if no `OPEN` escalations remain for this conversation; no-op otherwise. */
  reactivateIfResolved(conversationId: string): Promise<void>;
}

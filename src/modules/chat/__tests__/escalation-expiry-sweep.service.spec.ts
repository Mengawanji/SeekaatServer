import { EscalationStatus } from '@prisma/client';
import { EscalationExpirySweepService } from '../application/services/escalation-expiry-sweep.service';
import { IEscalationRepository } from '../domain/repositories/escalation.repository.interface';
import { IConversationRepository } from '../domain/repositories/conversation.repository.interface';
import { EventPublisherService } from '../../../queues/producers/event-publisher.service';
import { EscalationExpiredEvent } from '../domain/events/escalation-expired.event';

describe('EscalationExpirySweepService', () => {
  let service: EscalationExpirySweepService;
  let escalationRepository: jest.Mocked<IEscalationRepository>;
  let conversationRepository: jest.Mocked<IConversationRepository>;
  let eventPublisher: jest.Mocked<EventPublisherService>;

  beforeEach(() => {
    escalationRepository = {
      create: jest.fn(),
      findById: jest.fn(),
      findByInstructor: jest.fn(),
      countOpenForConversation: jest.fn(),
      answer: jest.fn(),
      findExpiredOpen: jest.fn(),
      markExpired: jest.fn(),
    };
    conversationRepository = {
      findById: jest.fn(),
      findByIdWithCourse: jest.fn(),
      getOrCreate: jest.fn(),
      markEscalated: jest.fn(),
      reactivateIfResolved: jest.fn(),
    };
    eventPublisher = {
      publish: jest.fn(),
    } as unknown as jest.Mocked<EventPublisherService>;

    service = new EscalationExpirySweepService(
      escalationRepository,
      conversationRepository,
      eventPublisher,
    );
  });

  it('marks each expired OPEN escalation EXPIRED, reactivates its conversation, and publishes EscalationExpiredEvent per row', async () => {
    escalationRepository.findExpiredOpen.mockResolvedValue([
      {
        id: 'escalation-1',
        messageId: 'message-1',
        courseId: 'course-1',
        instructorId: 'instructor-1',
        status: EscalationStatus.OPEN,
        instructorAnswer: null,
        answeredAt: null,
        expiresAt: new Date(Date.now() - 1000),
        createdAt: new Date(),
        conversation: {
          id: 'conversation-1',
          studentId: 'student-1',
          courseId: 'course-1',
        },
        messageLessonId: 'lesson-1',
      },
      {
        id: 'escalation-2',
        messageId: 'message-2',
        courseId: 'course-2',
        instructorId: 'instructor-2',
        status: EscalationStatus.OPEN,
        instructorAnswer: null,
        answeredAt: null,
        expiresAt: new Date(Date.now() - 1000),
        createdAt: new Date(),
        conversation: {
          id: 'conversation-2',
          studentId: 'student-2',
          courseId: 'course-2',
        },
        messageLessonId: null,
      },
    ]);

    const count = await service.sweepExpired();

    expect(count).toBe(2);
    expect(escalationRepository.markExpired).toHaveBeenCalledWith(
      'escalation-1',
    );
    expect(escalationRepository.markExpired).toHaveBeenCalledWith(
      'escalation-2',
    );
    expect(conversationRepository.reactivateIfResolved).toHaveBeenCalledWith(
      'conversation-1',
    );
    expect(conversationRepository.reactivateIfResolved).toHaveBeenCalledWith(
      'conversation-2',
    );
    expect(eventPublisher.publish).toHaveBeenCalledWith(
      new EscalationExpiredEvent('escalation-1', 'student-1', 'course-1'),
    );
    expect(eventPublisher.publish).toHaveBeenCalledWith(
      new EscalationExpiredEvent('escalation-2', 'student-2', 'course-2'),
    );
  });

  it('returns 0 and does nothing when there is nothing expired', async () => {
    escalationRepository.findExpiredOpen.mockResolvedValue([]);

    const count = await service.sweepExpired();

    expect(count).toBe(0);
    expect(escalationRepository.markExpired).not.toHaveBeenCalled();
    expect(eventPublisher.publish).not.toHaveBeenCalled();
  });
});

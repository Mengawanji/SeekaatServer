import { EscalationStatus } from '@prisma/client';
import { EscalationQueryService } from '../application/services/escalation-query.service';
import { IEscalationRepository } from '../domain/repositories/escalation.repository.interface';

describe('EscalationQueryService', () => {
  let service: EscalationQueryService;
  let escalationRepository: jest.Mocked<IEscalationRepository>;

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

    service = new EscalationQueryService(escalationRepository);
  });

  it("paginates the instructor's escalations, forwarding the status filter", async () => {
    escalationRepository.findByInstructor.mockResolvedValue({
      data: [
        {
          id: 'escalation-1',
          messageId: 'message-1',
          courseId: 'course-1',
          instructorId: 'instructor-1',
          status: EscalationStatus.OPEN,
          instructorAnswer: null,
          answeredAt: null,
          expiresAt: new Date(),
          createdAt: new Date(),
        },
      ],
      total: 1,
    });

    const result = await service.listForInstructor('instructor-1', {
      page: 1,
      limit: 20,
      status: EscalationStatus.OPEN,
    });

    expect(escalationRepository.findByInstructor).toHaveBeenCalledWith(
      'instructor-1',
      { status: EscalationStatus.OPEN },
      1,
      20,
    );
    expect(result.data).toHaveLength(1);
    expect(result.meta.total).toBe(1);
  });
});

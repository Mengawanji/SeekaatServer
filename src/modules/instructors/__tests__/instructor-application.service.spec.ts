import { InstructorApprovalStatus } from '@prisma/client';
import { InstructorApplicationService } from '../application/services/instructor-application.service';
import { IInstructorProfileRepository } from '../domain/repositories/instructor-profile.repository.interface';
import { EventPublisherService } from '../../../queues/producers/event-publisher.service';
import { InstructorApprovalDecidedEvent } from '../domain/events/instructor-approval-decided.event';

describe('InstructorApplicationService', () => {
  let service: InstructorApplicationService;
  let instructorProfileRepository: jest.Mocked<IInstructorProfileRepository>;
  let eventPublisher: jest.Mocked<EventPublisherService>;

  const profile = {
    id: 'profile-1',
    userId: 'user-1',
    bio: 'Experienced educator',
    headline: 'Senior Engineer',
    credentialDocUrl: null,
    status: InstructorApprovalStatus.PENDING,
    reviewedByAdminId: null,
    reviewedAt: null,
    rejectionReason: null,
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  beforeEach(() => {
    instructorProfileRepository = {
      findById: jest.fn(),
      findByUserId: jest.fn(),
      submitApplication: jest.fn(),
      findMany: jest.fn(),
      approve: jest.fn(),
      reject: jest.fn(),
    };
    eventPublisher = {
      publish: jest.fn(),
    } as unknown as jest.Mocked<EventPublisherService>;

    service = new InstructorApplicationService(
      instructorProfileRepository,
      eventPublisher,
    );
  });

  describe('apply', () => {
    it('delegates to the repository and returns the mapped application', async () => {
      instructorProfileRepository.submitApplication.mockResolvedValue(profile);

      const result = await service.apply('user-1', {
        bio: 'Experienced educator',
        headline: 'Senior Engineer',
      });

      expect(
        instructorProfileRepository.submitApplication,
      ).toHaveBeenCalledWith('user-1', {
        bio: 'Experienced educator',
        headline: 'Senior Engineer',
      });
      expect(result.id).toBe('profile-1');
      expect(result.status).toBe(InstructorApprovalStatus.PENDING);
    });
  });

  describe('listApplications', () => {
    it('maps filters/pagination through to the repository and wraps the result in the offset envelope', async () => {
      instructorProfileRepository.findMany.mockResolvedValue({
        data: [
          {
            ...profile,
            applicantEmail: 'ada@example.com',
            applicantFirstName: 'Ada',
            applicantLastName: 'Lovelace',
          },
        ],
        total: 1,
      });

      const result = await service.listApplications({
        page: 1,
        limit: 20,
        status: InstructorApprovalStatus.PENDING,
      });

      expect(instructorProfileRepository.findMany).toHaveBeenCalledWith(
        { status: InstructorApprovalStatus.PENDING },
        1,
        20,
      );
      expect(result.data).toHaveLength(1);
      expect(result.data[0].applicantEmail).toBe('ada@example.com');
      expect(result.meta.total).toBe(1);
    });
  });

  describe('approve', () => {
    it('delegates to the repository and publishes InstructorApprovalDecidedEvent', async () => {
      const approved = {
        ...profile,
        status: InstructorApprovalStatus.APPROVED,
      };
      instructorProfileRepository.approve.mockResolvedValue(approved);

      const result = await service.approve('profile-1', 'admin-1');

      expect(instructorProfileRepository.approve).toHaveBeenCalledWith(
        'profile-1',
        'admin-1',
      );
      expect(eventPublisher.publish).toHaveBeenCalledWith(
        new InstructorApprovalDecidedEvent('profile-1', 'user-1', 'APPROVED'),
      );
      expect(result.status).toBe(InstructorApprovalStatus.APPROVED);
    });

    it('propagates repository errors without publishing an event', async () => {
      const error = new Error('not pending');
      instructorProfileRepository.approve.mockRejectedValue(error);

      await expect(service.approve('profile-1', 'admin-1')).rejects.toThrow(
        error,
      );
      expect(eventPublisher.publish).not.toHaveBeenCalled();
    });
  });

  describe('reject', () => {
    it('delegates to the repository and publishes InstructorApprovalDecidedEvent with the reason', async () => {
      const rejected = {
        ...profile,
        status: InstructorApprovalStatus.REJECTED,
        rejectionReason: 'Insufficient credentials',
      };
      instructorProfileRepository.reject.mockResolvedValue(rejected);

      const result = await service.reject(
        'profile-1',
        'admin-1',
        'Insufficient credentials',
      );

      expect(instructorProfileRepository.reject).toHaveBeenCalledWith(
        'profile-1',
        'admin-1',
        'Insufficient credentials',
      );
      expect(eventPublisher.publish).toHaveBeenCalledWith(
        new InstructorApprovalDecidedEvent(
          'profile-1',
          'user-1',
          'REJECTED',
          'Insufficient credentials',
        ),
      );
      expect(result.status).toBe(InstructorApprovalStatus.REJECTED);
    });
  });
});

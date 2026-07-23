import { EnrollmentService } from '../application/services/enrollment.service';
import { IEnrollmentRepository } from '../domain/repositories/enrollment.repository.interface';

describe('EnrollmentService', () => {
  let service: EnrollmentService;
  let enrollmentRepository: jest.Mocked<IEnrollmentRepository>;

  beforeEach(() => {
    enrollmentRepository = {
      findById: jest.fn(),
      listByStudent: jest.fn(),
      createFromPurchase: jest.fn(),
      findCertificateContext: jest.fn(),
    };

    service = new EnrollmentService(enrollmentRepository);
  });

  describe('listMine', () => {
    it("paginates the student's enrollments with course summaries", async () => {
      const course = {
        id: 'course-1',
        title: 'TypeScript 101',
        slug: 'typescript-101',
        thumbnailUrl: null,
      };
      enrollmentRepository.listByStudent.mockResolvedValue({
        data: [
          {
            id: 'enrollment-1',
            studentId: 'student-1',
            courseId: 'course-1',
            purchaseId: 'purchase-1',
            enrolledAt: new Date(),
            completedAt: null,
            course,
          },
        ],
        total: 1,
      });

      const result = await service.listMine('student-1', {
        page: 1,
        limit: 20,
      });

      expect(enrollmentRepository.listByStudent).toHaveBeenCalledWith(
        'student-1',
        1,
        20,
      );
      expect(result.data).toHaveLength(1);
      expect(result.data[0].course.title).toBe('TypeScript 101');
      expect(result.meta.total).toBe(1);
    });
  });
});

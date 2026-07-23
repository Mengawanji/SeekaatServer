import { InstructorAnalyticsService } from '../application/services/instructor-analytics.service';
import { IInstructorAnalyticsRepository } from '../domain/repositories/instructor-analytics.repository.interface';

describe('InstructorAnalyticsService', () => {
  let service: InstructorAnalyticsService;
  let instructorAnalyticsRepository: jest.Mocked<IInstructorAnalyticsRepository>;

  beforeEach(() => {
    instructorAnalyticsRepository = {
      getAnalytics: jest.fn(),
    };
    service = new InstructorAnalyticsService(instructorAnalyticsRepository);
  });

  it('delegates to the repository and returns the mapped analytics', async () => {
    instructorAnalyticsRepository.getAnalytics.mockResolvedValue({
      totalCourses: 3,
      totalEnrollments: 40,
      completedEnrollments: 10,
      completionRate: 25,
      revenueCents: 500000,
      totalEscalations: 5,
      openEscalations: 2,
    });

    const result = await service.getMyAnalytics('instructor-1');

    expect(instructorAnalyticsRepository.getAnalytics).toHaveBeenCalledWith(
      'instructor-1',
    );
    expect(result).toEqual({
      totalCourses: 3,
      totalEnrollments: 40,
      completedEnrollments: 10,
      completionRate: 25,
      revenueCents: 500000,
      totalEscalations: 5,
      openEscalations: 2,
    });
  });
});

import { AdminOrchestrationService } from '../application/services/admin-orchestration.service';
import { IAdminReportsRepository } from '../domain/repositories/admin-reports.repository.interface';

describe('AdminOrchestrationService', () => {
  let service: AdminOrchestrationService;
  let adminReportsRepository: jest.Mocked<IAdminReportsRepository>;

  beforeEach(() => {
    adminReportsRepository = {
      getOverview: jest.fn(),
    };
    service = new AdminOrchestrationService(adminReportsRepository);
  });

  it('delegates to the repository and returns the mapped overview', async () => {
    adminReportsRepository.getOverview.mockResolvedValue({
      totalUsers: 120,
      activeCourses: 15,
      revenueCents: 750000,
      openEscalations: 4,
    });

    const result = await service.getReportsOverview();

    expect(adminReportsRepository.getOverview).toHaveBeenCalledWith();
    expect(result).toEqual({
      totalUsers: 120,
      activeCourses: 15,
      revenueCents: 750000,
      openEscalations: 4,
    });
  });

  it('returns zeros for an empty platform without throwing', async () => {
    adminReportsRepository.getOverview.mockResolvedValue({
      totalUsers: 0,
      activeCourses: 0,
      revenueCents: 0,
      openEscalations: 0,
    });

    const result = await service.getReportsOverview();

    expect(result).toEqual({
      totalUsers: 0,
      activeCourses: 0,
      revenueCents: 0,
      openEscalations: 0,
    });
  });
});

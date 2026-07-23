import { Role } from '@prisma/client';
import { UserAdminService } from '../application/services/user-admin.service';
import { IUserRepository } from '../domain/repositories/user.repository.interface';

describe('UserAdminService', () => {
  let service: UserAdminService;
  let userRepository: jest.Mocked<IUserRepository>;

  const user = {
    id: 'user-1',
    email: 'student@example.com',
    firstName: 'Ada',
    lastName: 'Lovelace',
    role: Role.STUDENT,
    avatarUrl: null,
    isEmailVerified: true,
    isSuspended: false,
    lastLoginAt: null,
    createdAt: new Date(),
  };

  beforeEach(() => {
    userRepository = {
      findById: jest.fn(),
      updateProfile: jest.fn(),
      updatePasswordHash: jest.fn(),
      findMany: jest.fn(),
      suspend: jest.fn(),
      reinstate: jest.fn(),
    };
    service = new UserAdminService(userRepository);
  });

  describe('listUsers', () => {
    it('maps filters/pagination through to the repository and wraps the result in the offset envelope', async () => {
      userRepository.findMany.mockResolvedValue({
        data: [user as never],
        total: 1,
      });

      const result = await service.listUsers({
        page: 2,
        limit: 10,
        role: Role.STUDENT,
        isSuspended: false,
        search: 'ada',
      });

      expect(userRepository.findMany).toHaveBeenCalledWith(
        { role: Role.STUDENT, isSuspended: false, search: 'ada' },
        2,
        10,
      );
      expect(result.data).toHaveLength(1);
      expect(result.data[0].email).toBe(user.email);
      expect(result.meta).toEqual({
        page: 2,
        limit: 10,
        total: 1,
        totalPages: 1,
      });
    });
  });

  describe('suspendUser', () => {
    it('delegates to the repository and returns the mapped, suspended user', async () => {
      userRepository.suspend.mockResolvedValue({
        ...user,
        isSuspended: true,
      } as never);

      const result = await service.suspendUser('user-1', 'admin-1');

      expect(userRepository.suspend).toHaveBeenCalledWith('user-1', 'admin-1');
      expect(result.isSuspended).toBe(true);
    });
  });

  describe('reinstateUser', () => {
    it('delegates to the repository and returns the mapped, reinstated user', async () => {
      userRepository.reinstate.mockResolvedValue({
        ...user,
        isSuspended: false,
      } as never);

      const result = await service.reinstateUser('user-1', 'admin-1');

      expect(userRepository.reinstate).toHaveBeenCalledWith(
        'user-1',
        'admin-1',
      );
      expect(result.isSuspended).toBe(false);
    });
  });
});

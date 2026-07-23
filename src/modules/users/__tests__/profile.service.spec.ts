import { Role } from '@prisma/client';
import { ProfileService } from '../application/services/profile.service';
import { IUserRepository } from '../domain/repositories/user.repository.interface';
import { UserNotFoundException } from '../domain/exceptions/user-not-found.exception';

describe('ProfileService', () => {
  let service: ProfileService;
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
    service = new ProfileService(userRepository);
  });

  describe('getMe', () => {
    it('throws UserNotFoundException when the user no longer exists', async () => {
      userRepository.findById.mockResolvedValue(null);
      await expect(service.getMe('user-1')).rejects.toThrow(
        UserNotFoundException,
      );
    });

    it('returns the mapped profile, stripping passwordHash', async () => {
      userRepository.findById.mockResolvedValue({
        ...user,
        passwordHash: 'hash',
      } as never);

      const result = await service.getMe('user-1');

      expect(result.email).toBe(user.email);
      expect(
        (result as unknown as { passwordHash?: string }).passwordHash,
      ).toBeUndefined();
    });
  });

  describe('updateMe', () => {
    it('delegates to the repository and returns the updated profile', async () => {
      userRepository.updateProfile.mockResolvedValue({
        ...user,
        firstName: 'Grace',
      } as never);

      const result = await service.updateMe('user-1', {
        firstName: 'Grace',
      });

      expect(userRepository.updateProfile).toHaveBeenCalledWith('user-1', {
        firstName: 'Grace',
      });
      expect(result.firstName).toBe('Grace');
    });
  });
});

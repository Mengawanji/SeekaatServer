import { ChangePasswordService } from '../application/services/change-password.service';
import { IUserRepository } from '../domain/repositories/user.repository.interface';
import { IncorrectCurrentPasswordException } from '../domain/exceptions/incorrect-current-password.exception';
import { UserNotFoundException } from '../domain/exceptions/user-not-found.exception';
import { hashPassword } from '../../../utils/argon2.util';

describe('ChangePasswordService', () => {
  let service: ChangePasswordService;
  let userRepository: jest.Mocked<IUserRepository>;

  beforeEach(() => {
    userRepository = {
      findById: jest.fn(),
      updateProfile: jest.fn(),
      updatePasswordHash: jest.fn(),
      findMany: jest.fn(),
      suspend: jest.fn(),
      reinstate: jest.fn(),
    };
    service = new ChangePasswordService(userRepository);
  });

  it('throws UserNotFoundException when the user no longer exists', async () => {
    userRepository.findById.mockResolvedValue(null);
    await expect(
      service.changePassword('user-1', {
        currentPassword: 'x',
        newPassword: 'NewPass123',
      }),
    ).rejects.toThrow(UserNotFoundException);
  });

  it('throws IncorrectCurrentPasswordException for an OAuth-only account (null passwordHash)', async () => {
    userRepository.findById.mockResolvedValue({
      id: 'user-1',
      passwordHash: null,
    } as never);

    await expect(
      service.changePassword('user-1', {
        currentPassword: 'x',
        newPassword: 'NewPass123',
      }),
    ).rejects.toThrow(IncorrectCurrentPasswordException);
  });

  it('throws IncorrectCurrentPasswordException when the current password does not match', async () => {
    const passwordHash = await hashPassword('the-real-password');
    userRepository.findById.mockResolvedValue({
      id: 'user-1',
      passwordHash,
    } as never);

    await expect(
      service.changePassword('user-1', {
        currentPassword: 'wrong-password',
        newPassword: 'NewPass123',
      }),
    ).rejects.toThrow(IncorrectCurrentPasswordException);
    expect(userRepository.updatePasswordHash).not.toHaveBeenCalled();
  });

  it('hashes and persists the new password when the current password matches', async () => {
    const passwordHash = await hashPassword('the-real-password');
    userRepository.findById.mockResolvedValue({
      id: 'user-1',
      passwordHash,
    } as never);

    const result = await service.changePassword('user-1', {
      currentPassword: 'the-real-password',
      newPassword: 'NewPass123',
    });

    expect(userRepository.updatePasswordHash).toHaveBeenCalledTimes(1);
    const [userId, newHash] = userRepository.updatePasswordHash.mock.calls[0];
    expect(userId).toBe('user-1');
    expect(newHash).not.toBe('NewPass123');
    expect(result.message).toContain('Password updated');
  });
});

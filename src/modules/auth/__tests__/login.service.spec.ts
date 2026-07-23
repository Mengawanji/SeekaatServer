import { Role } from '@prisma/client';
import { LoginService } from '../application/services/login.service';
import { IUserRepository } from '../domain/repositories/user.repository.interface';
import { TokenService } from '../application/services/token.service';
import { InvalidCredentialsException } from '../domain/exceptions/invalid-credentials.exception';
import { AccountSuspendedException } from '../domain/exceptions/account-suspended.exception';
import { hashPassword } from '../../../utils/argon2.util';
import { LoginDto } from '../application/dto/login.dto';

describe('LoginService', () => {
  let service: LoginService;
  let userRepository: jest.Mocked<IUserRepository>;
  let tokenService: jest.Mocked<Pick<TokenService, 'createSession'>>;

  const device = { deviceLabel: 'Chrome', ipAddress: '127.0.0.1' };
  const dto: LoginDto = {
    email: 'student@example.com',
    password: 'Sup3rSecret',
  };

  beforeEach(() => {
    userRepository = {
      create: jest.fn(),
      findByEmail: jest.fn(),
      findById: jest.fn(),
      updatePasswordHash: jest.fn(),
      markEmailVerified: jest.fn(),
      updateLastLoginAt: jest.fn(),
    };
    tokenService = {
      createSession: jest
        .fn()
        .mockResolvedValue({ accessToken: 'access', refreshToken: 'refresh' }),
    };

    service = new LoginService(
      userRepository,
      tokenService as unknown as TokenService,
    );
  });

  it('throws InvalidCredentialsException when the user does not exist', async () => {
    userRepository.findByEmail.mockResolvedValue(null);
    await expect(service.login(dto, device)).rejects.toThrow(
      InvalidCredentialsException,
    );
  });

  it('throws InvalidCredentialsException for an OAuth-only account (null passwordHash)', async () => {
    userRepository.findByEmail.mockResolvedValue({
      id: 'user-1',
      passwordHash: null,
    } as never);
    await expect(service.login(dto, device)).rejects.toThrow(
      InvalidCredentialsException,
    );
  });

  it('throws InvalidCredentialsException when the password does not match', async () => {
    const passwordHash = await hashPassword('a-completely-different-password');
    userRepository.findByEmail.mockResolvedValue({
      id: 'user-1',
      passwordHash,
      isSuspended: false,
    } as never);

    await expect(service.login(dto, device)).rejects.toThrow(
      InvalidCredentialsException,
    );
  });

  it('throws AccountSuspendedException for a suspended user, after verifying the password', async () => {
    const passwordHash = await hashPassword(dto.password);
    userRepository.findByEmail.mockResolvedValue({
      id: 'user-1',
      passwordHash,
      isSuspended: true,
    } as never);

    await expect(service.login(dto, device)).rejects.toThrow(
      AccountSuspendedException,
    );
    expect(userRepository.updateLastLoginAt).not.toHaveBeenCalled();
  });

  it('logs in successfully: updates lastLoginAt and issues a session', async () => {
    const passwordHash = await hashPassword(dto.password);
    userRepository.findByEmail.mockResolvedValue({
      id: 'user-1',
      email: dto.email,
      passwordHash,
      isSuspended: false,
      firstName: 'Ada',
      lastName: 'Lovelace',
      role: Role.STUDENT,
      avatarUrl: null,
      isEmailVerified: true,
      createdAt: new Date(),
    } as never);

    const { response, refreshToken } = await service.login(dto, device);

    expect(userRepository.updateLastLoginAt).toHaveBeenCalledWith('user-1');
    expect(tokenService.createSession).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'user-1' }),
      device,
    );
    expect(response.accessToken).toBe('access');
    expect(refreshToken).toBe('refresh');
    expect(response.user.email).toBe(dto.email);
  });
});

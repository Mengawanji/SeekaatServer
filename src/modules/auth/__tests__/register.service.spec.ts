import { Role } from '@prisma/client';
import { RegisterService } from '../application/services/register.service';
import { IUserRepository } from '../domain/repositories/user.repository.interface';
import { EmailVerificationService } from '../application/services/email-verification.service';
import { EmailAlreadyInUseException } from '../domain/exceptions/email-already-in-use.exception';
import { RegisterDto } from '../application/dto/register.dto';

describe('RegisterService', () => {
  let service: RegisterService;
  let userRepository: jest.Mocked<IUserRepository>;
  let emailVerificationService: jest.Mocked<
    Pick<EmailVerificationService, 'sendVerificationEmail'>
  >;

  const dto: RegisterDto = {
    email: 'new@example.com',
    password: 'Sup3rSecret',
    firstName: 'Ada',
    lastName: 'Lovelace',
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
    emailVerificationService = { sendVerificationEmail: jest.fn() };

    service = new RegisterService(
      userRepository,
      emailVerificationService as unknown as EmailVerificationService,
    );
  });

  it('throws EmailAlreadyInUseException when the email is taken', async () => {
    userRepository.findByEmail.mockResolvedValue({ id: 'existing' } as never);

    await expect(service.register(dto)).rejects.toThrow(
      EmailAlreadyInUseException,
    );
    expect(userRepository.create).not.toHaveBeenCalled();
  });

  it('creates a STUDENT user with a hashed password and sends a verification email', async () => {
    userRepository.findByEmail.mockResolvedValue(null);
    userRepository.create.mockResolvedValue({
      id: 'user-1',
      email: dto.email,
      firstName: dto.firstName,
      lastName: dto.lastName,
      role: Role.STUDENT,
      avatarUrl: null,
      isEmailVerified: false,
      createdAt: new Date(),
    } as never);

    const result = await service.register(dto);

    const createArg = userRepository.create.mock.calls[0][0];
    expect(createArg.email).toBe(dto.email);
    expect(createArg.passwordHash).not.toBe(dto.password);
    expect(createArg.passwordHash).toEqual(expect.any(String));

    expect(emailVerificationService.sendVerificationEmail).toHaveBeenCalledWith(
      'user-1',
      dto.email,
    );
    expect(result.user.email).toBe(dto.email);
    expect(
      (result.user as unknown as { passwordHash?: string }).passwordHash,
    ).toBeUndefined();
    expect(result.message).toContain('Registration successful');
  });
});

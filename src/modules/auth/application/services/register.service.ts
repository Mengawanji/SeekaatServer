import { Inject, Injectable } from '@nestjs/common';
import { hashPassword } from '../../../../utils/argon2.util';
import {
  type IUserRepository,
  USER_REPOSITORY,
} from '../../domain/repositories/user.repository.interface';
import { EmailAlreadyInUseException } from '../../domain/exceptions/email-already-in-use.exception';
import { RegisterDto } from '../dto/register.dto';
import { toUserResponseDto } from '../mappers/user.mapper';
import { RegisterResponseDto } from '../dto/auth-response.dto';
import { EmailVerificationService } from './email-verification.service';

@Injectable()
export class RegisterService {
  constructor(
    @Inject(USER_REPOSITORY) private readonly userRepository: IUserRepository,
    private readonly emailVerificationService: EmailVerificationService,
  ) {}

  async register(dto: RegisterDto): Promise<RegisterResponseDto> {
    const existing = await this.userRepository.findByEmail(dto.email);
    if (existing) {
      throw new EmailAlreadyInUseException();
    }

    const passwordHash = await hashPassword(dto.password);
    const user = await this.userRepository.create({
      email: dto.email,
      passwordHash,
      firstName: dto.firstName,
      lastName: dto.lastName,
    });

    await this.emailVerificationService.sendVerificationEmail(
      user.id,
      user.email,
    );

    return new RegisterResponseDto(
      'Registration successful. Please check your email to verify your account.',
      toUserResponseDto(user),
    );
  }
}

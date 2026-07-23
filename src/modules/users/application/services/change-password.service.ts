import { Inject, Injectable } from '@nestjs/common';
import { hashPassword, verifyPassword } from '../../../../utils/argon2.util';
import {
  type IUserRepository,
  USER_REPOSITORY,
} from '../../domain/repositories/user.repository.interface';
import { IncorrectCurrentPasswordException } from '../../domain/exceptions/incorrect-current-password.exception';
import { UserNotFoundException } from '../../domain/exceptions/user-not-found.exception';
import { ChangePasswordDto } from '../dto/change-password.dto';
import { MessageResponseDto } from '../dto/message-response.dto';

@Injectable()
export class ChangePasswordService {
  constructor(
    @Inject(USER_REPOSITORY) private readonly userRepository: IUserRepository,
  ) {}

  async changePassword(
    userId: string,
    dto: ChangePasswordDto,
  ): Promise<MessageResponseDto> {
    const user = await this.userRepository.findById(userId);
    if (!user) {
      throw new UserNotFoundException();
    }

    // OAuth-only accounts (`passwordHash: null`) have no current password to
    // match against — api-spec.md documents this endpoint as requiring one.
    if (!user.passwordHash) {
      throw new IncorrectCurrentPasswordException();
    }

    const matches = await verifyPassword(
      user.passwordHash,
      dto.currentPassword,
    );
    if (!matches) {
      throw new IncorrectCurrentPasswordException();
    }

    const newPasswordHash = await hashPassword(dto.newPassword);
    await this.userRepository.updatePasswordHash(userId, newPasswordHash);

    return new MessageResponseDto('Password updated successfully.');
  }
}

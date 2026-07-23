import { Inject, Injectable } from '@nestjs/common';
import {
  type IUserRepository,
  USER_REPOSITORY,
} from '../../domain/repositories/user.repository.interface';
import { ListUsersQueryDto } from '../dto/list-users-query.dto';
import { ListUsersResponseDto } from '../dto/list-users-response.dto';
import { UserResponseDto } from '../dto/user-response.dto';
import { toUserResponseDto } from '../mappers/user.mapper';
import { OffsetPaginationMetaDto } from '../../../../common/base-classes/paginated-response.dto';

@Injectable()
export class UserAdminService {
  constructor(
    @Inject(USER_REPOSITORY) private readonly userRepository: IUserRepository,
  ) {}

  async listUsers(query: ListUsersQueryDto): Promise<ListUsersResponseDto> {
    const { page, limit, role, isSuspended, search } = query;
    const { data, total } = await this.userRepository.findMany(
      { role, isSuspended, search },
      page,
      limit,
    );

    return new ListUsersResponseDto(
      data.map(toUserResponseDto),
      new OffsetPaginationMetaDto(page, limit, total),
    );
  }

  async suspendUser(
    targetId: string,
    actorId: string,
  ): Promise<UserResponseDto> {
    const user = await this.userRepository.suspend(targetId, actorId);
    return toUserResponseDto(user);
  }

  async reinstateUser(
    targetId: string,
    actorId: string,
  ): Promise<UserResponseDto> {
    const user = await this.userRepository.reinstate(targetId, actorId);
    return toUserResponseDto(user);
  }
}

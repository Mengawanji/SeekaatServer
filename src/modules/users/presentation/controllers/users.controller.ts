import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Query,
} from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { Roles } from '../../../../decorators/roles.decorator';
import { CurrentUser } from '../../../../decorators/current-user.decorator';
import type { JwtPayload } from '../../../../common/types/jwt-payload.type';
import { UpdateProfileDto } from '../../application/dto/update-profile.dto';
import { ChangePasswordDto } from '../../application/dto/change-password.dto';
import { ListUsersQueryDto } from '../../application/dto/list-users-query.dto';
import { ListUsersResponseDto } from '../../application/dto/list-users-response.dto';
import { MessageResponseDto } from '../../application/dto/message-response.dto';
import { UserResponseDto } from '../../application/dto/user-response.dto';
import { ProfileService } from '../../application/services/profile.service';
import { ChangePasswordService } from '../../application/services/change-password.service';
import { UserAdminService } from '../../application/services/user-admin.service';

@ApiTags('users')
@Controller('users')
export class UsersController {
  constructor(
    private readonly profileService: ProfileService,
    private readonly changePasswordService: ChangePasswordService,
    private readonly userAdminService: UserAdminService,
  ) {}

  @Get('me')
  @ApiOperation({ summary: "Get the current user's profile" })
  @ApiResponse({ status: 200, type: UserResponseDto })
  @ApiResponse({ status: 404, description: 'User not found' })
  getMe(@CurrentUser() user: JwtPayload): Promise<UserResponseDto> {
    return this.profileService.getMe(user.sub);
  }

  @Patch('me')
  @ApiOperation({
    summary:
      "Update the current user's profile (profile fields only, not role/email)",
  })
  @ApiResponse({ status: 200, type: UserResponseDto })
  @ApiResponse({ status: 400, description: 'Validation failed' })
  updateMe(
    @CurrentUser() user: JwtPayload,
    @Body() dto: UpdateProfileDto,
  ): Promise<UserResponseDto> {
    return this.profileService.updateMe(user.sub, dto);
  }

  @Patch('me/password')
  @ApiOperation({
    summary: "Change the current user's password (requires current password)",
  })
  @ApiResponse({ status: 200, type: MessageResponseDto })
  @ApiResponse({ status: 401, description: 'Current password is incorrect' })
  @HttpCode(HttpStatus.OK)
  changePassword(
    @CurrentUser() user: JwtPayload,
    @Body() dto: ChangePasswordDto,
  ): Promise<MessageResponseDto> {
    return this.changePasswordService.changePassword(user.sub, dto);
  }

  @Get()
  @Roles(Role.ADMIN)
  @ApiOperation({
    summary: 'Admin: list users, filterable by role/isSuspended/search',
  })
  @ApiResponse({ status: 200, type: ListUsersResponseDto })
  @ApiResponse({ status: 403, description: 'Caller is not an admin' })
  listUsers(@Query() query: ListUsersQueryDto): Promise<ListUsersResponseDto> {
    return this.userAdminService.listUsers(query);
  }

  @Patch(':id/suspend')
  @Roles(Role.ADMIN)
  @ApiOperation({
    summary: 'Admin: suspend a user; writes an AuditLog(USER_SUSPENDED) row',
  })
  @ApiResponse({ status: 200, type: UserResponseDto })
  @ApiResponse({ status: 404, description: 'User not found' })
  suspend(
    @Param('id', ParseUUIDPipe) targetId: string,
    @CurrentUser() admin: JwtPayload,
  ): Promise<UserResponseDto> {
    return this.userAdminService.suspendUser(targetId, admin.sub);
  }

  @Patch(':id/reinstate')
  @Roles(Role.ADMIN)
  @ApiOperation({
    summary:
      'Admin: reinstate a suspended user; writes an AuditLog(USER_REINSTATED) row',
  })
  @ApiResponse({ status: 200, type: UserResponseDto })
  @ApiResponse({ status: 404, description: 'User not found' })
  reinstate(
    @Param('id', ParseUUIDPipe) targetId: string,
    @CurrentUser() admin: JwtPayload,
  ): Promise<UserResponseDto> {
    return this.userAdminService.reinstateUser(targetId, admin.sub);
  }
}

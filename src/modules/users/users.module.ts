import { Module } from '@nestjs/common';
import { UsersController } from './presentation/controllers/users.controller';
import { ProfileService } from './application/services/profile.service';
import { ChangePasswordService } from './application/services/change-password.service';
import { UserAdminService } from './application/services/user-admin.service';
import { USER_REPOSITORY } from './domain/repositories/user.repository.interface';
import { UserRepository } from './infrastructure/persistence/user.repository';

@Module({
  controllers: [UsersController],
  providers: [
    ProfileService,
    ChangePasswordService,
    UserAdminService,
    { provide: USER_REPOSITORY, useClass: UserRepository },
  ],
})
export class UsersModule {}

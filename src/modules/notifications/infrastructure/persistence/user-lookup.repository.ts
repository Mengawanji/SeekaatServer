import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../../database/prisma/prisma.service';
import {
  IUserLookupRepository,
  NotificationRecipient,
} from '../../domain/repositories/user-lookup.repository.interface';

@Injectable()
export class UserLookupRepository implements IUserLookupRepository {
  constructor(private readonly prisma: PrismaService) {}

  async findRecipientById(
    userId: string,
  ): Promise<NotificationRecipient | null> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { email: true, firstName: true },
    });
    return user;
  }
}

import { Injectable } from '@nestjs/common';
import { AuditAction, Prisma, User } from '@prisma/client';
import { PrismaService } from '../../../../database/prisma/prisma.service';
import {
  IUserRepository,
  PaginatedUsers,
  UpdateProfileInput,
  UserListFilters,
} from '../../domain/repositories/user.repository.interface';
import { UserNotFoundException } from '../../domain/exceptions/user-not-found.exception';

/** Polymorphic AuditLog.targetType — see database-schema.md §1. */
const AUDIT_TARGET_TYPE_USER = 'User';

@Injectable()
export class UserRepository implements IUserRepository {
  constructor(private readonly prisma: PrismaService) {}

  findById(id: string): Promise<User | null> {
    return this.prisma.user.findFirst({ where: { id, deletedAt: null } });
  }

  updateProfile(id: string, input: UpdateProfileInput): Promise<User> {
    return this.prisma.user.update({
      where: { id },
      data: {
        firstName: input.firstName,
        lastName: input.lastName,
        avatarUrl: input.avatarUrl,
      },
    });
  }

  async updatePasswordHash(id: string, passwordHash: string): Promise<void> {
    await this.prisma.user.update({ where: { id }, data: { passwordHash } });
  }

  async findMany(
    filters: UserListFilters,
    page: number,
    limit: number,
  ): Promise<PaginatedUsers> {
    const where: Prisma.UserWhereInput = {
      deletedAt: null,
      role: filters.role,
      isSuspended: filters.isSuspended,
      ...(filters.search && {
        OR: [
          { email: { contains: filters.search, mode: 'insensitive' } },
          { firstName: { contains: filters.search, mode: 'insensitive' } },
          { lastName: { contains: filters.search, mode: 'insensitive' } },
        ],
      }),
    };

    const [data, total] = await this.prisma.$transaction([
      this.prisma.user.findMany({
        where,
        skip: (page - 1) * limit,
        take: limit,
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.user.count({ where }),
    ]);

    return { data, total };
  }

  async suspend(targetId: string, actorId: string): Promise<User> {
    const target = await this.findById(targetId);
    if (!target) {
      throw new UserNotFoundException();
    }

    const [updated] = await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: targetId },
        data: { isSuspended: true },
      }),
      this.prisma.auditLog.create({
        data: {
          action: AuditAction.USER_SUSPENDED,
          actorId,
          targetId,
          targetType: AUDIT_TARGET_TYPE_USER,
          metadata: { targetEmail: target.email },
        },
      }),
    ]);
    return updated;
  }

  async reinstate(targetId: string, actorId: string): Promise<User> {
    const target = await this.findById(targetId);
    if (!target) {
      throw new UserNotFoundException();
    }

    const [updated] = await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: targetId },
        data: { isSuspended: false },
      }),
      this.prisma.auditLog.create({
        data: {
          action: AuditAction.USER_REINSTATED,
          actorId,
          targetId,
          targetType: AUDIT_TARGET_TYPE_USER,
          metadata: { targetEmail: target.email },
        },
      }),
    ]);
    return updated;
  }
}

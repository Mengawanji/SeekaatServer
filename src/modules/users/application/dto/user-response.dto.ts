import { ApiProperty } from '@nestjs/swagger';
import { Exclude, Expose } from 'class-transformer';
import { Role } from '@prisma/client';

/** `@Exclude()` + explicit `@Expose()` so `passwordHash` can never leak into a response (coding-standards.md §1). */
@Exclude()
export class UserResponseDto {
  @Expose()
  @ApiProperty()
  id: string;

  @Expose()
  @ApiProperty()
  email: string;

  @Expose()
  @ApiProperty()
  firstName: string;

  @Expose()
  @ApiProperty()
  lastName: string;

  @Expose()
  @ApiProperty({ enum: Role })
  role: Role;

  @Expose()
  @ApiProperty({ nullable: true, type: String })
  avatarUrl: string | null;

  @Expose()
  @ApiProperty()
  isEmailVerified: boolean;

  @Expose()
  @ApiProperty()
  isSuspended: boolean;

  @Expose()
  @ApiProperty({ nullable: true, type: String })
  lastLoginAt: Date | null;

  @Expose()
  @ApiProperty()
  createdAt: Date;
}

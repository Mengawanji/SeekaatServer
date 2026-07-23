import { ApiProperty } from '@nestjs/swagger';
import { Exclude, Expose } from 'class-transformer';
import { Role } from '@prisma/client';

/**
 * `@Exclude()` at the class level + explicit `@Expose()` per field is the
 * enforcement mechanism coding-standards.md §1 requires so `passwordHash`
 * (and any other internal column) can never leak into a response, even if a
 * future field is added to `User` without a mapper update.
 */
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
  createdAt: Date;
}

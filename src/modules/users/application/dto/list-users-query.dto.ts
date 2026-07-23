import { ApiPropertyOptional } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';
import { OffsetPaginationQueryDto } from '../../../../common/base-classes/pagination-query.dto';

/** `GET /users [offset]` — filters: role, isSuspended, search (api-spec.md). */
export class ListUsersQueryDto extends OffsetPaginationQueryDto {
  @ApiPropertyOptional({ enum: Role })
  @IsOptional()
  @IsEnum(Role)
  role?: Role;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Boolean)
  @IsBoolean()
  isSuspended?: boolean;

  @ApiPropertyOptional({
    description: 'Case-insensitive match against email/first/last name',
  })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  search?: string;
}

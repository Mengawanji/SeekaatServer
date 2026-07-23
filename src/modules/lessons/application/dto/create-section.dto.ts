import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Min,
  MaxLength,
} from 'class-validator';

/** `POST /courses/:courseId/sections` body (api-spec.md). */
export class CreateSectionDto {
  @ApiProperty({ maxLength: 200 })
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  title: string;

  @ApiPropertyOptional({
    minimum: 1,
    description: 'Defaults to appending at the end of the course',
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  order?: number;
}

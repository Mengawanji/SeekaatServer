import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, MaxLength } from 'class-validator';

/**
 * `POST /instructors/apply` body. `credentialDocUrl` is a plain string (S3
 * key or URL) rather than a multipart upload: `uploads` (Phase 6) isn't
 * built yet and `instructors` has no module dependency on it
 * (dependency-graph.md), so the credential file itself is expected to have
 * already been placed somewhere reachable by this URL before applying.
 */
export class ApplyInstructorDto {
  @ApiPropertyOptional({ maxLength: 2000 })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  bio?: string;

  @ApiPropertyOptional({ maxLength: 200 })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  headline?: string;

  @ApiPropertyOptional({
    description: 'URL or S3 key of the uploaded credentials/ID document',
  })
  @IsOptional()
  @IsString()
  @MaxLength(2048)
  credentialDocUrl?: string;
}

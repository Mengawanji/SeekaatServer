import { ApiProperty } from '@nestjs/swagger';
import { Exclude, Expose } from 'class-transformer';
import { TranscodeJobStatus } from '@prisma/client';

@Exclude()
export class TranscodeJobResponseDto {
  @Expose()
  @ApiProperty({ enum: TranscodeJobStatus })
  status: TranscodeJobStatus;

  @Expose()
  @ApiProperty()
  attempts: number;

  @Expose()
  @ApiProperty({ nullable: true, type: String })
  errorMessage: string | null;

  @Expose()
  @ApiProperty({ nullable: true, type: String })
  startedAt: Date | null;

  @Expose()
  @ApiProperty({ nullable: true, type: String })
  completedAt: Date | null;
}

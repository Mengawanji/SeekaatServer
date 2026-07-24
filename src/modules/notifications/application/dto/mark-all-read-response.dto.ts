import { ApiProperty } from '@nestjs/swagger';

/** `PATCH /notifications/read-all` (api-spec.md). */
export class MarkAllReadResponseDto {
  @ApiProperty({ description: 'Number of notifications marked read' })
  count: number;

  constructor(count: number) {
    this.count = count;
  }
}

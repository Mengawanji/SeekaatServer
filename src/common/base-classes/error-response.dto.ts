import { ApiProperty } from '@nestjs/swagger';

/** Standard error envelope shape produced by the global exception filter (api-spec.md). */
export class ErrorResponseDto {
  @ApiProperty() statusCode: number;
  @ApiProperty() error: string;
  @ApiProperty({
    type: [String],
    description: 'Single message or array of validation messages',
  })
  message: string | string[];
  @ApiProperty() path: string;
  @ApiProperty() timestamp: string;
  @ApiProperty() correlationId: string;
}

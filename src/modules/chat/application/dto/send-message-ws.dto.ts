import {
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';

/** `Client → Server` event `message:send` payload (api-spec.md's WebSocket table; rate-limited, strict tier). */
export class SendMessageWsDto {
  @IsUUID()
  conversationId: string;

  @IsOptional()
  @IsUUID()
  lessonId?: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(4000)
  content: string;
}

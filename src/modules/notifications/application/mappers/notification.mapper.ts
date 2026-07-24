import { plainToInstance } from 'class-transformer';
import { Notification } from '@prisma/client';
import { NotificationResponseDto } from '../dto/notification-response.dto';

export function toNotificationResponseDto(
  notification: Notification,
): NotificationResponseDto {
  return plainToInstance(NotificationResponseDto, notification, {
    excludeExtraneousValues: true,
  });
}

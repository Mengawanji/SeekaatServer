import { plainToInstance } from 'class-transformer';
import { Bookmark } from '@prisma/client';
import { BookmarkResponseDto } from '../dto/bookmark-response.dto';

export function toBookmarkResponseDto(bookmark: Bookmark): BookmarkResponseDto {
  return plainToInstance(BookmarkResponseDto, bookmark, {
    excludeExtraneousValues: true,
  });
}

import { ApiProperty } from '@nestjs/swagger';
import { Exclude, Expose } from 'class-transformer';

/**
 * One lesson entry inside `GET /courses/:courseId/curriculum`. Deliberately
 * excludes `textContent`/`assets` (those require `GET /lessons/:id`, which
 * enforces real per-lesson access) — `locked` tells the client whether to
 * render the lock icon and skip linking into the player for this lesson.
 */
@Exclude()
export class CurriculumLessonDto {
  @Expose()
  @ApiProperty()
  id: string;

  @Expose()
  @ApiProperty()
  title: string;

  @Expose()
  @ApiProperty()
  order: number;

  @Expose()
  @ApiProperty()
  isPreview: boolean;

  @Expose()
  @ApiProperty({ nullable: true, type: Number })
  durationSec: number | null;

  @Expose()
  @ApiProperty({
    description:
      'True when the caller is neither enrolled/purchased, the owning instructor, nor an admin, and the lesson is not isPreview',
  })
  locked: boolean;
}

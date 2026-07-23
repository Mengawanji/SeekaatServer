import { plainToInstance } from 'class-transformer';
import { Note } from '@prisma/client';
import { NoteResponseDto } from '../dto/note-response.dto';

export function toNoteResponseDto(note: Note): NoteResponseDto {
  return plainToInstance(NoteResponseDto, note, {
    excludeExtraneousValues: true,
  });
}

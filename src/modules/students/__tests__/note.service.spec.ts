import { NoteService } from '../application/services/note.service';
import { INoteRepository } from '../domain/repositories/note.repository.interface';
import { EnrollmentAccessService } from '../application/services/enrollment-access.service';
import { LessonNotFoundException } from '../domain/exceptions/lesson-not-found.exception';

describe('NoteService', () => {
  let service: NoteService;
  let noteRepository: jest.Mocked<INoteRepository>;
  let enrollmentAccessService: jest.Mocked<EnrollmentAccessService>;

  const baseEnrollment = {
    id: 'enrollment-1',
    studentId: 'student-1',
    courseId: 'course-1',
    purchaseId: 'purchase-1',
    enrolledAt: new Date(),
    completedAt: null,
  };

  beforeEach(() => {
    noteRepository = {
      create: jest.fn(),
      findByEnrollment: jest.fn(),
    };
    enrollmentAccessService = {
      requireOwnedEnrollment: jest.fn().mockResolvedValue(baseEnrollment),
      requireLessonInCourse: jest.fn().mockResolvedValue(undefined),
    } as unknown as jest.Mocked<EnrollmentAccessService>;

    service = new NoteService(noteRepository, enrollmentAccessService);
  });

  describe('create', () => {
    it('propagates LessonNotFoundException when the lesson is not part of the course', async () => {
      enrollmentAccessService.requireLessonInCourse.mockRejectedValue(
        new LessonNotFoundException(),
      );

      await expect(
        service.create('enrollment-1', 'student-1', {
          lessonId: 'lesson-x',
          content: 'note body',
        }),
      ).rejects.toThrow(LessonNotFoundException);
      expect(noteRepository.create).not.toHaveBeenCalled();
    });

    it('creates the note once ownership and lesson-in-course are validated', async () => {
      noteRepository.create.mockResolvedValue({
        id: 'note-1',
        enrollmentId: 'enrollment-1',
        lessonId: 'lesson-1',
        content: 'note body',
        timestampSec: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      });

      const result = await service.create('enrollment-1', 'student-1', {
        lessonId: 'lesson-1',
        content: 'note body',
      });

      expect(noteRepository.create).toHaveBeenCalledWith({
        enrollmentId: 'enrollment-1',
        lessonId: 'lesson-1',
        content: 'note body',
        timestampSec: undefined,
      });
      expect(result.id).toBe('note-1');
    });
  });

  describe('listByEnrollment', () => {
    it('returns a cursor-paginated response', async () => {
      noteRepository.findByEnrollment.mockResolvedValue({
        data: [],
        nextCursor: 'note-9',
      });

      const result = await service.listByEnrollment(
        'enrollment-1',
        'student-1',
        {
          limit: 20,
        },
      );

      expect(result.data).toHaveLength(0);
      expect(result.meta.nextCursor).toBe('note-9');
    });
  });
});

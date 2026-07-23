import { Asset, Lesson } from '@prisma/client';

export const LESSON_REPOSITORY = Symbol('LESSON_REPOSITORY');

export interface CreateLessonInput {
  sectionId: string;
  title: string;
  order?: number;
  textContent?: string;
  isPreview?: boolean;
  /** Precomputed by the service (application layer owns the hash/event decision). */
  contentHash: string | null;
}

export interface UpdateLessonInput {
  title?: string;
  order?: number;
  textContent?: string;
  isPreview?: boolean;
  /** Only set by the service when `textContent` was provided; omitted otherwise. */
  contentHash?: string;
}

export interface LessonWithContext extends Lesson {
  section: { id: string; courseId: string };
  course: { id: string; instructorId: string };
  assets: Asset[];
}

export interface ILessonRepository {
  findById(id: string): Promise<Lesson | null>;
  /** Includes the parent section/course and the lesson's assets — used by every service method. */
  findByIdWithContext(id: string): Promise<LessonWithContext | null>;
  /** Auto-assigns `order = count + 1` when `input.order` is omitted. */
  create(input: CreateLessonInput): Promise<Lesson>;
  update(id: string, input: UpdateLessonInput): Promise<Lesson>;
  delete(id: string): Promise<void>;
  /** Existing (non-null) `transcriptText` values for the lesson's assets, in `chunkIndex`-free creation order — feeds the contentHash formula (database-schema.md §1). */
  getAssetTranscripts(lessonId: string): Promise<string[]>;
  /** A completed `Purchase` or an `Enrollment` row for (studentId, courseId) — reused visibility check, same as `courses`' review eligibility (api-spec.md). */
  hasEnrollmentOrPurchase(
    studentId: string,
    courseId: string,
  ): Promise<boolean>;
}

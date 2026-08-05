import { Lesson, Section } from '@prisma/client';

export const SECTION_REPOSITORY = Symbol('SECTION_REPOSITORY');

export interface CreateSectionInput {
  courseId: string;
  title: string;
  order?: number;
}

export interface UpdateSectionInput {
  title?: string;
  order?: number;
}

export interface SectionWithCourse extends Section {
  course: { id: string; instructorId: string };
}

export interface SectionWithLessons extends Section {
  lessons: Lesson[];
}

export interface ISectionRepository {
  findById(id: string): Promise<Section | null>;
  /** Includes the parent course's `instructorId`, for the service layer's ownership check. */
  findByIdWithCourse(id: string): Promise<SectionWithCourse | null>;
  /** Auto-assigns `order = count + 1` when `input.order` is omitted. */
  create(input: CreateSectionInput): Promise<Section>;
  update(id: string, input: UpdateSectionInput): Promise<Section>;
  /** Cascades to the section's lessons at the DB level (`onDelete: Cascade`). */
  delete(id: string): Promise<void>;
  /** All of a course's sections with their lessons, both ordered by `order` asc — feeds `GET /courses/:courseId/curriculum`. */
  findByCourseWithLessons(courseId: string): Promise<SectionWithLessons[]>;
}

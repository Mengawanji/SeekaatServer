import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../../database/prisma/prisma.service';
import {
  ICourseLessonLookupRepository,
  LessonContent,
} from '../../domain/repositories/course-lesson-lookup.repository.interface';

@Injectable()
export class CourseLessonLookupRepository implements ICourseLessonLookupRepository {
  constructor(private readonly prisma: PrismaService) {}

  async findLessonIdsByCourse(courseId: string): Promise<string[]> {
    const lessons = await this.prisma.lesson.findMany({
      where: { section: { courseId } },
      select: { id: true },
    });
    return lessons.map((lesson) => lesson.id);
  }

  async findLessonContent(lessonId: string): Promise<LessonContent | null> {
    const lesson = await this.prisma.lesson.findUnique({
      where: { id: lessonId },
      select: {
        id: true,
        textContent: true,
        section: { select: { courseId: true } },
        assets: { select: { transcriptText: true } },
      },
    });
    if (!lesson) {
      return null;
    }
    return this.toLessonContent(lesson);
  }

  async findLessonsContentByCourse(courseId: string): Promise<LessonContent[]> {
    const lessons = await this.prisma.lesson.findMany({
      where: { section: { courseId } },
      select: {
        id: true,
        textContent: true,
        section: { select: { courseId: true } },
        assets: { select: { transcriptText: true } },
      },
    });
    return lessons.map((lesson) => this.toLessonContent(lesson));
  }

  private toLessonContent(lesson: {
    id: string;
    textContent: string | null;
    section: { courseId: string };
    assets: { transcriptText: string | null }[];
  }): LessonContent {
    return {
      id: lesson.id,
      courseId: lesson.section.courseId,
      textContent: lesson.textContent,
      transcripts: lesson.assets.map((asset) => asset.transcriptText ?? ''),
    };
  }
}

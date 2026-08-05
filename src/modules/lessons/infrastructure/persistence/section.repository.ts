import { Injectable } from '@nestjs/common';
import { Section } from '@prisma/client';
import { PrismaService } from '../../../../database/prisma/prisma.service';
import {
  CreateSectionInput,
  ISectionRepository,
  SectionWithCourse,
  SectionWithLessons,
  UpdateSectionInput,
} from '../../domain/repositories/section.repository.interface';

@Injectable()
export class SectionRepository implements ISectionRepository {
  constructor(private readonly prisma: PrismaService) {}

  findById(id: string): Promise<Section | null> {
    return this.prisma.section.findUnique({ where: { id } });
  }

  async findByIdWithCourse(id: string): Promise<SectionWithCourse | null> {
    const section = await this.prisma.section.findUnique({
      where: { id },
      include: { course: { select: { id: true, instructorId: true } } },
    });
    return section;
  }

  async create(input: CreateSectionInput): Promise<Section> {
    const order =
      input.order ??
      (await this.prisma.section.count({
        where: { courseId: input.courseId },
      })) + 1;

    return this.prisma.section.create({
      data: { courseId: input.courseId, title: input.title, order },
    });
  }

  update(id: string, input: UpdateSectionInput): Promise<Section> {
    return this.prisma.section.update({
      where: { id },
      data: { title: input.title, order: input.order },
    });
  }

  async delete(id: string): Promise<void> {
    await this.prisma.section.delete({ where: { id } });
  }

  findByCourseWithLessons(courseId: string): Promise<SectionWithLessons[]> {
    return this.prisma.section.findMany({
      where: { courseId },
      orderBy: { order: 'asc' },
      include: { lessons: { orderBy: { order: 'asc' } } },
    });
  }
}

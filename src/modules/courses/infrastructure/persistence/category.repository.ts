import { Injectable } from '@nestjs/common';
import { Category } from '@prisma/client';
import { PrismaService } from '../../../../database/prisma/prisma.service';
import { slugify } from '../../../../utils/slugify.util';
import {
  CreateCategoryInput,
  ICategoryRepository,
} from '../../domain/repositories/category.repository.interface';
import { CategoryNameAlreadyExistsException } from '../../domain/exceptions/category-name-already-exists.exception';

const MAX_SLUG_ATTEMPTS = 20;

@Injectable()
export class CategoryRepository implements ICategoryRepository {
  constructor(private readonly prisma: PrismaService) {}

  findAll(): Promise<Category[]> {
    return this.prisma.category.findMany({ orderBy: { name: 'asc' } });
  }

  findById(id: string): Promise<Category | null> {
    return this.prisma.category.findUnique({ where: { id } });
  }

  findByName(name: string): Promise<Category | null> {
    return this.prisma.category.findUnique({ where: { name } });
  }

  async create(input: CreateCategoryInput): Promise<Category> {
    const existing = await this.findByName(input.name);
    if (existing) {
      throw new CategoryNameAlreadyExistsException();
    }

    const slug = await this.generateUniqueSlug(input.name);
    return this.prisma.category.create({
      data: { name: input.name, description: input.description, slug },
    });
  }

  private async generateUniqueSlug(name: string): Promise<string> {
    const base = slugify(name);
    for (let attempt = 0; attempt < MAX_SLUG_ATTEMPTS; attempt++) {
      const candidate = attempt === 0 ? base : `${base}-${attempt + 1}`;
      const collision = await this.prisma.category.findUnique({
        where: { slug: candidate },
      });
      if (!collision) {
        return candidate;
      }
    }
    throw new Error(
      `Could not generate a unique category slug from "${name}" after ${MAX_SLUG_ATTEMPTS} attempts`,
    );
  }
}

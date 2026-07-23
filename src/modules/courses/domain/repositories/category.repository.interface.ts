import { Category } from '@prisma/client';

export const CATEGORY_REPOSITORY = Symbol('CATEGORY_REPOSITORY');

export interface CreateCategoryInput {
  name: string;
  description?: string;
}

export interface ICategoryRepository {
  findAll(): Promise<Category[]>;
  findById(id: string): Promise<Category | null>;
  findByName(name: string): Promise<Category | null>;
  /** Derives a unique slug from `name` internally; throws `CategoryNameAlreadyExistsException` on a name conflict. */
  create(input: CreateCategoryInput): Promise<Category>;
}

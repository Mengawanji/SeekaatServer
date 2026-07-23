import { Inject, Injectable } from '@nestjs/common';
import {
  type ICategoryRepository,
  CATEGORY_REPOSITORY,
} from '../../domain/repositories/category.repository.interface';
import { CreateCategoryDto } from '../dto/create-category.dto';
import { CategoryResponseDto } from '../dto/category-response.dto';
import { toCategoryResponseDto } from '../mappers/category.mapper';

@Injectable()
export class CategoryService {
  constructor(
    @Inject(CATEGORY_REPOSITORY)
    private readonly categoryRepository: ICategoryRepository,
  ) {}

  async listCategories(): Promise<CategoryResponseDto[]> {
    const categories = await this.categoryRepository.findAll();
    return categories.map(toCategoryResponseDto);
  }

  async createCategory(dto: CreateCategoryDto): Promise<CategoryResponseDto> {
    const category = await this.categoryRepository.create(dto);
    return toCategoryResponseDto(category);
  }
}

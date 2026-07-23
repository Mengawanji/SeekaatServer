import { Body, Controller, Get, Post } from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { Roles } from '../../../../decorators/roles.decorator';
import { Public } from '../../../../decorators/public.decorator';
import { CreateCategoryDto } from '../../application/dto/create-category.dto';
import { CategoryResponseDto } from '../../application/dto/category-response.dto';
import { CategoryService } from '../../application/services/category.service';

@ApiTags('categories')
@Controller('categories')
export class CategoriesController {
  constructor(private readonly categoryService: CategoryService) {}

  @Get()
  @Public()
  @ApiOperation({ summary: 'List all course categories' })
  @ApiResponse({ status: 200, type: [CategoryResponseDto] })
  list(): Promise<CategoryResponseDto[]> {
    return this.categoryService.listCategories();
  }

  @Post()
  @Roles(Role.ADMIN)
  @ApiOperation({ summary: 'Admin: create a course category' })
  @ApiResponse({ status: 201, type: CategoryResponseDto })
  @ApiResponse({
    status: 409,
    description: 'A category with this name already exists',
  })
  create(@Body() dto: CreateCategoryDto): Promise<CategoryResponseDto> {
    return this.categoryService.createCategory(dto);
  }
}

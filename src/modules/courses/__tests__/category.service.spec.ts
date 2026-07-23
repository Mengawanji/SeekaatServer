import { CategoryService } from '../application/services/category.service';
import { ICategoryRepository } from '../domain/repositories/category.repository.interface';

describe('CategoryService', () => {
  let service: CategoryService;
  let categoryRepository: jest.Mocked<ICategoryRepository>;

  const category = {
    id: 'category-1',
    name: 'Web Development',
    slug: 'web-development',
    description: 'Everything web',
    createdAt: new Date(),
  };

  beforeEach(() => {
    categoryRepository = {
      findAll: jest.fn(),
      findById: jest.fn(),
      findByName: jest.fn(),
      create: jest.fn(),
    };
    service = new CategoryService(categoryRepository);
  });

  describe('listCategories', () => {
    it('delegates to the repository and maps the results', async () => {
      categoryRepository.findAll.mockResolvedValue([category]);

      const result = await service.listCategories();

      expect(categoryRepository.findAll).toHaveBeenCalled();
      expect(result).toHaveLength(1);
      expect(result[0].slug).toBe('web-development');
    });
  });

  describe('createCategory', () => {
    it('delegates to the repository and returns the mapped category', async () => {
      categoryRepository.create.mockResolvedValue(category);

      const result = await service.createCategory({
        name: 'Web Development',
        description: 'Everything web',
      });

      expect(categoryRepository.create).toHaveBeenCalledWith({
        name: 'Web Development',
        description: 'Everything web',
      });
      expect(result.id).toBe('category-1');
    });
  });
});

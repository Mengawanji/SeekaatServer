import { PurchaseCompletedConsumer } from '../application/events/purchase-completed.consumer';
import { IEnrollmentRepository } from '../domain/repositories/enrollment.repository.interface';

describe('PurchaseCompletedConsumer', () => {
  let consumer: PurchaseCompletedConsumer;
  let enrollmentRepository: jest.Mocked<IEnrollmentRepository>;

  beforeEach(() => {
    enrollmentRepository = {
      findById: jest.fn(),
      listByStudent: jest.fn(),
      createFromPurchase: jest.fn(),
      findCertificateContext: jest.fn(),
    };

    consumer = new PurchaseCompletedConsumer(enrollmentRepository);
  });

  it('creates an Enrollment from the purchase payload', async () => {
    enrollmentRepository.createFromPurchase.mockResolvedValue({
      id: 'enrollment-1',
      studentId: 'student-1',
      courseId: 'course-1',
      purchaseId: 'purchase-1',
      enrolledAt: new Date(),
      completedAt: null,
    });

    await consumer.handlePurchaseCompleted({
      purchaseId: 'purchase-1',
      studentId: 'student-1',
      courseId: 'course-1',
    });

    expect(enrollmentRepository.createFromPurchase).toHaveBeenCalledWith({
      studentId: 'student-1',
      courseId: 'course-1',
      purchaseId: 'purchase-1',
    });
  });

  it('is idempotent: a redelivered event resolves to the same already-created enrollment without throwing', async () => {
    const existing = {
      id: 'enrollment-1',
      studentId: 'student-1',
      courseId: 'course-1',
      purchaseId: 'purchase-1',
      enrolledAt: new Date(),
      completedAt: null,
    };
    // Mirrors what EnrollmentRepository.createFromPurchase does internally
    // on a P2002 collision — returns the pre-existing row instead of throwing.
    enrollmentRepository.createFromPurchase.mockResolvedValue(existing);

    await expect(
      consumer.handlePurchaseCompleted({
        purchaseId: 'purchase-1',
        studentId: 'student-1',
        courseId: 'course-1',
      }),
    ).resolves.toBeUndefined();
  });
});

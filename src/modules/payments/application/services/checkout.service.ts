import { Inject, Injectable } from '@nestjs/common';
import {
  type IPurchaseRepository,
  PURCHASE_REPOSITORY,
} from '../../domain/repositories/purchase.repository.interface';
import {
  type ICourseLookupRepository,
  COURSE_LOOKUP_REPOSITORY,
} from '../../domain/repositories/course-lookup.repository.interface';
import {
  type IPaymentGateway,
  PAYMENT_GATEWAY,
} from '../../infrastructure/external/stripe/payment-gateway.interface';
import { CourseNotFoundException } from '../../domain/exceptions/course-not-found.exception';
import { CourseAlreadyPurchasedException } from '../../domain/exceptions/course-already-purchased.exception';
import { AppConfigService } from '../../../../config/app-config.service';
import { CreateCheckoutSessionDto } from '../dto/create-checkout-session.dto';
import { CheckoutSessionResponseDto } from '../dto/checkout-session-response.dto';

const DEFAULT_CURRENCY = 'usd';

@Injectable()
export class CheckoutService {
  constructor(
    @Inject(PURCHASE_REPOSITORY)
    private readonly purchaseRepository: IPurchaseRepository,
    @Inject(COURSE_LOOKUP_REPOSITORY)
    private readonly courseLookupRepository: ICourseLookupRepository,
    @Inject(PAYMENT_GATEWAY)
    private readonly paymentGateway: IPaymentGateway,
    private readonly appConfig: AppConfigService,
  ) {}

  async createCheckoutSession(
    studentId: string,
    studentEmail: string,
    dto: CreateCheckoutSessionDto,
  ): Promise<CheckoutSessionResponseDto> {
    const course = await this.courseLookupRepository.findPurchasableById(
      dto.courseId,
    );
    if (!course) {
      throw new CourseNotFoundException();
    }

    const alreadyPurchased = await this.purchaseRepository.hasCompletedPurchase(
      studentId,
      dto.courseId,
    );
    if (alreadyPurchased) {
      throw new CourseAlreadyPurchasedException();
    }

    const purchase = await this.purchaseRepository.createPending({
      studentId,
      courseId: dto.courseId,
      amountCents: course.priceCents,
      currency: DEFAULT_CURRENCY,
    });

    const { frontendUrl } = this.appConfig;
    const session = await this.paymentGateway.createCheckoutSession({
      purchaseId: purchase.id,
      courseTitle: course.title,
      amountCents: course.priceCents,
      currency: DEFAULT_CURRENCY,
      customerEmail: studentEmail,
      successUrl: `${frontendUrl}/checkout/success?session_id={CHECKOUT_SESSION_ID}`,
      cancelUrl: `${frontendUrl}/checkout/cancel`,
    });

    await this.purchaseRepository.attachCheckoutSession(
      purchase.id,
      session.id,
    );

    return new CheckoutSessionResponseDto(purchase.id, session.id, session.url);
  }
}

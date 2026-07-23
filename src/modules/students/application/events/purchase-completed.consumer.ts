import { Inject, Injectable, Logger } from '@nestjs/common';
import { RabbitSubscribe } from '@golevelup/nestjs-rabbitmq';
import {
  EVENTS_EXCHANGE,
  PURCHASE_COMPLETED_QUEUE,
  PURCHASE_COMPLETED_ROUTING_KEY,
} from '../../../../queues/config/rabbitmq.constants';
import {
  type IEnrollmentRepository,
  ENROLLMENT_REPOSITORY,
} from '../../domain/repositories/enrollment.repository.interface';
import type { PurchaseCompletedEventPayload } from './purchase-completed.event';

/**
 * Consumes `PurchaseCompletedEvent` (dependency-graph.md: published by
 * `payments`, Phase 8 — stubbed contract, see `purchase-completed.event.ts`).
 * Creates the `Enrollment`. Registered inside `StudentsModule` (runs in the
 * API process), not `jobs/`/`WorkerModule` — unlike the FFmpeg transcode
 * consumer, this handler is a single fast, idempotent DB write with no
 * CPU-heavy or long-running work, so it doesn't need the separate worker
 * process's isolation (coding-standards.md §10 reserves that specifically
 * for "FFmpeg transcode + embedding jobs").
 */
@Injectable()
export class PurchaseCompletedConsumer {
  private readonly logger = new Logger(PurchaseCompletedConsumer.name);

  constructor(
    @Inject(ENROLLMENT_REPOSITORY)
    private readonly enrollmentRepository: IEnrollmentRepository,
  ) {}

  @RabbitSubscribe({
    exchange: EVENTS_EXCHANGE,
    routingKey: PURCHASE_COMPLETED_ROUTING_KEY,
    queue: PURCHASE_COMPLETED_QUEUE,
  })
  async handlePurchaseCompleted(
    payload: PurchaseCompletedEventPayload,
  ): Promise<void> {
    const enrollment = await this.enrollmentRepository.createFromPurchase({
      studentId: payload.studentId,
      courseId: payload.courseId,
      purchaseId: payload.purchaseId,
    });
    this.logger.log(
      `Enrollment ${enrollment.id} ready for purchase ${payload.purchaseId}`,
    );
  }
}

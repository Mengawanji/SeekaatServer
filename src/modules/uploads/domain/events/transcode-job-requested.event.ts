import { DomainEvent } from '../../../../queues/producers/domain-event.interface';
import { TRANSCODE_ROUTING_KEY } from '../../../../queues/config/rabbitmq.constants';

/**
 * NOT a cross-module domain event (it has no entry in dependency-graph.md's
 * event table) — it's `uploads`' own internal work-queue message, produced
 * by the API process (`POST /uploads/:assetId/complete`) and consumed by
 * the transcode worker process (`jobs/transcode-worker/`), both owned by
 * this same bounded context.
 */
export class TranscodeJobRequestedEvent implements DomainEvent {
  readonly routingKey = TRANSCODE_ROUTING_KEY;

  constructor(readonly assetId: string) {}
}

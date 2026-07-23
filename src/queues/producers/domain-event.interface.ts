/**
 * Contract for any cross-module domain event published to `EVENTS_EXCHANGE`
 * (dependency-graph.md's event table). `routingKey` drives the topic-exchange
 * binding a consuming module registers against; keep it stable once a
 * consumer exists.
 */
export interface DomainEvent {
  readonly routingKey: string;
}

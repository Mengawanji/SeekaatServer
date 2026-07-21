import { AsyncLocalStorage } from 'node:async_hooks';

/**
 * Lets any log line anywhere in a request's call stack pick up the current
 * correlation ID without threading it through every function signature
 * (coding-standards.md §6: "attached to all log lines for that request").
 */
export const correlationIdStorage = new AsyncLocalStorage<string>();

export function getCorrelationId(): string | undefined {
  return correlationIdStorage.getStore();
}

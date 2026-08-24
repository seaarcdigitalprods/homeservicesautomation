/**
 * Provider abstractions for external services. Each subdirectory exposes a
 * provider interface, a real implementation, a constructor-based test double,
 * and a lazily-initialized singleton factory (`get*Provider`) that selects the
 * test double when `NODE_ENV=test`.
 *
 * Feature code should depend on the interfaces (e.g. `AIProvider`) and obtain
 * instances via the factories, or accept a provider as a parameter for full
 * testability (dependency injection).
 */
export * from './ai';
export * from './email';
export * from './sms';
export * from './storage';
export * from './voice';

// The package root exposes the domain layer; every other layer has its own subpath.
export * from './domain/index.js';
// The event store port (issue #27) is exported from the root until the domain barrel re-exports it.
export * from './domain/events/event-store.js';

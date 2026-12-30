# Architecture Decision Records

Each file records one decision: what was decided, why, and what it costs.

| ADR | Decision | Status |
|-----|----------|--------|
| [0001](0001-release-0-2-0-builds-every-layer.md) | Release 0.2.0 builds every layer | Accepted |
| [0002](0002-buses-are-application-ports-with-in-memory-adapters.md) | Command, query and event buses are application ports with in-memory adapters | Accepted |
| [0003](0003-handlers-fail-with-typed-exceptions.md) | Handlers return their value and fail with typed exceptions | Accepted |
| [0004](0004-in-memory-repositories-and-criteria-evaluator.md) | Infrastructure ships in-memory repositories and a Criteria evaluator | Accepted |
| [0005](0005-errors-are-rfc-9457-problem-details.md) | Error responses are RFC 9457 Problem Details | Accepted |
| [0006](0006-http-status-comes-from-a-per-context-registry.md) | The HTTP status of each exception comes from a per-context registry | Accepted |
| [0007](0007-input-is-validated-through-standard-schema.md) | Request input is validated through Standard Schema | Accepted |
| [0008](0008-criteria-in-the-query-string-uses-brackets.md) | A Criteria travels in the query string with bracket notation | Accepted |
| [0009](0009-presentation-ships-errors-pagination-and-request-state.md) | Presentation ships a Problem Details client, a pagination view model and a request state | Accepted |
| [0010](0010-the-kit-defines-how-to-work.md) | The kit defines how to work, not the infrastructure | Accepted |
| [0011](0011-releases-0-3-0-to-0-8-0-rebuild-nestjs-kit.md) | Releases 0.3.0 to 0.8.0 rebuild nestjs-kit in six steps | Accepted |
| [0012](0012-entities-event-envelope-and-an-injected-clock.md) | Entities, a full event envelope and an injected clock | Accepted |
| [0013](0013-the-kit-ports-the-value-objects-of-nestjs-kit.md) | The kit ports the value objects of nestjs-kit, except the password | Accepted |
| [0014](0014-buses-take-middleware-and-carry-an-execution-context.md) | Buses take middleware and carry an execution context | Accepted |
| [0015](0015-persistence-unit-of-work-event-store-and-snapshots.md) | Persistence goes through a unit of work, a mapper, an event store and snapshots | Accepted |
| [0016](0016-integration-events-travel-through-an-outbox-and-an-inbox.md) | Integration events travel through an outbox and an inbox | Accepted |
| [0017](0017-resilience-retries-circuit-breaker-timeout-cache-and-health.md) | Resilience ships a circuit breaker, a timeout, a cache and health indicators | Accepted |
| [0018](0018-observability-goes-through-logger-and-metrics-ports.md) | Observability goes through logger and metrics ports | Accepted |
| [0019](0019-projections-rebuild-from-the-global-stream-sagas-wait-for-design.md) | Projections rebuild from the global stream; sagas wait for their design | Accepted |
| [0020](0020-transport-and-presentation-edges.md) | Transport and presentation carry auth, correlation, idempotency and health | Accepted |
| [0021](0021-graphql-and-mcp-ship-as-subpaths-with-optional-peers.md) | GraphQL and MCP ship as subpaths with optional peer dependencies | Accepted |
| [0022](0022-mcp-tool-failures-are-results-that-hide-internals.md) | An MCP tool failure is a result that hides internals | Accepted |
| [0023](0023-locale-timezone-and-ip-follow-their-standards.md) | Locale, timezone and IP follow their standards, not nestjs-kit's rules | Accepted |
| [0024](0024-the-inbox-claims-a-message-before-the-work-runs.md) | The inbox claims a message before the work runs | Accepted |
| [0025](0025-mcp-tool-failures-carry-the-invalid-fields.md) | An invalid MCP tool call says which fields are wrong | Accepted |
| [0026](0026-a-phone-number-needs-its-country-code.md) | A phone number needs its country code, and only separators are removed | Accepted |
| [0027](0027-a-url-value-object-holds-a-valid-http-url.md) | A URL value object holds a valid http or https URL | Accepted |
| [0028](0028-the-logger-port-has-a-debug-level.md) | The logger port has a debug level | Accepted |
| [0029](0029-each-problem-of-an-invalid-request-has-a-code.md) | Each problem of an invalid request can carry a code | Accepted |
| [0030](0030-graphql-criteria-need-a-field-registry.md) | The GraphQL criteria input needs a field registry | Accepted |
| [0031](0031-the-application-logs-the-errors-it-maps.md) | The application logs the errors the kit maps | Accepted |
| [0032](0032-a-filter-field-declares-its-type-in-the-registry.md) | A filter field declares its type in the registry | Accepted |
| [0033](0033-the-server-must-set-its-page-size-limits.md) | The server must set its page size limits | Accepted |
| [0034](0034-a-command-says-which-fields-of-its-input-are-wrong.md) | A command says which fields of its input are wrong | Accepted |
| [0035](0035-grpc-errors-follow-the-error-model-of-google.md) | gRPC errors follow the error model of Google | Accepted |
| [0036](0036-trpc-errors-carry-the-problem-of-the-kit.md) | A tRPC error carries the problem of the kit | Accepted |
| [0037](0037-a-job-is-an-order-for-one-worker.md) | A job is an order for one worker, with its own port | Accepted |
| [0038](0038-the-aggregate-fills-in-the-envelope-of-its-events.md) | The aggregate fills in the envelope of its events | Accepted |

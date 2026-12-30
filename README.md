# @jsisques/ddd-kit

[![npm version](https://img.shields.io/npm/v/@jsisques/ddd-kit)](https://www.npmjs.com/package/@jsisques/ddd-kit)

Framework-free DDD building blocks for TypeScript: aggregate root with domain events, value objects, criteria and paginated results.

The kit defines how to work: the contracts, base classes and conventions of every layer, with the framework-free logic of patterns such as event sourcing and the outbox, and in-memory adapters for tests and prototypes. Real adapters (databases, brokers, frameworks) belong to each application ([ADR-0010](docs/decisions/0010-the-kit-defines-how-to-work.md)).

What is pending is in the [roadmap](ROADMAP.md), the decisions are in the [ADRs](docs/decisions/README.md), and each feature is explained in the [documentation](docs/README.md). To upgrade from `0.1.0`, read the breaking changes in the [release notes of `0.2.0`](https://github.com/JSisques/ddd-kit/releases/tag/v0.2.0).

## Domain

| Area | Exports |
| --- | --- |
| Aggregates | `AggregateRoot` (extends `Entity`; event buffer, optimistic-locking version), `EventSourcedAggregateRoot` (`apply` changes the state and records the event, `rehydrate` replays the history), `Builder`, `IBuilderFactory` |
| Entities | `Entity` (identity, null-safe equality by id) |
| Events | `DomainEvent`, `IEventMetadata`, `IEventMetadataInput`, `generateEventMetadata` (the envelope: `eventId` UUID v7, aggregate id, type and version, `occurredAt`), `DomainEventClass`, `DomainEventDataArgs`, `DEFAULT_EVENT_SCHEMA_VERSION` |
| Event sourcing | `IEventStore` (`append`, `read`, `readAll`) with `IStoredEvent`, `ISnapshotStore` (`load`, `save`) with `ISnapshot`, `ISnapshotPolicy` ([ADR-0015](docs/decisions/0015-persistence-unit-of-work-event-store-and-snapshots.md)) |
| Value objects | `ValueObject`, `StringValueObject`, `NumberValueObject`, `BooleanValueObject`, `DateValueObject`, `EnumValueObject`, `UuidValueObject`, `generateUuidV7`, `generateUuidV5`, `EmailValueObject`, `UrlValueObject`, `SlugValueObject`, `LocaleValueObject`, `TimezoneValueObject`, `IpValueObject`, `PhoneValueObject`, `PhoneCodeValueObject`, `FilenameValueObject`, `MimeTypeValueObject`, `LengthUnitValueObject` (`LENGTH_UNITS`), `NumericRangeValueObject`, `DimensionsValueObject`, `VectorValueObject`, `ColorValueObject`, `HexValueObject`, `JsonValueObject` |
| Exceptions | `DomainException`, `FieldIsRequiredException` and one `Invalid*Exception` per value object |
| Querying | `Criteria`, `IFilter` (`ISingleValueFilter` or `IListFilter`: the operator decides the type of the value), `FilterOperator` (`FILTER_OPERATOR`), `FilterFieldType` (`FILTER_OPERATORS_BY_TYPE`), `ISort`, `SortDirection` (`SORT_DIRECTION`), `IPagination`, `PaginatedResult`, `FilterFieldRegistry` (`FilterFieldDefinition`), `InvalidFilterFieldException` |
| Repositories | `IReadRepository` (returns read models), `IWriteRepository` (`save`, `findById`, `delete(aggregate)`), `VersionConflictException` (a stale save or delete) |

Every exception declares its code once as `static readonly CODE` and passes it as the `DomainException<TCode>` type argument, so `error.code` is typed as that literal. Compare against the class constant instead of a string:

```ts
if (error instanceof DomainException && error.code === InvalidUuidException.CODE) {
  // map to a 400 response
}
```

Each bounded context defines its own exceptions the same way; there is no central list of codes.

### Events

Each event class declares its stable name once as `static readonly EVENT_NAME`, in SCREAMING_SNAKE_CASE like the exception `CODE`, and the type of its data. Serialization and routing use that name, never the class name, which a minifier can change. The aggregate records an event with its class and its data:

```ts
class OrderPlaced extends DomainEvent<{ total: number }> {
  static readonly EVENT_NAME = 'ORDER_PLACED';
}

class OrderCancelled extends DomainEvent<undefined> {
  static readonly EVENT_NAME = 'ORDER_CANCELLED';
}

class Order extends AggregateRoot<OrderId> {
  place(total: number): void {
    this.record(OrderPlaced, { total });
  }

  cancel(): void {
    this.record(OrderCancelled); // no data
  }
}
```

`record` fills in the envelope, and so does `apply` in an event-sourced aggregate ([ADR-0038](docs/decisions/0038-the-aggregate-fills-in-the-envelope-of-its-events.md)):

| Field | Value |
| --- | --- |
| `aggregateId` | The id: its plain value, or JSON with sorted keys when it has several values |
| `aggregateType` | The name of the aggregate class. If you minify the code, keep the class names |
| `aggregateVersion` | The version the aggregate has after the event, `version + 1` |
| `occurredAt` | The current time. A test that checks it uses fake timers |

This is the only place where the domain reads the clock. A date that belongs to the model or takes part in a rule still comes from the application, which takes it from an `IClock`.

An event store builds a stored event with its original envelope: `new OrderPlaced(metadata, data)`. Build one in the same way, with `generateEventMetadata`, to test an event handler.

To migrate from `0.9.0`:

1. In each event class, move the payload to the type of its data, `DomainEvent<TData>`, and delete the constructor.
2. Replace `this.record(new OrderPlaced(...))` with `this.record(OrderPlaced, data)`, and `this.apply(...)` in the same way.
3. Read the payload from `event.data`.
4. Remove the time from the methods that only used it for `occurredAt`.
5. If your events are stored, check that `aggregateType` was the name of the class and `aggregateId` the plain value of the id, and build the stored events with `new OrderPlaced(metadata, data)`.

### Repositories

`IWriteRepository` saves, finds and deletes. An event store keeps every event, so `EventSourcedRepository` has no `delete`, and the port of an event-sourced aggregate leaves it out ([ADR-0015](docs/decisions/0015-persistence-unit-of-work-event-store-and-snapshots.md)):

```ts
type IOrderWriteRepository = IWriteRepository<OrderId, Order>;
type IAccountWriteRepository = Omit<IWriteRepository<AccountId, Account>, 'delete'>; // event-sourced
```

To migrate from `0.9.0`:

1. Remove `IDeleteRepository`: `IWriteRepository` already has its `delete`, with the same contract.
2. Add `delete` to the repositories and test doubles that implement `IWriteRepository` without it.
3. Leave `delete` out, as above, of each port that an `EventSourcedRepository` implements.

### Ids and value objects

Use `generateUuidV7` for a new id. Use `generateUuidV5` when the id must be the same for the same input, such as the row of a job that may be delivered twice and whose id is not a UUID:

```ts
const JOB_RUNS = '7f0c2f5e-4a57-4c1e-9d0b-6a3f1c2b8e94'; // your own UUID, one for each use, and it never changes

generateUuidV5('repeat:heartbeat:1767225600000', JOB_RUNS); // always the same id
```

The namespace has no default, so two uses never give the same id by accident; one that is not a UUID throws `InvalidUuidException`. The id is not for secrets, such as a token or a password reset link: whoever knows the namespace and the name can calculate it.

TypeScript compares types by structure, so two ids that extend `UuidValueObject` are the same type unless each one declares a brand. `declare` leaves nothing in the compiled code:

```ts
class OrderId extends UuidValueObject {
  protected declare readonly brand: 'OrderId';
}

class UserId extends UuidValueObject {
  protected declare readonly brand: 'UserId';
}

const id: OrderId = new UserId(value); // does not compile
```

The primitives of a value object can be scalars, `null`, and arrays and records of them at any depth. Composite value-object primitives must be declared with a `type` alias: an `interface` has no index signature and is rejected by `ValueObjectPrimitives`.

## Application

| Area | Exports |
| --- | --- |
| Commands | `Command<TResult>`, `CommandResult`, `ICommandHandler`, `ICommandBus` (`dispatch`) |
| Queries | `Query<TResult>`, `QueryResult`, `IQueryHandler`, `IQueryBus` (`ask`) |
| Events | `IEventHandler`, `IEventBus` (`publish`) |
| Integration events | `IntegrationEvent`, `generateIntegrationEvent`, `integrationEventToHandledMessage`, `IDomainEventTranslator` (`translate`): the versioned contract that crosses bounded contexts, apart from the domain events ([ADR-0016](docs/decisions/0016-integration-events-travel-through-an-outbox-and-an-inbox.md)) |
| Messaging | `IMessagePublisher` (`publish`), `IMessageConsumer` (`register`, `deliver`), `IMessageSerializer`, `EventNameRegistry` (the schema of each event by name and version), `IOutbox`, `IInbox` ([ADR-0024](docs/decisions/0024-the-inbox-claims-a-message-before-the-work-runs.md)), `IDeadLetterQueue`, `MessageRejectedException`, `MessageInProgressException` |
| Jobs | `IJobPublisher` (`publish`), `IJobHandler` (`run`), `IJobRun`, `IJobContract`, `JobNotPublishedException`, `InvalidJobDataException`: orders for one worker ([ADR-0037](docs/decisions/0037-a-job-is-an-order-for-one-worker.md)), with an [example](#jobs) |
| Clock | `IClock` (`now`) |
| Middleware | `IBusMiddleware` (`handle`), a cross-cutting concern that wraps every bus operation. For `publish` the middleware receives the whole batch of events as one message, and `next` may be called at most once |
| Execution context | `IExecutionContext`, `IHandledMessage`, the `IExecutionContextStore` port with `configureExecutionContextStore`, `runWithMessage`, `currentHandledMessage`, `currentExecutionContext` and `inheritedExecutionContext`: the context of the message being handled travels without being passed by hand ([ADR-0014](docs/decisions/0014-buses-take-middleware-and-carry-an-execution-context.md)) |
| Persistence | `IUnitOfWork` (`run(work)`): the transaction a command runs in. The changes registered inside the work commit when it succeeds and are discarded when it throws ([ADR-0015](docs/decisions/0015-persistence-unit-of-work-event-store-and-snapshots.md)) |
| Projections | `IProjection` (`checkpoint`, `project`, `rebuild`): consumes events and updates a read model. Its checkpoint is a position of `readAll`, and rebuilding clears the read model and reads from position 0 ([ADR-0019](docs/decisions/0019-projections-rebuild-from-the-global-stream-sagas-wait-for-design.md)) |
| Cache | `ICache` (`get`, `set` with a time to live, `delete`) ([ADR-0017](docs/decisions/0017-resilience-retries-circuit-breaker-timeout-cache-and-health.md)) |
| Health | `IHealthIndicator` (`check`, with an `AbortSignal` to pass to the client), `HealthAggregator`, which combines the indicators into one report and aborts a check that exceeds its time limit |
| Observability | `ILogger` (`log`), `IMetrics` (`increment`, `observe`) ([ADR-0018](docs/decisions/0018-observability-goes-through-logger-and-metrics-ports.md)) |
| Validation | `convertFields` and `convertItems`, which build the value objects of a command and say which fields are wrong ([ADR-0034](docs/decisions/0034-a-command-says-which-fields-of-its-input-are-wrong.md)); `IStandardSchemaV1` and its result types, copied from [Standard Schema](https://standardschema.dev/) so the kit depends on no validator |
| Exceptions | `ApplicationException`, with the same `static readonly CODE` pattern as `DomainException`; `InvalidRequestException`, with every problem of a request |

A command or query declares what its handler returns, so the bus returns that type. Handlers return their value and fail by throwing ([ADR-0003](docs/decisions/0003-handlers-fail-with-typed-exceptions.md)).

```ts
class PlaceOrder extends Command<string> {
  constructor(readonly sku: string) {
    super();
  }
}

const orderId = await commandBus.dispatch(new PlaceOrder('book')); // string
```

When the fields of a command are value objects, build them with `convertFields`, so the client knows which ones were rejected:

```ts
interface ICreateNoteInput {
  title: string;
  author: { email: string };
  tags: string[];
  summary?: string;
}

class CreateNote extends Command {
  readonly title: NoteTitle;
  readonly authorEmail: EmailValueObject;
  readonly tags: readonly NoteTag[];
  readonly summary: NoteSummary | undefined;

  constructor(input: ICreateNoteInput) {
    super();
    const fields = convertFields(input, {
      title: (title) => new NoteTitle(title),
      author: (author) => convertFields(author, { email: (email) => new EmailValueObject(email) }),
      tags: (tags) => convertItems(tags, (tag) => new NoteTag(tag)),
      summary: (summary) => (summary === undefined ? undefined : new NoteSummary(summary)),
    });
    this.title = fields.title;
    this.authorEmail = fields.author.email;
    this.tags = fields.tags;
    this.summary = fields.summary;
  }
}
```

An empty title and a wrong second tag throw one `InvalidRequestException`, which REST, GraphQL and MCP answer as they do with a schema:

```json
{
  "status": 400,
  "code": "INVALID_REQUEST",
  "errors": [
    { "pointer": "#/title", "code": "INVALID_STRING", "detail": "Invalid string: length must be at least 1" },
    { "pointer": "#/tags/1", "code": "INVALID_STRING", "detail": "Invalid string: length must be at least 1" }
  ]
}
```

The pointers use the names of the input, so give it the names of the request. The fields of the command can have others, as `authorEmail` does. Only a `DomainException` becomes a problem: any other error is thrown as it is. `convertFields` does not check the shape of the input: use `validateInput` for that before building the command.

### Jobs

A job is an order for one worker, asked for by another app or by a schedule. Use one or an integration event depending on what the caller needs:

| | Job | Integration event |
| --- | --- | --- |
| What it is | An order: send this invoice | A fact: the order was paid |
| Who gets it | One worker | Every subscriber |
| If it cannot be sent | The caller knows: `JobNotPublishedException` | It waits in the outbox and is not lost |

A command that saves data must not publish a job too: one of the two could fail alone. Append an integration event to the outbox instead, and let its consumer ask for the job.

The two apps share the contract. Its schema can be of any [Standard Schema](https://standardschema.dev/) library, and gives the type of `data`:

```ts
import { z } from 'zod';
import type {
  ICommandHandler,
  IJobContract,
  IJobHandler,
  IJobPublisher,
  IJobRun,
  StandardOutput,
} from '@jsisques/ddd-kit/application';
import { generateUuidV7 } from '@jsisques/ddd-kit/domain';

export const sendInvoice = {
  queue: 'billing',
  name: 'SEND_INVOICE',
  data: z.object({ orderId: z.string() }),
} satisfies IJobContract;

type SendInvoiceData = StandardOutput<typeof sendInvoice.data>;

// The app that asks for the job.
class RequestInvoiceHandler implements ICommandHandler<RequestInvoice> {
  constructor(private readonly jobs: IJobPublisher) {}

  async execute({ orderId }: RequestInvoice): Promise<void> {
    await this.jobs.publish(sendInvoice, { id: generateUuidV7(), data: { orderId } });
  }
}

// The app that runs it.
class SendInvoiceHandler implements IJobHandler<SendInvoiceData> {
  constructor(private readonly invoices: IInvoiceSender) {}

  async run({ id, data }: IJobRun<SendInvoiceData>): Promise<void> {
    await this.invoices.send(data.orderId, { idempotencyKey: id }); // it can run twice with the same id
  }
}
```

`JobNotPublishedException` answers 503. The job may be in the queue anyway, so to ask again use the same `id`. The data travels as JSON and is validated again when it arrives: use a schema that accepts its own output, not one that turns a string into a `Date`. The adapter that runs the jobs throws `InvalidJobDataException` when the data does not match, and must not retry it.

In the tests of an application, `InMemoryJobPublisher` gives the jobs that were asked for:

```ts
const jobs = new InMemoryJobPublisher();
await new RequestInvoiceHandler(jobs).execute(new RequestInvoice('order-1'));
jobs.published; // [{ queue: 'billing', name: 'SEND_INVOICE', id: '...', data: { orderId: 'order-1' } }]

jobs.failWith(new Error('connection refused')); // from now on publish rejects with JobNotPublishedException
```

## Infrastructure

In-memory adapters for tests and prototypes, where nothing survives a restart, and the framework-free logic that works over any adapter: the event-sourced repository, the outbox relay, the consumer pipeline, the retry policy, the circuit breaker, the timeout and the bus middlewares.

| Area | Exports |
| --- | --- |
| Buses | `InMemoryCommandBus`, `InMemoryQueryBus` (`register`), `InMemoryEventBus` (`subscribe`), `HandlerNotFoundException`, `HandlerAlreadyRegisteredException`; each bus runs its registered middlewares in registration order (`use`), and `dispatch` / `ask` take an optional execution context |
| Execution context | `AsyncLocalStorageExecutionContextStore`: the `AsyncLocalStorage` store for Node, isolating concurrent runs. The default store already does this on the supported Node versions; configure this one only on a runtime without `process.getBuiltinModule` |
| Querying | `applyCriteria`: filters, sorts and paginates an array as a database would |
| Repositories | `InMemoryWriteRepository` (optimistic locking by `version`, publishes the recorded events after storing; with the `unitOfWork` option, both wait for the commit), `InMemoryReadRepository` (`put`, `remove`, `findById`, `findByCriteria`), `storageKey` (the map key of an id, also part of the stream name) |
| Persistence | `IPersistenceMapper` (`toDomain`, `toPersistence`), maps an aggregate to and from the model that persistence stores |
| Event sourcing | `EventSourcedRepository` (appends the new events of an aggregate and rebuilds it by replaying them, from a snapshot when it has one), `InMemoryEventStore`, `InMemorySnapshotStore`, `EveryNEventsSnapshotPolicy` |
| Messaging | `OutboxRelay` (publishes the pending entries of an outbox, at least once), `MessageConsumerPipeline` (adds the inbox, the retry policy and the dead letter queue to a consumer), `DuplicateDropEventBusMiddleware`, `JsonMessageSerializer`, `InMemoryOutbox`, `InMemoryInbox`, `InMemoryDeadLetterQueue`, `InMemoryMessagePublisher`, `InMemoryMessageConsumer` ([ADR-0016](docs/decisions/0016-integration-events-travel-through-an-outbox-and-an-inbox.md)) |
| Jobs | `InMemoryJobPublisher` (`published`, `failWith`), `IPublishedJob` ([ADR-0037](docs/decisions/0037-a-job-is-an-order-for-one-worker.md)) |
| Resilience | `RetryPolicy` (exponential backoff with jitter), `CircuitBreaker`, `CircuitOpenException`, `Timeout`, `TimeoutException` ([ADR-0017](docs/decisions/0017-resilience-retries-circuit-breaker-timeout-cache-and-health.md)) |
| Cache | `InMemoryCache` |
| Observability | `ObservabilityBusMiddleware` (one log entry, one counter and one duration per bus operation), `ConsoleLogger`, `InMemoryMetrics` ([ADR-0018](docs/decisions/0018-observability-goes-through-logger-and-metrics-ports.md)) |
| Unit of work | `InMemoryUnitOfWork` (in-memory transaction: `registerChange` adds a change to the running work, commits run in registration order, a throwing work discards them; `InMemoryOutbox`, `InMemoryWriteRepository`, `InMemoryEventStore` and `InMemorySnapshotStore` can take part), `UnitOfWorkCommandBusMiddleware` (`bus.use` runs each command inside the unit of work), `UnitOfWorkNotActiveException` |
| Clock | `SystemClock`, `FixedClock` (a frozen instant for tests) |

The aggregate is never the stored model: `toPersistence` flattens the aggregate into the shape the database stores, and `toDomain` reconstitutes the aggregate from it ([ADR-0015](docs/decisions/0015-persistence-unit-of-work-event-store-and-snapshots.md)).

```ts
import { AggregateRoot, UuidValueObject } from '@jsisques/ddd-kit/domain';
import type { IPersistenceMapper } from '@jsisques/ddd-kit/infrastructure';

interface IAccountModel {
  id: string;
  name: string;
  version: number;
}

class Account extends AggregateRoot<UuidValueObject> {
  constructor(id: UuidValueObject, readonly name: string, version = 0) {
    super(id, version);
  }
}

class AccountMapper implements IPersistenceMapper<Account, IAccountModel> {
  toDomain(model: IAccountModel): Account {
    return new Account(new UuidValueObject(model.id), model.name, model.version);
  }

  toPersistence(aggregate: Account): IAccountModel {
    return { id: aggregate.id.value, name: aggregate.name, version: aggregate.version };
  }
}
```

## Transport

The backend side of HTTP, framework-free: it builds bodies and reads input, and the application's framework sends them.

| Area | Exports |
| --- | --- |
| Errors | `toProblemDetails` ([RFC 9457](https://www.rfc-editor.org/rfc/rfc9457)), `PROBLEM_JSON_MEDIA_TYPE`, `ErrorStatusRegistry`, `InvalidRequestException`, `INTERNAL_ERROR_CODE` |
| Auth | `IAuthenticator`, `IAuthorizer`, `IPrincipal`, `toAuthContext`, `UnauthenticatedException`, which answers 401, `ForbiddenException`, which answers 403 |
| Context | `executionContextFromHeaders`, which reads `x-correlation-id` and `traceparent` into the execution context; the user and tenant stay null until the auth ports fill them |
| Validation | `validateInput`, for any [Standard Schema](https://standardschema.dev/) (Zod, Valibot, ArkType...) |
| Querying | `parseCriteria`, which reads `filter[name][contains]=ana&sort=-createdAt&page=2&pageSize=20` and requires `defaultPageSize` and `maxPageSize` ([ADR-0033](docs/decisions/0033-the-server-must-set-its-page-size-limits.md)); `toCriteria` and `toPagination`, which do the same for structured arguments; `CRITERIA_ISSUE_CODE` and `CriteriaIssueCode`, the codes of the problems it reports |
| Idempotency | `dispatchIdempotently`, which reads the `Idempotency-Key` header and, through the inbox, answers a key repeated by the same operation, user and tenant with the original result, or rejects it when the payload changed (`IdempotencyKeyReusedException`) |
| Health | `toLivenessResponse`, `toReadinessResponse`, which turn a health report into a 200 or 503 response; liveness carries the status only, readiness every indicator |

Each bounded context registers the HTTP status of its own exception codes; the kit's are already registered and anything unregistered answers 500 ([ADR-0006](docs/decisions/0006-http-status-comes-from-a-per-context-registry.md)).

```ts
const statuses = new ErrorStatusRegistry({ [OrderNotFoundException.CODE]: 404 });

try {
  const input = await validateInput(placeOrderSchema, request.body);
  // ...
} catch (error) {
  const problem = toProblemDetails(error, { registry: statuses, instance: request.path });
  if (problem.status >= 500) logger.log('error', 'request failed', { error }); // the client does not see the cause
  reply.status(problem.status).type(PROBLEM_JSON_MEDIA_TYPE).send(problem);
}
```

The kit logs none of the errors it maps: the application does it, where it catches them ([ADR-0031](docs/decisions/0031-the-application-logs-the-errors-it-maps.md)).

Each problem of an invalid request can carry a `code`, so a frontend translates it instead of showing the text of the server. `validateInput` takes it from the `code` of the schema issue, as Zod and ArkType return it; for a library that names it otherwise, or to send codes of your own, pass `codeOf` ([ADR-0029](docs/decisions/0029-each-problem-of-an-invalid-request-has-a-code.md)):

```ts
await validateInput(valibotSchema, request.body, { codeOf: (issue) => issue.type });
```

`parseCriteria` does not compile without the page size limits, because the kit has none of its own. With them, every request is paginated. A list that really has no limit says it with `maxPageSize: Infinity`.

```ts
const criteria = parseCriteria(queryString, { fields, defaultPageSize: 20, maxPageSize: 100 });
```

Use `parseCriteria` for a query string, and `toCriteria` when filters, sorts and pagination arrive as objects, as in [MCP](#mcp) and [GraphQL](#graphql). Both take the same options.

The problems `parseCriteria` and `toCriteria` find in filters, sorts and pagination always have a `code` of the kit. `CRITERIA_ISSUE_CODE` has them all ([list](docs/features/errors/README.md#codes-of-the-problems)).

The pieces fit together like this: build the context from the headers, authenticate the token, check the permission, and spread the principal over the context passed to the bus.

```ts
import {
  executionContextFromHeaders,
  ForbiddenException,
  toAuthContext,
  UnauthenticatedException,
} from '@jsisques/ddd-kit/transport';

const context = executionContextFromHeaders(request.headers);
const token = readToken(request); // the application reads its own token; the kit never parses it
if (token === undefined) throw new UnauthenticatedException(); // no token: 401, or run as anonymous if the operation allows it

const principal = await authenticator.authenticate(token); // rejects with UnauthenticatedException on an invalid token
const allowed = await authorizer.can(principal.userId, principal.tenantId, 'orders:place');
if (!allowed) throw new ForbiddenException(); // 403, without telling which permission is missing

await commandBus.dispatch(new PlaceOrder('book'), { ...context, ...toAuthContext(principal) });
reply.header('x-correlation-id', context.responseCorrelationId); // the id to echo on the response
```

Liveness and readiness need an aggregator each. An orchestrator such as Kubernetes restarts what fails its liveness probe, so liveness must only have indicators of the process itself: with the database in it, an outage of the database would restart every instance. An empty aggregator is healthy, which is enough when answering at all proves the process works. External dependencies go in readiness.

```ts
import { HealthAggregator } from '@jsisques/ddd-kit/application';
import { toLivenessResponse, toReadinessResponse } from '@jsisques/ddd-kit/transport';

const liveness = new HealthAggregator([]); // or indicators of the process, such as a blocked event loop
const readiness = new HealthAggregator([databaseIndicator, brokerIndicator]);

const live = toLivenessResponse(await liveness.check()); // { status, body } for GET /health/live
const ready = toReadinessResponse(await readiness.check()); // { status, body } for GET /health/ready
```

## Presentation

The frontend side, with no UI framework.

| Area | Exports |
| --- | --- |
| Errors | `toProblemDetailsError`, `ProblemDetailsError` (`code`, `fieldErrors`, `formErrors`, and `fieldIssues`, `formIssues` with the `code` of each problem), `toProblemDetailsErrorFromGraphQL`, `toProblemDetailsErrorFromTRPC`, `UNKNOWN_ERROR_CODE` |
| Headers | `withClientHeaders`, which adds `x-correlation-id` and, when given, `Idempotency-Key` to the headers of a request ([ADR-0020](docs/decisions/0020-transport-and-presentation-edges.md)) |
| Querying | `criteriaToQueryString` and its inverse `queryStringToCriteria`, which returns the valid `Criteria` and the issues of the wrong parameters; `CRITERIA_ISSUE_CODE` and `CriteriaIssueCode`, the codes of those issues; `toPageViewModel` (`totalPages`, `hasPrevious`, `hasNext`) |
| State | `RequestState` (`idle`, `loading`, `success`, `error`), `REQUEST_STATE`, which builds each one |

`fieldIssues` has the same fields as `fieldErrors`, with the whole problem instead of its text:

```ts
const error = toProblemDetailsError(await response.json(), response.status);
const messages = error.fieldIssues.name?.map(({ code, detail }) => (code && translations[code]) ?? detail);
```

## MCP

`@jsisques/ddd-kit/mcp` exposes a registry of MCP tools that dispatch commands and queries through the application buses. Each tool builds its command or query from the serialized MCP tool input and serializes the result the bus returns (JSON by default; a result with no value is sent as `null`); `registerMcpTools` puts the tools on an [MCP SDK](https://github.com/modelcontextprotocol/typescript-sdk) `Server`, whose `tools/call` requests reach the buses.

The MCP SDK is an optional peer dependency: importing the package root or any other subpath needs nothing extra.

```ts
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { McpToolRegistry, registerMcpTools } from '@jsisques/ddd-kit/mcp';
import { ErrorStatusRegistry, validateInput } from '@jsisques/ddd-kit/transport';

const registry = new McpToolRegistry(commandBus, queryBus);

registry.register<string>({
  name: 'place-order',
  description: 'Places an order',
  // Optional, sent in tools/list so the model knows the arguments. The kit does not validate against it.
  inputSchema: { type: 'object', properties: { sku: { type: 'string' } }, required: ['sku'] },
  // May be async: invalid input fails the call with INVALID_REQUEST and nothing is dispatched.
  createMessage: async (input) => new PlaceOrder((await validateInput(placeOrderSchema, input)).sku),
});

const server = new Server({ name: 'shop', version: '1.0.0' }, { capabilities: { tools: {} } });
const statuses = new ErrorStatusRegistry({ OUT_OF_STOCK: 409 }); // the codes of your contexts
registerMcpTools(registry, server, statuses);
```

A tool that lists takes its filters, sorts and pagination as objects, and `toCriteria` turns them into a `Criteria`. JSON sends dates as text, so declare those fields as `date`:

```ts
import { FilterFieldRegistry, type PaginatedResult } from '@jsisques/ddd-kit';
import { toCriteria, validateInput } from '@jsisques/ddd-kit/transport';

const fields = new FilterFieldRegistry({ createdAt: 'date', status: 'string' });

registry.register<PaginatedResult<OrderReadModel>>({
  name: 'find-orders',
  description: 'Lists orders',
  // { filters: [{ field: 'createdAt', operator: 'gt', value: '2026-01-31' }], pagination: { page: 2 } }
  createMessage: async (input) =>
    new FindOrders(toCriteria(await validateInput(findOrdersSchema, input), { fields, defaultPageSize: 20, maxPageSize: 100 })),
});
```

A tool that fails answers a result with `isError: true` whose text is the JSON of `{ code, status, message }`. The status comes from the `ErrorStatusRegistry`, which is optional and defaults to the kit's own codes: below 500 the exception message is kept, from 500 on it is generic so internals do not leak. Below 500 an `InvalidRequestException` adds its issues as `errors`, the member `toProblemDetails` uses, so the model knows which argument to correct. An unregistered code counts as 500. An unknown tool is a request error, `-32602`.

To run a call as the client that made it, give `registerMcpTools` a fourth argument that builds the execution context from the data of the request (`authInfo`, `sessionId`, `requestInfo`...). It may be async, and the bus handles the message with it, so handlers read the `userId` and `tenantId`:

```ts
import { generateUuidV7 } from '@jsisques/ddd-kit';

// Pass `undefined` as `statuses` to keep the default.
registerMcpTools(registry, server, statuses, (extra) => ({
  correlationId: generateUuidV7(),
  causationId: null,
  userId: (extra.authInfo?.extra?.['userId'] as string | undefined) ?? null,
  tenantId: (extra.authInfo?.extra?.['tenantId'] as string | undefined) ?? null,
}));
```

The kit does not verify the token: the SDK's auth layer (or your app) has to do that before it fills `authInfo`. Here `userId` and `tenantId` are whatever your token verifier put in `authInfo.extra`. If the function throws, the call is answered like a tool failure and the tool does not run.

The fifth argument, `onError`, receives what a tool call threw and the name of the tool, so the server can log what the client does not see. It gets every failure, those below 500 included, and what it throws is ignored:

```ts
registerMcpTools(registry, server, statuses, undefined, (error, tool) => logger.log('error', `${tool} failed`, { error }));
```

## GraphQL

`@jsisques/ddd-kit/graphql` turns the arguments of a GraphQL query into the kit's `Criteria`: filters with the typed shape of the `filter[<field>][<operator>]` parameters of ADR-0008, sorts and 1-based pagination. An explicit `null` argument counts as not given: `{ page: null }` is the same as `{}`. It also maps anything thrown to a `GraphQLError` whose `code` and `status` extensions come from the transport status registry, the GraphQL counterpart of `toProblemDetails`: below 500 the exception message is kept, from 500 on it is generic so internals do not leak. The `issues` of an `InvalidRequestException` travel in the `errors` extension, as `toProblemDetails` sends them, so the client knows which argument is wrong; `toProblemDetailsErrorFromGraphQL` reads them back in the front end. An error graphql-js already wrapped, as a hook such as `formatError` receives it, is mapped by its original error and keeps its path and locations. What a custom scalar throws while reading a variable or a literal is an `INVALID_REQUEST` with a generic message, unless it is a kit exception or a `GraphQLError`. A `GraphQLError` with no original error is returned as it is: graphql-js raised it, it was already mapped, or a resolver threw it on purpose, and then its message reaches the client. The mapped error keeps what it was mapped from as the standard `cause` property, so the server can log the real cause; it is not serialized to the client, and `originalError` stays `undefined`, because GraphQL Yoga and Envelop would mask the error otherwise.

`toCriteria` and `toPagination` are the ones of `@jsisques/ddd-kit/transport`, exported here too. `toCriteria` checks operators, directions and filter values at runtime, and throws an `InvalidRequestException` with one issue per wrong argument: a filter without `value`, an object as a value or a `null` item in a list never reaches the `Criteria`. An explicit `null` is a valid filter value, except with `in`. A date sent as text matches no `Date`, so without a date scalar declare the field by its type in the registry: `new FilterFieldRegistry({ createdAt: 'date' })` ([ADR-0032](docs/decisions/0032-a-filter-field-declares-its-type-in-the-registry.md)).

`toCriteria` takes the options of `parseCriteria` as a second argument. `fields` is required: it is the `FilterFieldRegistry` that says which fields and operators the query may use, and any other is one more issue ([ADR-0030](docs/decisions/0030-graphql-criteria-need-a-field-registry.md)). `toPagination` takes only the page size options: `defaultPageSize` paginates every query, and `maxPageSize` rejects a larger `pageSize`. Both are required, as in `parseCriteria` ([ADR-0033](docs/decisions/0033-the-server-must-set-its-page-size-limits.md)).

`graphql` is an optional peer dependency: importing the package root or any other subpath needs nothing extra.

```ts
import { FilterFieldRegistry } from '@jsisques/ddd-kit';
import { toCriteria, toGraphQLError } from '@jsisques/ddd-kit/graphql';
import { ErrorStatusRegistry } from '@jsisques/ddd-kit/transport';

const fields = new FilterFieldRegistry({
  createdAt: 'date', // every operator of a date, and its text is converted
  status: { type: 'string', operators: ['eq', 'in'] }, // only these operators
});
const criteria = toCriteria(
  {
    filters: [{ field: 'status', operator: 'eq', value: 'active' }],
    sorts: [{ field: 'createdAt', direction: 'desc' }],
    pagination: { page: 1, pageSize: 20 },
  },
  { fields, defaultPageSize: 20, maxPageSize: 100 },
); // throws InvalidRequestException on an unknown field or operator

// toGraphQLError takes the error a resolver caught or the one a hook such as formatError receives.
const registry = new ErrorStatusRegistry();
const cause = new Error('boom'); // whatever the resolver or the hook got
const error = toGraphQLError(cause, registry); // extensions: { code, status }, plus errors for an InvalidRequestException
```

## gRPC

`@jsisques/ddd-kit/grpc` maps anything thrown to the status of a gRPC call, the counterpart of `toProblemDetails`: below 500 the exception message is kept, from 500 on it is generic so internals do not leak. The gRPC code comes from the status of the `ErrorStatusRegistry`:

| Status | gRPC code |
| --- | --- |
| 400, 422 | `INVALID_ARGUMENT` (3) |
| 401 | `UNAUTHENTICATED` (16) |
| 403 | `PERMISSION_DENIED` (7) |
| 404 | `NOT_FOUND` (5) |
| 409 | `ABORTED` (10) |
| 429 | `RESOURCE_EXHAUSTED` (8) |
| any other 4xx | `FAILED_PRECONDITION` (9) |
| 501 | `UNIMPLEMENTED` (12) |
| 503 | `UNAVAILABLE` (14) |
| 504 | `DEADLINE_EXCEEDED` (4) |
| any other 5xx, and a code that is not registered | `INTERNAL` (13) |

`409` is `ABORTED` because the conflicts of the kit can be tried again. When yours means "it already exists", choose its code with `codes`.

```ts
import { Metadata, type sendUnaryData } from '@grpc/grpc-js';
import { GRPC_CODE, GRPC_STATUS_DETAILS_KEY, toGrpcError } from '@jsisques/ddd-kit/grpc';
import { ErrorStatusRegistry } from '@jsisques/ddd-kit/transport';

const registry = new ErrorStatusRegistry({ NOTE_NOT_FOUND: 404, NOTE_ALREADY_EXISTS: 409 });
const options = {
  codes: { NOTE_ALREADY_EXISTS: GRPC_CODE.ALREADY_EXISTS },
  domain: 'notes.example.com', // who owns the codes
};

function fail(error: unknown, callback: sendUnaryData<never>): void {
  const { code, details, statusDetails } = toGrpcError(error, registry, options);
  const metadata = new Metadata();
  metadata.set(GRPC_STATUS_DETAILS_KEY, statusDetails);
  callback({ code, details, metadata });
}
```

`statusDetails` follows the [error model of Google](https://google.aip.dev/193), which clients in other languages can read: the code of the exception, such as `NOTE_NOT_FOUND`, is the `reason` of an `ErrorInfo`, and the `issues` of an `InvalidRequestException` are the violations of a `BadRequest` ([ADR-0035](docs/decisions/0035-grpc-errors-follow-the-error-model-of-google.md)). gRPC limits the size of the metadata, so limit in your schema the length of the lists of a request: with too many problems the client would not get this error.

The subpath imports no gRPC package and needs nothing extra.

## tRPC

`@jsisques/ddd-kit/trpc` maps the kit's exceptions to tRPC errors. Give `trpcErrorFormatter` to `initTRPC`, and procedures only have to throw:

```ts
import { initTRPC } from '@trpc/server';
import { trpcErrorFormatter } from '@jsisques/ddd-kit/trpc';
import { ErrorStatusRegistry } from '@jsisques/ddd-kit/transport';

const registry = new ErrorStatusRegistry({ [OrderNotFoundException.CODE]: 404 });
const t = initTRPC.create({ errorFormatter: trpcErrorFormatter(registry) });
```

The status of the registry gives the tRPC code (404 is `NOT_FOUND`, a 4xx tRPC has no code for is `BAD_REQUEST`, a 5xx is `SERVICE_UNAVAILABLE`, `GATEWAY_TIMEOUT` or `INTERNAL_SERVER_ERROR`) and is also the HTTP status of the answer. The codes of tRPC are a closed list, so the client gets the kit's in `data.problem`: `{ code, status, errors }`. From 500 on the message is generic. The stack that tRPC adds in development is removed there and wherever the message is replaced, since a stack repeats it. An input its schema rejects is an `INVALID_REQUEST` with one entry in `errors` per issue, as with `validateInput`; any other error of an input parser is an `INVALID_REQUEST` with a generic message.

tRPC calls the `assert` of an ArkType schema, whose error has no `issues`, so the client would not know which field is wrong. Use `.input((raw) => validateInput(schema, raw))` there, and with a schema that needs `codeOf`.

A `TRPCError` keeps its code. tRPC wraps what was thrown in one with the same message, so a `TRPCError` thrown on purpose with a `cause` and the code `INTERNAL_SERVER_ERROR` or `BAD_REQUEST` needs its own `message` to keep its code. `toTRPCError(error, registry)` is for code that needs the mapped error itself, such as a middleware or a caller of `createCaller`.

The kit logs nothing: do it in the `onError` of your tRPC adapter, where `error.cause` is what was thrown.

On the client, `toProblemDetailsErrorFromTRPC` gives the same `ProblemDetailsError` as REST, without importing any tRPC package:

```ts
import { toProblemDetailsErrorFromTRPC } from '@jsisques/ddd-kit/presentation';
import { TRPCClientError } from '@trpc/client';

try {
  await client.order.byId.query(id);
} catch (error) {
  if (!(error instanceof TRPCClientError)) throw error;
  throw toProblemDetailsErrorFromTRPC({ error: error.shape }, error.data?.httpStatus ?? 500);
}
```

`@trpc/server` (11.4.0 or later) is an optional peer dependency: importing the package root or any other subpath needs nothing extra.

## Install

```sh
pnpm add @jsisques/ddd-kit
```

## Layers

Each layer ships as its own subpath export. The package root re-exports `domain`.

| Import | Layer | May depend on |
| --- | --- | --- |
| `@jsisques/ddd-kit/domain` | Aggregates, value objects, domain events, criteria, repository and event store ports | nothing |
| `@jsisques/ddd-kit/application` | Commands, queries, handlers, integration events, application ports | domain |
| `@jsisques/ddd-kit/infrastructure` | Framework-free adapters for domain and application ports, messaging and resilience logic | domain, application |
| `@jsisques/ddd-kit/presentation` | Frontend: error and page view models, query strings, client headers, request state | domain, application |
| `@jsisques/ddd-kit/transport` | Backend: request parsing, auth ports, idempotency, health responses, error mapping | domain, application |
| `@jsisques/ddd-kit/mcp` | MCP tools that dispatch commands and queries through the buses (optional peer: `@modelcontextprotocol/sdk`) | domain, application, the errors of transport |
| `@jsisques/ddd-kit/graphql` | Criteria and pagination inputs for GraphQL resolvers, and the mapping of exceptions to GraphQL errors (optional peer: `graphql`) | domain, application, transport |
| `@jsisques/ddd-kit/grpc` | The mapping of exceptions to the status of a gRPC call | domain, application, transport |
| `@jsisques/ddd-kit/trpc` | The mapping of exceptions to tRPC errors (optional peer: `@trpc/server`) | domain, application, transport |

`tests/architecture/layers.spec.ts` enforces the dependency rule on every relative import; `mcp.spec.ts`, `graphql.spec.ts`, `grpc.spec.ts` and `trpc.spec.ts`, next to it, enforce the one of each subpath.

## License

MIT

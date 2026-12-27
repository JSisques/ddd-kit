---
title: Error catalog
owner: Javier Plaza Sisqués
sources:
  - src/**/*.exception.ts
  - src/domain/value-objects/**/*.value-object.ts
  - src/domain/builders/builder.ts
  - src/domain/querying/filter-field-registry/**
  - src/infrastructure/buses/in-memory-command-bus.ts
  - src/infrastructure/buses/in-memory-query-bus.ts
  - src/infrastructure/persistence/in-memory-event-store.ts
  - src/infrastructure/persistence/in-memory-unit-of-work.ts
  - src/infrastructure/repositories/in-memory-write-repository.ts
  - src/infrastructure/resilience/circuit-breaker.ts
  - src/infrastructure/resilience/timeout.ts
  - src/infrastructure/messaging/retry-policy.ts
  - src/infrastructure/messaging/outbox-relay.ts
  - src/infrastructure/messaging/duplicate-drop-middleware.ts
  - src/transport/idempotency/**
  - src/transport/errors/**
  - src/application/errors/**
  - src/application/validation/convert-fields.ts
  - src/transport/validation/validate-input.ts
  - src/application/querying/**
  - src/transport/querying/parse-criteria.ts
  - src/transport/querying/criteria-input.ts
  - src/transport/querying/pagination-input.ts
  - src/presentation/errors/**
verified: c821ecc
status: current
---

# Error catalog

Every exception class the kit ships, its `CODE`, where it is raised and the HTTP status of the default `ErrorStatusRegistry` (`src/transport/errors/error-status-registry.ts:KIT_STATUSES`). The registry rules are in [ADR-0006](../decisions/0006-http-status-comes-from-a-per-context-registry.md); how a code reaches the client over REST, GraphQL, MCP, gRPC and tRPC is in [Errors](../features/errors/README.md).

The sections are grouped by the layer (and subpath export) that ships each class. There are 39 codes: 34 registered in `KIT_STATUSES` and 5 that answer 500 because they are not. A context can override any of them.

## Retries

- `VERSION_CONFLICT`: the caller reloads and retries, or gives up (`version-conflict.exception.ts`).
- `TIMEOUT`: the `Timeout` source comment shows it wrapped in `RetryPolicy`, one time budget per attempt (`timeout.ts`).
- `RetryPolicy` does not look at the code: it retries whatever its `work` throws, up to `maxAttempts`, unless its optional `shouldRetry(error)` returns false for that error (`src/infrastructure/messaging/retry-policy.ts:execute`; see [messaging](../features/messaging/README.md)).
- `MESSAGE_REJECTED`: `OutboxRelay` does not retry it; it records the message in the dead letter queue and discards it from the outbox (`src/infrastructure/messaging/outbox-relay.ts`).
- `MESSAGE_IN_PROGRESS`: send the same message or request again later (`message-in-progress.exception.ts`).
- `JOB_NOT_PUBLISHED`: publish the job again with the same `id`; it may have arrived the first time (`job-publisher.ts`).
- `INVALID_JOB_DATA`: the adapter must not retry the job (`invalid-job-data.exception.ts`).
- `INVALID_REQUEST`, `UNAUTHENTICATED`, `FORBIDDEN`, `IDEMPOTENCY_KEY_REUSED`: not worth repeating unchanged; the request, the token or the permissions must change.
- `HANDLER_NOT_FOUND`, `UNIT_OF_WORK_NOT_ACTIVE`: wiring mistakes, to be fixed in code.
- Every other code: `TBD (owner: Javier Plaza Sisqués)`; no source says.

## Domain (`@jsisques/ddd-kit/domain`)

All extend the abstract `DomainException`, which has no code of its own.

| Class | CODE | Cause | Raised in | HTTP |
|---|---|---|---|---|
| `FieldIsRequiredException` | `FIELD_IS_REQUIRED` | a builder got `null` or `undefined` for a required field; carries `field` | `src/domain/builders/builder.ts` | 400 |
| `InvalidBooleanException` | `INVALID_BOOLEAN` | value not a boolean | `src/domain/value-objects/boolean/boolean.value-object.ts` | 400 |
| `InvalidColorException` | `INVALID_COLOR` | empty, or neither hex (`#fff`, `#ffffff`), `rgb(r,g,b)`, `hsl(h,s%,l%)`, nor one of the fixed named colors; an `rgb` or `hsl` component out of range | `src/domain/value-objects/color/color.value-object.ts` | 400 |
| `InvalidDateException` | `INVALID_DATE` | invalid Date, before `min`, after `max`; bad bounds | `src/domain/value-objects/date/date.value-object.ts` | 400 |
| `InvalidDimensionsException` | `INVALID_DIMENSIONS` | a missing or non-finite dimension, one not greater than 0, outside `min`/`max`, or against `allowDecimals`/`precision`; missing or unknown unit; bad bounds or `precision` | `src/domain/value-objects/dimensions/dimensions.value-object.ts` | 400 |
| `InvalidEmailException` | `INVALID_EMAIL` | empty, malformed, more than 254 characters, or a local part over 64 characters | `src/domain/value-objects/email/email.value-object.ts` | 400 |
| `InvalidEnumException` | `INVALID_ENUM` | empty or duplicated allowed values, or a value not in the list | `src/domain/value-objects/enum/enum.value-object.ts` | 400 |
| `InvalidFilenameException` | `INVALID_FILENAME` | empty, more than 255 characters, `.` or `..`, or path separators / control characters | `src/domain/value-objects/filename/filename.value-object.ts` | 400 |
| `InvalidHexException` | `INVALID_HEX` | empty, or not a hexadecimal string; `toNumber()` on a value too large for a safe integer | `src/domain/value-objects/hex/hex.value-object.ts` | 400 |
| `InvalidIpException` | `INVALID_IP` | empty, or neither IPv4 (octets <= 255, no leading zeros) nor IPv6 | `src/domain/value-objects/ip/ip.value-object.ts` | 400 |
| `InvalidJsonException` | `INVALID_JSON` | not a JSON object, a value in it that JSON cannot carry, a circular reference, empty when `allowEmpty: false`, or a depth, required-keys, allowed-keys or schema violation; a bad `maxDepth` option; a `setNested` path that names no item of an array | `src/domain/value-objects/json/json.value-object.ts` | 400 |
| `InvalidLengthUnitException` | `INVALID_LENGTH_UNIT` | not one of the five `LENGTH_UNITS` (case-sensitive) | `src/domain/value-objects/length-unit/length-unit.value-object.ts` | 400 |
| `InvalidLocaleException` | `INVALID_LOCALE` | length outside 2-10, not a two-letter language with an optional region, or unknown to the runtime's `Intl` | `src/domain/value-objects/locale/locale.value-object.ts` | 400 |
| `InvalidMimeTypeException` | `INVALID_MIME_TYPE` | empty, more than 255 characters, or not of the form `type/subtype` | `src/domain/value-objects/mime-type/mime-type.value-object.ts` | 400 |
| `InvalidNumberException` | `INVALID_NUMBER` | not finite, not an integer when required, out of `[min, max]`; bad bounds | `src/domain/value-objects/number/number.value-object.ts` | 400 |
| `InvalidNumericRangeException` | `INVALID_NUMERIC_RANGE` | a bound that is not finite, or `min` greater than `max` | `src/domain/value-objects/numeric-range/numeric-range.value-object.ts` | 400 |
| `InvalidPhoneException` | `INVALID_PHONE` | without `+`, with a trunk `(0)`, letters or other characters that are not separators, or not 7 to 15 digits | `src/domain/value-objects/phone/phone.value-object.ts` | 400 |
| `InvalidPhoneCodeException` | `INVALID_PHONE_CODE` | after normalization, length outside 2-5, not `^\+[1-9]\d{0,3}$`, or not in the fixed allowlist | `src/domain/value-objects/phone-code/phone-code.value-object.ts` | 400 |
| `InvalidSlugException` | `INVALID_SLUG` | empty or only hyphens, more than 100 characters, invalid characters, or a leading/trailing hyphen | `src/domain/value-objects/slug/slug.value-object.ts` | 400 |
| `InvalidStringException` | `INVALID_STRING` | not a string, wrong length, pattern mismatch; bad length bounds | `src/domain/value-objects/string/string.value-object.ts` | 400 |
| `InvalidTimezoneException` | `INVALID_TIMEZONE` | length outside 2-50, or not an IANA zone name known to the runtime's `Intl`; a UTC offset or a wrong case is rejected, but the case of an alias is not checked | `src/domain/value-objects/timezone/timezone.value-object.ts` | 400 |
| `InvalidUrlException` | `INVALID_URL` | empty, not `http://` or `https://`, or not a well-formed URL | `src/domain/value-objects/url/url.value-object.ts` | 400 |
| `InvalidUuidException` | `INVALID_UUID` | not a well-formed UUID, wrong version, a bad `version` option, or a bad namespace in `generateUuidV5` | `src/domain/value-objects/uuid/uuid.value-object.ts` | 400 |
| `InvalidVectorException` | `INVALID_VECTOR` | not a non-empty array of finite numbers, wrong number of dimensions, vectors of different dimensions, or a zero vector where not allowed | `src/domain/value-objects/vector/vector.value-object.ts` | 400 |
| `InvalidFilterFieldException` | `INVALID_FILTER_FIELD` | `FilterFieldRegistry` does not know the field, or the operator is not allowed on it. `parseCriteria` and `toCriteria` report this as `INVALID_REQUEST` | `src/domain/querying/filter-field-registry/filter-field-registry.ts` | 400 |
| `VersionConflictException` | `VERSION_CONFLICT` | optimistic locking: the stored version is not the one the caller has; carries `storedVersion`, `attemptedVersion` | `src/infrastructure/repositories/in-memory-write-repository.ts`, `persistence/in-memory-event-store.ts` | 409 |

## Application (`@jsisques/ddd-kit/application`)

Ships the abstract `ApplicationException` and five concrete subclasses; the others live in `infrastructure` and `transport`.

| Class | CODE | Cause | Raised in | HTTP |
|---|---|---|---|---|
| `MessageRejectedException` | `MESSAGE_REJECTED` | an integration event that can never be published; the original failure stays in `cause` | the application's `IMessagePublisher` | 500 |
| `MessageInProgressException` | `MESSAGE_IN_PROGRESS` | a duplicate arrived while the first run of the same message or `Idempotency-Key` is still going | `src/infrastructure/messaging/duplicate-drop-middleware.ts`, `src/transport/idempotency/idempotent-dispatch.ts` | 409 |
| `JobNotPublishedException` | `JOB_NOT_PUBLISHED` | the publisher cannot confirm that the queue has the job; the failure of the adapter stays in `cause` | the application's `IJobPublisher`, `src/infrastructure/jobs/in-memory-job-publisher.ts` | 503 |
| `InvalidJobDataException` | `INVALID_JOB_DATA` | the data of a job does not match its contract; carries the `issues` of the schema | the application's adapter that runs the jobs | 500 |
| `InvalidRequestException` | `INVALID_REQUEST` | a request is not valid; carries every `IRequestIssue` (`detail`, `pointer`, `parameter`, `code`) | `src/application/validation/convert-fields.ts`; `validation/validate-input.ts`, `querying/parse-criteria.ts`, `querying/criteria-input.ts`, `querying/pagination-input.ts` (under `src/transport/`) | 400 |

## Infrastructure (`@jsisques/ddd-kit/infrastructure`)

All extend `ApplicationException`. `CIRCUIT_OPEN` and `TIMEOUT` are registered by their literal code, since `transport` cannot import `infrastructure`. The others answer 500 until the application registers them. The detail of all of them is hidden.

| Class | CODE | Cause | Raised in | HTTP |
|---|---|---|---|---|
| `HandlerNotFoundException` | `HANDLER_NOT_FOUND` | a command or query dispatched with no handler for its class | `src/infrastructure/buses/in-memory-command-bus.ts`, `in-memory-query-bus.ts` | 500 |
| `HandlerAlreadyRegisteredException` | `HANDLER_ALREADY_REGISTERED` | a second handler registered for the same command or query class | same two buses | 500 |
| `UnitOfWorkNotActiveException` | `UNIT_OF_WORK_NOT_ACTIVE` | `registerChange` called outside `IUnitOfWork.run`, or a nested `run` that ends with changes after the outer one has settled | `src/infrastructure/persistence/in-memory-unit-of-work.ts` | 500 |
| `CircuitOpenException` | `CIRCUIT_OPEN` | a call rejected because the breaker is open, or half-open with its probe in flight ([resilience](../features/resilience/README.md)) | `src/infrastructure/resilience/circuit-breaker.ts` | 503 |
| `TimeoutException` | `TIMEOUT` | the work did not settle within `timeoutMs` | `src/infrastructure/resilience/timeout.ts` | 504 |

## Transport (`@jsisques/ddd-kit/transport`)

All extend `ApplicationException`. It also exports `InvalidRequestException`, from `application`.

| Class | CODE | Cause | Raised in | HTTP |
|---|---|---|---|---|
| `UnauthenticatedException` | `UNAUTHENTICATED` | no token, or a malformed, invalid or expired one; the reason stays in `cause` and is never sent | the application's `IAuthenticator`, or the code that reads the token | 401 |
| `ForbiddenException` | `FORBIDDEN` | the user does not hold the permission; its message does not name it, and the reason stays in `cause` | the application, when `IAuthorizer.can` resolves false | 403 |
| `IdempotencyKeyReusedException` | `IDEMPOTENCY_KEY_REUSED` | an `Idempotency-Key` already processed arrives with another payload | `idempotency/idempotent-dispatch.ts` (under `src/transport/`) | 422 |

## Codes without a class

| Code | HTTP | Cause | Defined in |
|---|---|---|---|
| `INTERNAL_ERROR` | 500 | the server caught something that is neither a `DomainException` nor an `ApplicationException`; detail hidden | `src/transport/errors/internal-error-code.constants.ts` |
| `UNKNOWN_ERROR` | the response status | the client got a body it cannot read as an error | `src/presentation/errors/unknown-error-code.constants.ts` |

A context's own unregistered code also answers 500 with its detail hidden and the code kept (`error-status-registry.ts:UNREGISTERED_STATUS`). `title` is `HTTP <status>` for a status missing from `src/application/errors/status-title.ts`.

## Presentation (`@jsisques/ddd-kit/presentation`)

`ProblemDetailsError` is the client-side error, not an exception with a `CODE`: it carries the server's `code`, plus `fieldErrors` and `formErrors` for forms, and `fieldIssues` and `formIssues` with the `code` of each problem ([which codes](../features/errors/README.md#codes-of-the-problems)). `toProblemDetailsError` builds it from a REST body, `toProblemDetailsErrorFromGraphQL` from a GraphQL one and `toProblemDetailsErrorFromTRPC` from a tRPC one (`src/presentation/errors/`).

## Contract tests

`tests/contracts/problem-details.spec.ts`, `tests/contracts/graphql-error.spec.ts` and `tests/contracts/trpc-error.spec.ts` round-trip errors through JSON between `transport` and `presentation`. `tests/contracts/resilience-statuses.spec.ts` checks the statuses of the resilience exceptions, and `tests/contracts/job-statuses.spec.ts` the one of `JOB_NOT_PUBLISHED`. They do not assert every `KIT_STATUSES` entry.

## Open questions

- Which codes besides `VERSION_CONFLICT` and `TIMEOUT` are retryable, and should a client retry `VERSION_CONFLICT` automatically? `TBD (owner: Javier Plaza Sisqués)`
- Should the `HANDLER_*` and `UNIT_OF_WORK_NOT_ACTIVE` codes stay unregistered? `TBD (owner: Javier Plaza Sisqués)`

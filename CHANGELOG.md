# Changelog

## [0.10.0](https://github.com/JSisques/ddd-kit/compare/v0.9.0...v0.10.0) (2026-12-30)


### ⚠ BREAKING CHANGES

* **domain:** `IDeleteRepository` is gone and `IWriteRepository` has its `delete`. Remove the import, add `delete` to the repositories and test doubles that lack it, and use `Omit<IWriteRepository<TId, TAggregate>, 'delete'>` for a port that an `EventSourcedRepository` implements. The README has the steps.
* **domain:** `record` and `apply` take the class of the event and its data instead of an event, and `DomainEvent` takes `(metadata, data)`. Delete the constructor of each event class, declare its data with `DomainEvent<TData>`, call `this.record(NoteUpdatedEvent, data)`, and read the payload from `event.data`. The README has the steps.

### Features

* **domain:** let record fill in the envelope of an event ([#485](https://github.com/JSisques/ddd-kit/issues/485)) ([1cca3b7](https://github.com/JSisques/ddd-kit/commit/1cca3b7fdce903759f5d2c9608b877f7734dae3a))
* **domain:** move delete to IWriteRepository ([#487](https://github.com/JSisques/ddd-kit/issues/487)) ([14ac34e](https://github.com/JSisques/ddd-kit/commit/14ac34e1857cb7f242cb9ff3ae43a02bf9378d79))

## [0.9.0](https://github.com/JSisques/ddd-kit/compare/v0.8.0...v0.9.0) (2026-12-27)


### Features

* **application:** add the ports of background jobs ([#480](https://github.com/JSisques/ddd-kit/issues/480)) ([b86a9bb](https://github.com/JSisques/ddd-kit/commit/b86a9bb390decd4ef5d45a7b32099281635f802d))
* **domain:** generate a deterministic UUID from a name ([#482](https://github.com/JSisques/ddd-kit/issues/482)) ([7f27ff2](https://github.com/JSisques/ddd-kit/commit/7f27ff2c0bd875eadbe8237d2a95286ecb362e70))

## [0.8.0](https://github.com/JSisques/ddd-kit/compare/v0.7.0...v0.8.0) (2026-12-26)


### Features

* **application:** say which fields of a command are wrong ([#473](https://github.com/JSisques/ddd-kit/issues/473)) ([88501ab](https://github.com/JSisques/ddd-kit/commit/88501abe9aa62d98326ab4e05e752f87133b8fee))
* **transport:** add the errors of gRPC ([#476](https://github.com/JSisques/ddd-kit/issues/476)) ([2355d2a](https://github.com/JSisques/ddd-kit/commit/2355d2a102599279c4bfcef9a46b8b9bab5ae385))
* **transport:** add the errors of tRPC ([#477](https://github.com/JSisques/ddd-kit/issues/477)) ([3c37ba5](https://github.com/JSisques/ddd-kit/commit/3c37ba5a232c2552895e4b498aa181e7475fae0a))


### Bug Fixes

* **transport:** reject NUL characters and years outside 0001 to 9999 in filters ([#470](https://github.com/JSisques/ddd-kit/issues/470)) ([9997398](https://github.com/JSisques/ddd-kit/commit/999739870a1cff8b1b3464cd4563e1010832813f))

## [0.7.0](https://github.com/JSisques/ddd-kit/compare/v0.6.0...v0.7.0) (2026-12-24)


### Features

* **domain:** declare a filter field by its type ([#463](https://github.com/JSisques/ddd-kit/issues/463)) ([a171d69](https://github.com/JSisques/ddd-kit/commit/a171d69a112e8dfc951ed922bcf39d4edcf38bae))
* **transport:** export toCriteria for any structured input ([#468](https://github.com/JSisques/ddd-kit/issues/468)) ([ac090e9](https://github.com/JSisques/ddd-kit/commit/ac090e956858305db99d471d803b6ce23ccb2168))
* **transport:** require the page size limits on the server ([#467](https://github.com/JSisques/ddd-kit/issues/467)) ([e6acdea](https://github.com/JSisques/ddd-kit/commit/e6acdea4404373d91de44800c9f4d58b2ca2cc52))

## [0.6.0](https://github.com/JSisques/ddd-kit/compare/v0.5.0...v0.6.0) (2026-12-24)


### ⚠ BREAKING CHANGES

* **transport:** `toCriteria` needs `fields`, a `FilterFieldRegistry`, in its second argument. A field or operator it does not allow is rejected with `INVALID_REQUEST`, so the later call to `assertAllowed` is no longer needed.

### Features

* **transport:** add a code to each problem of an invalid request ([#455](https://github.com/JSisques/ddd-kit/issues/455)) ([31b495d](https://github.com/JSisques/ddd-kit/commit/31b495d7a35a3a1e7b04423940d01aff14ae9a07))
* **transport:** add a code to the problems of filters, sorts and pagination ([#458](https://github.com/JSisques/ddd-kit/issues/458)) ([c821ecc](https://github.com/JSisques/ddd-kit/commit/c821eccb46e679f51595ccbd9cd5d0aa7a801c25))
* **transport:** report the errors of an MCP tool call to onError ([e4e83a4](https://github.com/JSisques/ddd-kit/commit/e4e83a4068b344aad26019ba7c8c6c559f4678ae))
* **transport:** require a field registry in toCriteria ([#460](https://github.com/JSisques/ddd-kit/issues/460)) ([e4e83a4](https://github.com/JSisques/ddd-kit/commit/e4e83a4068b344aad26019ba7c8c6c559f4678ae))

## [0.5.0](https://github.com/JSisques/ddd-kit/compare/v0.4.0...v0.5.0) (2026-12-23)


### ⚠ BREAKING CHANGES

* **application:** `IInbox` has a new method, `prune(processedBefore)`. Every inbox adapter has to add it. Code that only calls an inbox does not change.

### Features

* **application:** let the inbox delete old processed ids ([#450](https://github.com/JSisques/ddd-kit/issues/450)) ([cdb2161](https://github.com/JSisques/ddd-kit/commit/cdb2161ecb20f5e5ea07f060f8ee1f224baae75d))
* **presentation:** read a criteria from the query string ([#452](https://github.com/JSisques/ddd-kit/issues/452)) ([513d740](https://github.com/JSisques/ddd-kit/commit/513d74034542a2390f4fa5e501c00e888d787c10))

## [0.4.0](https://github.com/JSisques/ddd-kit/compare/v0.3.0...v0.4.0) (2026-12-23)


### ⚠ BREAKING CHANGES

* **application:** `IHealthIndicator.check` takes an `AbortSignal`. Code that calls `check()` through the port has to pass one. Indicators without parameters do not change.

### Features

* **application:** abort a health check that exceeds its time limit ([#446](https://github.com/JSisques/ddd-kit/issues/446)) ([4122178](https://github.com/JSisques/ddd-kit/commit/4122178b2fd53de36f96cda94f72f7f3009cadb0))

## [0.3.0](https://github.com/JSisques/ddd-kit/compare/v0.2.0...v0.3.0) (2026-12-23)


### ⚠ BREAKING CHANGES

* **application:** `LogLevel` includes `debug`. An implementation of `ILogger` that lists every level has to add it.

### Features

* **application:** add a debug level to ILogger ([#443](https://github.com/JSisques/ddd-kit/issues/443)) ([53875d4](https://github.com/JSisques/ddd-kit/commit/53875d43a028f2c87eae91c09b9713ff5f652ce0))

## [0.2.0](https://github.com/JSisques/ddd-kit/compare/v0.1.0...v0.2.0) (2026-12-23)


### ⚠ BREAKING CHANGES

* **domain:** `DomainEvent` and `generateEventMetadata` no longer fill in the envelope. Pass `occurredAt`, `aggregateId`, `aggregateType` and `aggregateVersion`; the domain never reads the clock. `IEventMetadata` also has `eventId`, and an invalid `occurredAt` throws `TypeError` (#53, #323)
* **domain:** `FILTER_OPERATORS` is now `FILTER_OPERATOR` and `SORT_DIRECTIONS` is now `SORT_DIRECTION` ([#99](https://github.com/JSisques/ddd-kit/issues/99))
* **domain:** `UuidValueObject` stores its value in lowercase. If you stored ids in uppercase, a lookup by the text of the id needs them converted ([#405](https://github.com/JSisques/ddd-kit/issues/405))
* **domain:** `Criteria` throws `RangeError` when `page` or `pageSize` is not a positive integer. `pageSize: Infinity` is no longer a way to ask for every item ([#397](https://github.com/JSisques/ddd-kit/issues/397))
* **domain:** let value object primitives hold null and nested values ([#290](https://github.com/JSisques/ddd-kit/issues/290)) (#427)
* **domain:** reject what JSON cannot carry in JsonValueObject ([#269](https://github.com/JSisques/ddd-kit/issues/269)) (#412)
* **domain:** reject a phone number that would be stored as another one ([#263](https://github.com/JSisques/ddd-kit/issues/263)) (#406)
* **domain:** link the operator of a filter to the type of its value ([#224](https://github.com/JSisques/ddd-kit/issues/224)) (#401)
* **application:** register integration event contracts by name and version ([#218](https://github.com/JSisques/ddd-kit/issues/218)) (#394)
* **application:** carry the correlation, cause and tenant in integration events ([#189](https://github.com/JSisques/ddd-kit/issues/189)) (#390)
* **domain:** move delete to its own port and take the aggregate ([#187](https://github.com/JSisques/ddd-kit/issues/187)) (#388)
* **domain:** version the state of a snapshot ([#184](https://github.com/JSisques/ddd-kit/issues/184)) (#385)
* **domain:** require the options of a value object when its type does ([#281](https://github.com/JSisques/ddd-kit/issues/281)) (#384)
* **infrastructure:** let several outbox relays share the work ([#206](https://github.com/JSisques/ddd-kit/issues/206)) (#379)
* **transport:** answer a repeated Idempotency-Key with the original result ([#242](https://github.com/JSisques/ddd-kit/issues/242)) (#352)
* **application:** scope idempotency keys and claim inbox messages in one step (#240, #241) ([#345](https://github.com/JSisques/ddd-kit/issues/345))
* **domain:** hide apply and restoreVersion from application code ([#234](https://github.com/JSisques/ddd-kit/issues/234)) (#343)
* **infrastructure:** require a dead letter queue in the outbox relay ([#213](https://github.com/JSisques/ddd-kit/issues/213)) (#329)

### Features

* **application:** add the cache port and its in-memory implementation ([#39](https://github.com/JSisques/ddd-kit/issues/39)) ([#77](https://github.com/JSisques/ddd-kit/issues/77)) ([0e8cbea](https://github.com/JSisques/ddd-kit/commit/0e8cbea680e651ce0303a508b4d143a1fd5a9959))
* **application:** add the health indicator port and its aggregator ([#40](https://github.com/JSisques/ddd-kit/issues/40)) ([#80](https://github.com/JSisques/ddd-kit/issues/80)) ([79470bb](https://github.com/JSisques/ddd-kit/commit/79470bbd1e8c839d83dae766ec3f5a5c6fa5ff1f))
* **application:** add the IntegrationEvent contract and the translator port ([#67](https://github.com/JSisques/ddd-kit/issues/67)) ([a9e1b12](https://github.com/JSisques/ddd-kit/commit/a9e1b12e8b8ffa752f30cf479a44729441c1b4fc))
* **application:** add the IProjection contract with rebuild from position 0 ([#42](https://github.com/JSisques/ddd-kit/issues/42)) ([#91](https://github.com/JSisques/ddd-kit/issues/91)) ([1d34341](https://github.com/JSisques/ddd-kit/commit/1d34341758a42cdff6381fc770461dae1de0a5bb))
* **application:** carry the correlation, cause and tenant in integration events ([#189](https://github.com/JSisques/ddd-kit/issues/189)) ([#390](https://github.com/JSisques/ddd-kit/issues/390)) ([9f00c75](https://github.com/JSisques/ddd-kit/commit/9f00c75e85bfa75c4a574b701db493e26d73ff0a))
* **application:** give inbox claims a token ([#360](https://github.com/JSisques/ddd-kit/issues/360)) ([f6ed597](https://github.com/JSisques/ddd-kit/commit/f6ed597174f50bc29323954ef93fa88e9f7e3ffd))
* **application:** let dead letters be replayed and removed ([#203](https://github.com/JSisques/ddd-kit/issues/203)) ([#324](https://github.com/JSisques/ddd-kit/issues/324)) ([cd2a3c6](https://github.com/JSisques/ddd-kit/commit/cd2a3c6cec22e61e85d41521ebb0c372f5e187f5))
* **application:** make IDeadLetterQueue.readAll asynchronous ([#201](https://github.com/JSisques/ddd-kit/issues/201)) ([#319](https://github.com/JSisques/ddd-kit/issues/319)) ([038335b](https://github.com/JSisques/ddd-kit/commit/038335b44dfb899cd91e9d775744a36e77dcaeef))
* **application:** make IProjection.project and rebuild asynchronous ([#202](https://github.com/JSisques/ddd-kit/issues/202)) ([#322](https://github.com/JSisques/ddd-kit/issues/322)) ([3705a61](https://github.com/JSisques/ddd-kit/commit/3705a612512b7c02d337ce66e1fc8f9dc3ece3fc))
* **application:** make the cache port asynchronous ([#200](https://github.com/JSisques/ddd-kit/issues/200)) ([#310](https://github.com/JSisques/ddd-kit/issues/310)) ([b3d573b](https://github.com/JSisques/ddd-kit/commit/b3d573bcf804deebf640e5a857452045c5f90ffc))
* **application:** register integration event contracts by name and version ([#218](https://github.com/JSisques/ddd-kit/issues/218)) ([#394](https://github.com/JSisques/ddd-kit/issues/394)) ([afeea56](https://github.com/JSisques/ddd-kit/commit/afeea56cd92fa22473255ebc2e15aeaf7a553806))
* **application:** report the error of a failed inbox release ([#361](https://github.com/JSisques/ddd-kit/issues/361)) ([#432](https://github.com/JSisques/ddd-kit/issues/432)) ([2eaa01d](https://github.com/JSisques/ddd-kit/commit/2eaa01d6e8310128f85331df8c17f7563134759c))
* **application:** scope idempotency keys and claim inbox messages in one step ([#240](https://github.com/JSisques/ddd-kit/issues/240), [#241](https://github.com/JSisques/ddd-kit/issues/241)) ([#345](https://github.com/JSisques/ddd-kit/issues/345)) ([8985642](https://github.com/JSisques/ddd-kit/commit/8985642c9d05c3a2a8ffd0a135857f68dc7658ba))
* build every layer of release 0.2.0 ([#12](https://github.com/JSisques/ddd-kit/issues/12)) ([04a15da](https://github.com/JSisques/ddd-kit/commit/04a15da8524de71141b50d4e92cd58e6b7067f43))
* **buses:** carry an execution context through the buses ([#61](https://github.com/JSisques/ddd-kit/issues/61)) ([b547afb](https://github.com/JSisques/ddd-kit/commit/b547afb74dc1eccf8d47db46c2f7b5f9c9d36261))
* **buses:** run bus middleware on dispatch, ask and publish ([#60](https://github.com/JSisques/ddd-kit/issues/60)) ([be48ac7](https://github.com/JSisques/ddd-kit/commit/be48ac70d9a20adb6a52fa16c65535d6716f4b88))
* **domain:** add EventSourcedAggregateRoot with apply and rehydration ([#63](https://github.com/JSisques/ddd-kit/issues/63)) ([5716c9c](https://github.com/JSisques/ddd-kit/commit/5716c9c051d1848287adae84d2a91632684a6dc5))
* **domain:** add the Entity base and make AggregateRoot extend it ([#52](https://github.com/JSisques/ddd-kit/issues/52)) ([28aeeee](https://github.com/JSisques/ddd-kit/commit/28aeeeeb9cfa31dda570435f2fa2e1d00bf0f2be))
* **domain:** compare JSON values without regard to the order of their keys ([#288](https://github.com/JSisques/ddd-kit/issues/288)) ([#425](https://github.com/JSisques/ddd-kit/issues/425)) ([492f12a](https://github.com/JSisques/ddd-kit/commit/492f12aa384c67f299ad5e5e250c3a8680ece8de))
* **domain:** complete the domain event envelope and inject the clock ([#53](https://github.com/JSisques/ddd-kit/issues/53)) ([7d91a4e](https://github.com/JSisques/ddd-kit/commit/7d91a4e093095577380927f8634417056c20c4bd))
* **domain:** hide apply and restoreVersion from application code ([#234](https://github.com/JSisques/ddd-kit/issues/234)) ([#343](https://github.com/JSisques/ddd-kit/issues/343)) ([76e0343](https://github.com/JSisques/ddd-kit/commit/76e034372e76163773bb1f289cc9605e49a46afb))
* **domain:** let value object primitives hold null and nested values ([#290](https://github.com/JSisques/ddd-kit/issues/290)) ([#427](https://github.com/JSisques/ddd-kit/issues/427)) ([2b9b05b](https://github.com/JSisques/ddd-kit/commit/2b9b05b006aedfcda42f9986bf11b85e620d247a))
* **domain:** make UrlValueObject guarantee a valid URL ([#271](https://github.com/JSisques/ddd-kit/issues/271)) ([#414](https://github.com/JSisques/ddd-kit/issues/414)) ([a67db84](https://github.com/JSisques/ddd-kit/commit/a67db84f65c0fa5396c1b7022469cfa0505ca70c))
* **domain:** move delete to its own port and take the aggregate ([#187](https://github.com/JSisques/ddd-kit/issues/187)) ([#388](https://github.com/JSisques/ddd-kit/issues/388)) ([29d5a77](https://github.com/JSisques/ddd-kit/commit/29d5a771eb276b1f0bb4a35c42a6a73b52c7448e))
* **domain:** port the color, hex and json value objects from nestjs-kit ([#59](https://github.com/JSisques/ddd-kit/issues/59)) ([78b5ea0](https://github.com/JSisques/ddd-kit/commit/78b5ea0336db93ca7f64a171b95412d8f82ca188))
* **domain:** port the file value objects from nestjs-kit ([#56](https://github.com/JSisques/ddd-kit/issues/56)) ([4794b3d](https://github.com/JSisques/ddd-kit/commit/4794b3d3d49cb287b8ed99f79c94f98c1b5c6e3c))
* **domain:** port the number and measure value objects from nestjs-kit ([#57](https://github.com/JSisques/ddd-kit/issues/57)) ([2806df9](https://github.com/JSisques/ddd-kit/commit/2806df9da141293de363e39571136330db874ee7))
* **domain:** port the web value objects from nestjs-kit ([#55](https://github.com/JSisques/ddd-kit/issues/55)) ([e007233](https://github.com/JSisques/ddd-kit/commit/e0072337e2fc3c56dd3bdbb603ecf0432c95b58d))
* **domain:** version the state of a snapshot ([#184](https://github.com/JSisques/ddd-kit/issues/184)) ([#385](https://github.com/JSisques/ddd-kit/issues/385)) ([b6e6667](https://github.com/JSisques/ddd-kit/commit/b6e66672d6ab05f58c5d32e2a43094266cec1dc2))
* **graphql:** add the GraphQL subpath with criteria, pagination inputs and error mapping ([#86](https://github.com/JSisques/ddd-kit/issues/86)) ([2741bc6](https://github.com/JSisques/ddd-kit/commit/2741bc6203b8f86ce4ae4e00a2b4647738b3044e))
* **infrastructure:** add snapshots to the event-sourced repository ([#66](https://github.com/JSisques/ddd-kit/issues/66)) ([d6f5345](https://github.com/JSisques/ddd-kit/commit/d6f5345890214a24af6cb2adfdb845d23361245b))
* **infrastructure:** add the circuit breaker ([#37](https://github.com/JSisques/ddd-kit/issues/37)) ([#89](https://github.com/JSisques/ddd-kit/issues/89)) ([fc6c3f9](https://github.com/JSisques/ddd-kit/commit/fc6c3f91c97a9d4829b8135e2b418ae8ca2533d3))
* **infrastructure:** add the event store port and its in-memory implementation ([#64](https://github.com/JSisques/ddd-kit/issues/64)) ([3064b34](https://github.com/JSisques/ddd-kit/commit/3064b34bd6933de861986775cb8936d42760ff6a))
* **infrastructure:** add the generic EventSourcedRepository ([#65](https://github.com/JSisques/ddd-kit/issues/65)) ([02a9df2](https://github.com/JSisques/ddd-kit/commit/02a9df2107bf44733c452655a68b5fd377671418))
* **infrastructure:** add the IPersistenceMapper contract ([#54](https://github.com/JSisques/ddd-kit/issues/54)) ([8df920e](https://github.com/JSisques/ddd-kit/commit/8df920ec221d1e34cdddf64ea3460b293ed7875c))
* **infrastructure:** add the timeout through AbortSignal ([#38](https://github.com/JSisques/ddd-kit/issues/38)) ([#90](https://github.com/JSisques/ddd-kit/issues/90)) ([052288a](https://github.com/JSisques/ddd-kit/commit/052288a096b4ec4e02b464e58308faffe9b1d10d))
* **infrastructure:** add the unit of work port and its command-bus middleware ([#62](https://github.com/JSisques/ddd-kit/issues/62)) ([5da8864](https://github.com/JSisques/ddd-kit/commit/5da886413e88fc163b92e5720b11448750d2af0c))
* **infrastructure:** connect the consumer to the inbox, the retry policy and the dead letter queue ([#196](https://github.com/JSisques/ddd-kit/issues/196)) ([#375](https://github.com/JSisques/ddd-kit/issues/375)) ([591dce9](https://github.com/JSisques/ddd-kit/commit/591dce9e959c7564812eda6dfcb5818846ab32ee))
* **infrastructure:** let CircuitBreaker ignore business errors ([#205](https://github.com/JSisques/ddd-kit/issues/205)) ([#335](https://github.com/JSisques/ddd-kit/issues/335)) ([8ff1dd2](https://github.com/JSisques/ddd-kit/commit/8ff1dd2cccad2ae0a55804fa6748ceee3f9cb2c8))
* **infrastructure:** let RetryPolicy skip errors that are not worth retrying ([#204](https://github.com/JSisques/ddd-kit/issues/204)) ([#327](https://github.com/JSisques/ddd-kit/issues/327)) ([bd75058](https://github.com/JSisques/ddd-kit/commit/bd7505814f1868814ac0f2d0155b4389f477fd45))
* **infrastructure:** let several outbox relays share the work ([#206](https://github.com/JSisques/ddd-kit/issues/206)) ([#379](https://github.com/JSisques/ddd-kit/issues/379)) ([ca5d533](https://github.com/JSisques/ddd-kit/commit/ca5d53387844e02331515bf6307c8bf4f644fd08))
* **messaging:** add message publisher and consumer ports ([#69](https://github.com/JSisques/ddd-kit/issues/69)) ([fcda574](https://github.com/JSisques/ddd-kit/commit/fcda57466f87f191a75ad7bf331bc13231eae8a5))
* **messaging:** add the dead letter queue port ([#72](https://github.com/JSisques/ddd-kit/issues/72)) ([2e16478](https://github.com/JSisques/ddd-kit/commit/2e16478cb6669d1f8b8721e202922628d38e3e46))
* **messaging:** add the inbox and the duplicate-dropping middleware ([#75](https://github.com/JSisques/ddd-kit/issues/75)) ([f5f122e](https://github.com/JSisques/ddd-kit/commit/f5f122e4f4205da4c253f881eabacbee2ec68610))
* **messaging:** add the message serializer and the event name registry ([#68](https://github.com/JSisques/ddd-kit/issues/68)) ([49ced03](https://github.com/JSisques/ddd-kit/commit/49ced0388d8c19d514e156a9610893ed067ad79b))
* **messaging:** add the outbox and its relay ([#73](https://github.com/JSisques/ddd-kit/issues/73)) ([2358278](https://github.com/JSisques/ddd-kit/commit/2358278b7fa8d8d94b38e6dcb753bb73501cfe78))
* **messaging:** add the retry policy with exponential backoff and jitter ([#70](https://github.com/JSisques/ddd-kit/issues/70)) ([dc743bb](https://github.com/JSisques/ddd-kit/commit/dc743bb63ea8d1e9532efc9090f3eb0ec13664a3))
* **observability:** add the logger and metrics ports and their bus middlewares ([#78](https://github.com/JSisques/ddd-kit/issues/78)) ([edc293e](https://github.com/JSisques/ddd-kit/commit/edc293ec8d7528cd13c7ec05c8bc472d42bc9348)), refs [#41](https://github.com/JSisques/ddd-kit/issues/41)
* **presentation:** add the client helper for correlation and idempotency headers ([#49](https://github.com/JSisques/ddd-kit/issues/49)) ([#96](https://github.com/JSisques/ddd-kit/issues/96)) ([b168d8a](https://github.com/JSisques/ddd-kit/commit/b168d8a7fb3b6fed45e02a49acabaaf3f88b4277))
* **presentation:** map GraphQL response errors to ProblemDetailsError ([#50](https://github.com/JSisques/ddd-kit/issues/50)) ([#98](https://github.com/JSisques/ddd-kit/issues/98)) ([14ad3e0](https://github.com/JSisques/ddd-kit/commit/14ad3e04afa9916bcd732ff4b82f71ea269a04ea))
* **transport:** add an exception for a denied permission ([#258](https://github.com/JSisques/ddd-kit/issues/258)) ([#368](https://github.com/JSisques/ddd-kit/issues/368)) ([84d233f](https://github.com/JSisques/ddd-kit/commit/84d233fe76affa75bd1e5d848bc5a57ad0627888))
* **transport:** add the authenticator and authorizer ports ([#43](https://github.com/JSisques/ddd-kit/issues/43)) ([#93](https://github.com/JSisques/ddd-kit/issues/93)) ([ac030e3](https://github.com/JSisques/ddd-kit/commit/ac030e31aea997b8af2d6af95a7615b09c8662aa))
* **transport:** add the liveness and readiness responses ([#46](https://github.com/JSisques/ddd-kit/issues/46)) ([#82](https://github.com/JSisques/ddd-kit/issues/82)) ([756f96d](https://github.com/JSisques/ddd-kit/commit/756f96db32e58dcbea537186ac035e0f96a84b46))
* **transport:** add the MCP subpath with a tool registry ([#84](https://github.com/JSisques/ddd-kit/issues/84)) ([027ee3a](https://github.com/JSisques/ddd-kit/commit/027ee3a2571569fff3757cb4317b41ebd52757f6))
* **transport:** answer 504 and 503 to the timeout and circuit breaker errors ([#257](https://github.com/JSisques/ddd-kit/issues/257)) ([#366](https://github.com/JSisques/ddd-kit/issues/366)) ([a81391f](https://github.com/JSisques/ddd-kit/commit/a81391ffa35e562be258588047f5a4fe2bcc549f))
* **transport:** answer a repeated Idempotency-Key with the original result ([#242](https://github.com/JSisques/ddd-kit/issues/242)) ([#352](https://github.com/JSisques/ddd-kit/issues/352)) ([73c0f1e](https://github.com/JSisques/ddd-kit/commit/73c0f1e84045bbdafd0bd83fb7112c0061c09de8))
* **transport:** build the execution context from request headers ([#44](https://github.com/JSisques/ddd-kit/issues/44)) ([#94](https://github.com/JSisques/ddd-kit/issues/94)) ([15484bb](https://github.com/JSisques/ddd-kit/commit/15484bba795f3c3203018992085bc534f9d4caf8))
* **transport:** honor the Idempotency-Key header through the inbox ([#79](https://github.com/JSisques/ddd-kit/issues/79)) ([65800eb](https://github.com/JSisques/ddd-kit/commit/65800ebc63a6302ebfcb423f3e06161f7940b557))
* **transport:** let mcp tools validate asynchronously, declare a schema and report invalid fields ([#246](https://github.com/JSisques/ddd-kit/issues/246), [#247](https://github.com/JSisques/ddd-kit/issues/247), [#248](https://github.com/JSisques/ddd-kit/issues/248)) ([#353](https://github.com/JSisques/ddd-kit/issues/353)) ([39ae739](https://github.com/JSisques/ddd-kit/commit/39ae73905b17cf21090c52baa0e610d596c2a279))
* **transport:** run mcp tool calls with the context of the client ([#249](https://github.com/JSisques/ddd-kit/issues/249)) ([#358](https://github.com/JSisques/ddd-kit/issues/358)) ([f776e45](https://github.com/JSisques/ddd-kit/commit/f776e4580ec0847e65f97434df29487040cd23a4))
* **transport:** support default and maximum page size in GraphQL inputs ([#124](https://github.com/JSisques/ddd-kit/issues/124)) ([#146](https://github.com/JSisques/ddd-kit/issues/146)) ([bb7daf5](https://github.com/JSisques/ddd-kit/commit/bb7daf50ae5b836b98b8955751177c385d5ae743))


### Bug Fixes

* **application:** keep the identity of overlapping requests apart ([#190](https://github.com/JSisques/ddd-kit/issues/190)) ([#391](https://github.com/JSisques/ddd-kit/issues/391)) ([a758a88](https://github.com/JSisques/ddd-kit/commit/a758a88868e3078e3c45d7c32ada49383a3d7638))
* **application:** keep undefined in the result of queries and commands ([#191](https://github.com/JSisques/ddd-kit/issues/191)) ([#312](https://github.com/JSisques/ddd-kit/issues/312)) ([ad8900a](https://github.com/JSisques/ddd-kit/commit/ad8900a5696707a80c4a93b0f94ec63b15e4f746))
* **application:** refuse a handler that needs a subclass of its message ([#217](https://github.com/JSisques/ddd-kit/issues/217)) ([#393](https://github.com/JSisques/ddd-kit/issues/393)) ([6ee92ae](https://github.com/JSisques/ddd-kit/commit/6ee92ae72d32db7b4bbe0c6798c0ad54931c5d8d))
* **application:** reject a dead letter message with a null event ([#215](https://github.com/JSisques/ddd-kit/issues/215)) ([#333](https://github.com/JSisques/ddd-kit/issues/333)) ([ca22762](https://github.com/JSisques/ddd-kit/commit/ca2276231e28b7f2644ac9c176b53ef39d2812a5))
* **application:** reject health indicators that share a name ([#197](https://github.com/JSisques/ddd-kit/issues/197)) ([#376](https://github.com/JSisques/ddd-kit/issues/376)) ([b8dff35](https://github.com/JSisques/ddd-kit/commit/b8dff3552fab69ef6096e718491a48f5ac0dd626))
* **application:** report an indicator without a valid result as unhealthy ([#198](https://github.com/JSisques/ddd-kit/issues/198)) ([#377](https://github.com/JSisques/ddd-kit/issues/377)) ([d4abe72](https://github.com/JSisques/ddd-kit/commit/d4abe722837a232ade4ec6e90dd666fe6d1afeb9))
* **application:** stop waiting for a health indicator that hangs ([#199](https://github.com/JSisques/ddd-kit/issues/199)) ([#378](https://github.com/JSisques/ddd-kit/issues/378)) ([1d10350](https://github.com/JSisques/ddd-kit/commit/1d1035078103b7915181b96411bc6323f60411d6))
* **application:** tell commands and queries apart in the type system ([#216](https://github.com/JSisques/ddd-kit/issues/216)) ([#392](https://github.com/JSisques/ddd-kit/issues/392)) ([9b9e89e](https://github.com/JSisques/ddd-kit/commit/9b9e89e5f257cc196be2b024b1622cb03279386b))
* **domain:** accept every valid locale, timezone and IP ([#163](https://github.com/JSisques/ddd-kit/issues/163)) ([#166](https://github.com/JSisques/ddd-kit/issues/166)) ([6408c30](https://github.com/JSisques/ddd-kit/commit/6408c305c031b7269fd0fef747902d0e33b15a43))
* **domain:** copy and freeze the filters and sorts of a criteria ([#222](https://github.com/JSisques/ddd-kit/issues/222)) ([#398](https://github.com/JSisques/ddd-kit/issues/398)) ([8762185](https://github.com/JSisques/ddd-kit/commit/87621856d3faa71431406d5ae90f825dea9425e1))
* **domain:** copy and validate the occurredAt of a domain event ([#227](https://github.com/JSisques/ddd-kit/issues/227)) ([#323](https://github.com/JSisques/ddd-kit/issues/323)) ([f9b9f08](https://github.com/JSisques/ddd-kit/commit/f9b9f08b18f91f13f8088181f1a9acecebcdce38))
* **domain:** copy the operators of the filter field registry ([#223](https://github.com/JSisques/ddd-kit/issues/223)) ([#399](https://github.com/JSisques/ddd-kit/issues/399)) ([d45ea57](https://github.com/JSisques/ddd-kit/commit/d45ea57bce57778ce9f3434e48ca609dad6adc10))
* **domain:** copy the options of a value object ([#282](https://github.com/JSisques/ddd-kit/issues/282)) ([#418](https://github.com/JSisques/ddd-kit/issues/418)) ([1ce35e1](https://github.com/JSisques/ddd-kit/commit/1ce35e1292bf949d0af773d485b84d19b83bab64))
* **domain:** count the decimals of dimensions in exponent notation ([#274](https://github.com/JSisques/ddd-kit/issues/274)) ([#416](https://github.com/JSisques/ddd-kit/issues/416)) ([5627c8b](https://github.com/JSisques/ddd-kit/commit/5627c8b7d366f39400f174a911c6efd511d023d1))
* **domain:** define aggregateVersion as the version after the event ([#169](https://github.com/JSisques/ddd-kit/issues/169)) ([#305](https://github.com/JSisques/ddd-kit/issues/305)) ([bd0cc52](https://github.com/JSisques/ddd-kit/commit/bd0cc52cdb33181eb786511c3765a9f0fe66e7f6))
* **domain:** freeze the value of DimensionsValueObject ([#261](https://github.com/JSisques/ddd-kit/issues/261)) ([#404](https://github.com/JSisques/ddd-kit/issues/404)) ([9763fa2](https://github.com/JSisques/ddd-kit/commit/9763fa2dd5ed4da3f5753a18d6f2fd97bbf55fe3))
* **domain:** generate correlation ids without crypto.randomUUID ([#233](https://github.com/JSisques/ddd-kit/issues/233)) ([#338](https://github.com/JSisques/ddd-kit/issues/338)) ([f583892](https://github.com/JSisques/ddd-kit/commit/f5838924a14203727ee417175afda8788899f116))
* **domain:** ignore the keys JsonValueObject inherits ([#266](https://github.com/JSisques/ddd-kit/issues/266)) ([#409](https://github.com/JSisques/ddd-kit/issues/409)) ([b267387](https://github.com/JSisques/ddd-kit/commit/b2673873109705c689b618c3ac4e8f67a55ce3fc))
* **domain:** keep a __proto__ key of the JSON as a normal key ([#267](https://github.com/JSisques/ddd-kit/issues/267)) ([#410](https://github.com/JSisques/ddd-kit/issues/410)) ([90e0672](https://github.com/JSisques/ddd-kit/commit/90e06728abf73a55fc469e4dda3d3f8da40c86b7))
* **domain:** keep JsonValueObject from being changed from outside ([#259](https://github.com/JSisques/ddd-kit/issues/259)) ([#369](https://github.com/JSisques/ddd-kit/issues/369)) ([14baf4a](https://github.com/JSisques/ddd-kit/commit/14baf4aef4846ab5bf2167b148f38ee556eae481))
* **domain:** keep NumericRangeValueObject from being changed from outside ([#260](https://github.com/JSisques/ddd-kit/issues/260)) ([#403](https://github.com/JSisques/ddd-kit/issues/403)) ([d797743](https://github.com/JSisques/ddd-kit/commit/d7977436ba78bb4832706c77a644e916a5a012f9))
* **domain:** keep the arrays on the path of JsonValueObject.setNested ([#268](https://github.com/JSisques/ddd-kit/issues/268)) ([#411](https://github.com/JSisques/ddd-kit/issues/411)) ([cfe79c3](https://github.com/JSisques/ddd-kit/commit/cfe79c3f22df77eaa8298cd50aa641f926c823d3))
* **domain:** keep the distance between vectors from overflowing ([#299](https://github.com/JSisques/ddd-kit/issues/299)) ([#428](https://github.com/JSisques/ddd-kit/issues/428)) ([d2abe0b](https://github.com/JSisques/ddd-kit/commit/d2abe0bbb3fa5250f7402925158c185884c45229))
* **domain:** leave the pattern of the caller untouched ([#283](https://github.com/JSisques/ddd-kit/issues/283)) ([#420](https://github.com/JSisques/ddd-kit/issues/420)) ([7921851](https://github.com/JSisques/ddd-kit/commit/7921851b6d55723421be3f55f91fe958add8c4a6))
* **domain:** let a state-stored aggregate be saved twice ([#179](https://github.com/JSisques/ddd-kit/issues/179)) ([#309](https://github.com/JSisques/ddd-kit/issues/309)) ([d24373d](https://github.com/JSisques/ddd-kit/commit/d24373d3c2a73d7efcd9090c9e8e94174753188c))
* **domain:** link the operator of a filter to the type of its value ([#224](https://github.com/JSisques/ddd-kit/issues/224)) ([#401](https://github.com/JSisques/ddd-kit/issues/401)) ([7551c6d](https://github.com/JSisques/ddd-kit/commit/7551c6d192ced3a65fceb5898e0cb69a900315a1))
* **domain:** make the event store and snapshot ports asynchronous ([#168](https://github.com/JSisques/ddd-kit/issues/168)) ([#297](https://github.com/JSisques/ddd-kit/issues/297)) ([4953697](https://github.com/JSisques/ddd-kit/commit/4953697c0cc9d96a52c1f12cbcc14f7593a5f119))
* **domain:** name the versions of a version conflict ([#180](https://github.com/JSisques/ddd-kit/issues/180)) ([#314](https://github.com/JSisques/ddd-kit/issues/314)) ([8602c62](https://github.com/JSisques/ddd-kit/commit/8602c62a2be93d5da0fd141c795a1acf54417b0e))
* **domain:** read the global stream after the checkpoint ([#172](https://github.com/JSisques/ddd-kit/issues/172)) ([#301](https://github.com/JSisques/ddd-kit/issues/301)) ([8f2888d](https://github.com/JSisques/ddd-kit/commit/8f2888de7e9078292f9e74a533d5ba9767857dcd))
* **domain:** reject a criteria whose page or size is not a positive integer ([#221](https://github.com/JSisques/ddd-kit/issues/221)) ([#397](https://github.com/JSisques/ddd-kit/issues/397)) ([ba61d52](https://github.com/JSisques/ddd-kit/commit/ba61d52135e41237b9a64ab356d766308d57d026))
* **domain:** reject a phone number that would be stored as another one ([#263](https://github.com/JSisques/ddd-kit/issues/263)) ([#406](https://github.com/JSisques/ddd-kit/issues/406)) ([8d1075e](https://github.com/JSisques/ddd-kit/commit/8d1075e505e421a1dc5038e5445e9d9e756713b4))
* **domain:** reject color channels out of range ([#265](https://github.com/JSisques/ddd-kit/issues/265)) ([#408](https://github.com/JSisques/ddd-kit/issues/408)) ([9f7ef8d](https://github.com/JSisques/ddd-kit/commit/9f7ef8d11b097ceac2d5899b894856f36fcb9729))
* **domain:** reject events with non-consecutive versions ([#170](https://github.com/JSisques/ddd-kit/issues/170)) ([#306](https://github.com/JSisques/ddd-kit/issues/306)) ([a78849a](https://github.com/JSisques/ddd-kit/commit/a78849add6af4bd9a850d549d4c9b12bf1bf6d2a))
* **domain:** reject input of the wrong type with the exception of each value object ([#284](https://github.com/JSisques/ddd-kit/issues/284)) ([#421](https://github.com/JSisques/ddd-kit/issues/421)) ([9a62ed7](https://github.com/JSisques/ddd-kit/commit/9a62ed7ca694d42d48dac0bf2679d35973a616c1))
* **domain:** reject JSON deeper than maxDepth without overflowing the stack ([#270](https://github.com/JSisques/ddd-kit/issues/270)) ([#413](https://github.com/JSisques/ddd-kit/issues/413)) ([b295ade](https://github.com/JSisques/ddd-kit/commit/b295adee56b56580577cb3ea3b09dd9bc3c9fb37))
* **domain:** reject letters inside a phone code ([#264](https://github.com/JSisques/ddd-kit/issues/264)) ([#407](https://github.com/JSisques/ddd-kit/issues/407)) ([74d9977](https://github.com/JSisques/ddd-kit/commit/74d9977323c422dc72d1964446c5d1b6c9f8d965))
* **domain:** reject misplaced dots in the local part of an email ([#285](https://github.com/JSisques/ddd-kit/issues/285)) ([#422](https://github.com/JSisques/ddd-kit/issues/422)) ([d0f13b3](https://github.com/JSisques/ddd-kit/commit/d0f13b3a6c359cfe89024be63913e32b35de1855))
* **domain:** reject what JSON cannot carry in JsonValueObject ([#269](https://github.com/JSisques/ddd-kit/issues/269)) ([#412](https://github.com/JSisques/ddd-kit/issues/412)) ([e8cf354](https://github.com/JSisques/ddd-kit/commit/e8cf354c6bba677d6f9f0db351b7fb21dc40cb9f))
* **domain:** require the options of a value object when its type does ([#281](https://github.com/JSisques/ddd-kit/issues/281)) ([#384](https://github.com/JSisques/ddd-kit/issues/384)) ([8638d9f](https://github.com/JSisques/ddd-kit/commit/8638d9f2db40010892491dc5744514da7edb0edf))
* **domain:** store IPv6 addresses in their canonical form ([#278](https://github.com/JSisques/ddd-kit/issues/278)) ([#380](https://github.com/JSisques/ddd-kit/issues/380)) ([44f1ace](https://github.com/JSisques/ddd-kit/commit/44f1ace14aa98e5c488e03749c4b28d87adb47d9))
* **domain:** store UuidValueObject in lowercase ([#262](https://github.com/JSisques/ddd-kit/issues/262)) ([#405](https://github.com/JSisques/ddd-kit/issues/405)) ([6db2f9d](https://github.com/JSisques/ddd-kit/commit/6db2f9da88fef705d8b8fae98b7283a3be7552aa))
* **domain:** tell null apart in the helpers of JsonValueObject ([#289](https://github.com/JSisques/ddd-kit/issues/289)) ([#426](https://github.com/JSisques/ddd-kit/issues/426)) ([919b56d](https://github.com/JSisques/ddd-kit/commit/919b56dc05eb4125aa68466ce4c7e0bf03661a59))
* **domain:** throw when a hex value does not fit in a number ([#287](https://github.com/JSisques/ddd-kit/issues/287)) ([#424](https://github.com/JSisques/ddd-kit/issues/424)) ([3d3eaa2](https://github.com/JSisques/ddd-kit/commit/3d3eaa2b281a136dd9076414781343a22682ee40))
* **domain:** treat 0 and -0 as the same value ([#279](https://github.com/JSisques/ddd-kit/issues/279)) ([#382](https://github.com/JSisques/ddd-kit/issues/382)) ([353c452](https://github.com/JSisques/ddd-kit/commit/353c4522d124004fdb77e784e29f49286b7dcd7a))
* **domain:** update the list of phone codes ([#286](https://github.com/JSisques/ddd-kit/issues/286)) ([#423](https://github.com/JSisques/ddd-kit/issues/423)) ([7535945](https://github.com/JSisques/ddd-kit/commit/7535945d33edd00aeb0064abd78667ba09fb8926))
* **domain:** validate the options of DimensionsValueObject ([#275](https://github.com/JSisques/ddd-kit/issues/275)) ([#417](https://github.com/JSisques/ddd-kit/issues/417)) ([f68d001](https://github.com/JSisques/ddd-kit/commit/f68d001244022477060d6eec0fffabf4bd6ef7e2))
* **infrastructure:** await the asynchronous changes of a unit of work ([#232](https://github.com/JSisques/ddd-kit/issues/232)) ([#337](https://github.com/JSisques/ddd-kit/issues/337)) ([4e8ee76](https://github.com/JSisques/ddd-kit/commit/4e8ee763b53bcaa7ea36f6b204e4123025918588))
* **infrastructure:** clear the timeout when the work throws synchronously ([#176](https://github.com/JSisques/ddd-kit/issues/176)) ([#307](https://github.com/JSisques/ddd-kit/issues/307)) ([4fbe0de](https://github.com/JSisques/ddd-kit/commit/4fbe0dea6991100dc3c6afbf149fbe9b4130c6d1))
* **infrastructure:** copy the snapshots of the in-memory store ([#182](https://github.com/JSisques/ddd-kit/issues/182)) ([#370](https://github.com/JSisques/ddd-kit/issues/370)) ([be313e3](https://github.com/JSisques/ddd-kit/commit/be313e32621efebeadadb8a717bc78cfc78159f5))
* **infrastructure:** copy the values InMemoryInbox stores ([#362](https://github.com/JSisques/ddd-kit/issues/362)) ([#433](https://github.com/JSisques/ddd-kit/issues/433)) ([5a62a02](https://github.com/JSisques/ddd-kit/commit/5a62a024ecae5693604770d3896edf36d351142d))
* **infrastructure:** copy the views of the in-memory read repository ([#229](https://github.com/JSisques/ddd-kit/issues/229)) ([#330](https://github.com/JSisques/ddd-kit/issues/330)) ([3695d3d](https://github.com/JSisques/ddd-kit/commit/3695d3df3201fe64f48bd48f658ff516325eb38e))
* **infrastructure:** correct circuit breaker failure timing and half-open probe handling ([#88](https://github.com/JSisques/ddd-kit/issues/88)) ([#138](https://github.com/JSisques/ddd-kit/issues/138)) ([be0b2cf](https://github.com/JSisques/ddd-kit/commit/be0b2cfa1c19e113d465241ec38d0e0f4409f7a9))
* **infrastructure:** define how to recover the events of a failed publish ([#178](https://github.com/JSisques/ddd-kit/issues/178)) ([#311](https://github.com/JSisques/ddd-kit/issues/311)) ([7f46393](https://github.com/JSisques/ddd-kit/commit/7f46393d4abb39dfe0f37f20e921519f35360712))
* **infrastructure:** do not run the work when the signal is already aborted ([#211](https://github.com/JSisques/ddd-kit/issues/211)) ([#313](https://github.com/JSisques/ddd-kit/issues/313)) ([a5dacd5](https://github.com/JSisques/ddd-kit/commit/a5dacd50c7f3a6091eb08f63916b49414dc871d7))
* **infrastructure:** freeze the records of the in-memory event store ([#228](https://github.com/JSisques/ddd-kit/issues/228)) ([#328](https://github.com/JSisques/ddd-kit/issues/328)) ([938de7d](https://github.com/JSisques/ddd-kit/commit/938de7d5109dd13d887f1c05032624076f92e9c4))
* **infrastructure:** give each Date id its own storage key ([#185](https://github.com/JSisques/ddd-kit/issues/185)) ([#386](https://github.com/JSisques/ddd-kit/issues/386)) ([63f8ead](https://github.com/JSisques/ddd-kit/commit/63f8eadeea928c571edc0a181cc23e7c2651bfe0))
* **infrastructure:** give the right reason when a half-open probe is in flight ([#136](https://github.com/JSisques/ddd-kit/issues/136)) ([#151](https://github.com/JSisques/ddd-kit/issues/151)) ([006311e](https://github.com/JSisques/ddd-kit/commit/006311ea2ccfca97b2ba1b537cd10ff6479127a8))
* **infrastructure:** ignore calls admitted before the circuit breaker opened ([#139](https://github.com/JSisques/ddd-kit/issues/139)) ([#164](https://github.com/JSisques/ddd-kit/issues/164)) ([f55202e](https://github.com/JSisques/ddd-kit/commit/f55202e1d41911ec9259c7f192116574e8f0c90d))
* **infrastructure:** isolate overlapping units of work ([#167](https://github.com/JSisques/ddd-kit/issues/167)) ([#298](https://github.com/JSisques/ddd-kit/issues/298)) ([fd36cad](https://github.com/JSisques/ddd-kit/commit/fd36cadf224028c5a7f4a208c66d716064b81fc6))
* **infrastructure:** join the running relay instead of overlapping it ([#212](https://github.com/JSisques/ddd-kit/issues/212)) ([#320](https://github.com/JSisques/ddd-kit/issues/320)) ([af7b6db](https://github.com/JSisques/ddd-kit/commit/af7b6db4a124b85421e0c845af5c3f6797bfc19b))
* **infrastructure:** keep NaN out of range filters and sort it last ([#186](https://github.com/JSisques/ddd-kit/issues/186)) ([#387](https://github.com/JSisques/ddd-kit/issues/387)) ([f2956a4](https://github.com/JSisques/ddd-kit/commit/f2956a4905e2e7edc5f5cf4279d84164546435a8))
* **infrastructure:** keep outbox entries pending during a broker outage ([#173](https://github.com/JSisques/ddd-kit/issues/173)) ([#304](https://github.com/JSisques/ddd-kit/issues/304)) ([591dcb5](https://github.com/JSisques/ddd-kit/commit/591dcb575333e7d7289c5dbe685a3ffb67d766b3))
* **infrastructure:** keep the event streams of each aggregate type apart ([#171](https://github.com/JSisques/ddd-kit/issues/171)) ([#300](https://github.com/JSisques/ddd-kit/issues/300)) ([770db9c](https://github.com/JSisques/ddd-kit/commit/770db9c14bd1ad9937063f9706d6fa5849607272))
* **infrastructure:** keep the handler's outcome when an observability adapter fails ([#193](https://github.com/JSisques/ddd-kit/issues/193)) ([#372](https://github.com/JSisques/ddd-kit/issues/372)) ([fff9dd5](https://github.com/JSisques/ddd-kit/commit/fff9dd58b82351124440f2930490ee94de61f2af))
* **infrastructure:** keep the publish error when the dead letter cannot be recorded ([#214](https://github.com/JSisques/ddd-kit/issues/214)) ([#332](https://github.com/JSisques/ddd-kit/issues/332)) ([f13649c](https://github.com/JSisques/ddd-kit/commit/f13649cadafc10b947bd0c5d76fdbfeb04f59728))
* **infrastructure:** let the in-memory consumer take middleware ([#195](https://github.com/JSisques/ddd-kit/issues/195)) ([#374](https://github.com/JSisques/ddd-kit/issues/374)) ([523ab18](https://github.com/JSisques/ddd-kit/commit/523ab18215b68e34e6b005674a073269b557e219))
* **infrastructure:** let the in-memory repositories join the unit of work ([#177](https://github.com/JSisques/ddd-kit/issues/177)) ([#308](https://github.com/JSisques/ddd-kit/issues/308)) ([814b620](https://github.com/JSisques/ddd-kit/commit/814b620de8474ca28b7a9f46f1933d5e7b5ab957))
* **infrastructure:** make each event the handled message of its handlers ([#188](https://github.com/JSisques/ddd-kit/issues/188)) ([#389](https://github.com/JSisques/ddd-kit/issues/389)) ([753bfa1](https://github.com/JSisques/ddd-kit/commit/753bfa116d2e498663521ceccb99fd20cb43fc2c))
* **infrastructure:** never match a number with a date ([#225](https://github.com/JSisques/ddd-kit/issues/225)) ([#402](https://github.com/JSisques/ddd-kit/issues/402)) ([bebf003](https://github.com/JSisques/ddd-kit/commit/bebf003882ea4bdf3ee88b19097f743fa3bd5592))
* **infrastructure:** never throw from the console logger and write errors in full ([#194](https://github.com/JSisques/ddd-kit/issues/194)) ([#373](https://github.com/JSisques/ddd-kit/issues/373)) ([a18d40d](https://github.com/JSisques/ddd-kit/commit/a18d40d0267fce1ece68309fcab5e6bcbc956535))
* **infrastructure:** refuse an invalid date in FixedClock ([#208](https://github.com/JSisques/ddd-kit/issues/208)) ([#359](https://github.com/JSisques/ddd-kit/issues/359)) ([dbca1e5](https://github.com/JSisques/ddd-kit/commit/dbca1e5bf2d4a9bfa7f922e5a1e7b2f745dd2362))
* **infrastructure:** reject a cache time to live that is not finite ([#207](https://github.com/JSisques/ddd-kit/issues/207)) ([#347](https://github.com/JSisques/ddd-kit/issues/347)) ([776395f](https://github.com/JSisques/ddd-kit/commit/776395f5647908459f3684b905dd2e56ef56ed6c))
* **infrastructure:** reject a retry delay above the timer limit ([#210](https://github.com/JSisques/ddd-kit/issues/210)) ([#367](https://github.com/JSisques/ddd-kit/issues/367)) ([ff71c4a](https://github.com/JSisques/ddd-kit/commit/ff71c4ac54aadadf146f1d665b4abc28053e49f5))
* **infrastructure:** reject a timeout above the timer limit ([#209](https://github.com/JSisques/ddd-kit/issues/209)) ([#365](https://github.com/JSisques/ddd-kit/issues/365)) ([a3b5835](https://github.com/JSisques/ddd-kit/commit/a3b58351692dca1b8e3d4d6c7d20b0d27e54f269))
* **infrastructure:** reject malformed messages when deserializing ([#192](https://github.com/JSisques/ddd-kit/issues/192)) ([#326](https://github.com/JSisques/ddd-kit/issues/326)) ([4dba842](https://github.com/JSisques/ddd-kit/commit/4dba842eaacd515e0b1d5ddd30a403a2823bfeae))
* **infrastructure:** replay the stream when a snapshot cannot be restored ([#183](https://github.com/JSisques/ddd-kit/issues/183)) ([#381](https://github.com/JSisques/ddd-kit/issues/381)) ([1d2c6d6](https://github.com/JSisques/ddd-kit/commit/1d2c6d6fc6565deaf15b3f84a044c9fdf97d91a2))
* **infrastructure:** require a dead letter queue in the outbox relay ([#213](https://github.com/JSisques/ddd-kit/issues/213)) ([#329](https://github.com/JSisques/ddd-kit/issues/329)) ([14f9bf0](https://github.com/JSisques/ddd-kit/commit/14f9bf080b10fbf9099be98eef6ee3d6ee4e56ee))
* **infrastructure:** sort bigints by their value ([#226](https://github.com/JSisques/ddd-kit/issues/226)) ([#315](https://github.com/JSisques/ddd-kit/issues/315)) ([9b43694](https://github.com/JSisques/ddd-kit/commit/9b436948f6bc18cdc545dbbb17310c4b0564ed0c))
* **infrastructure:** stamp the execution context on event-sourced saves ([#181](https://github.com/JSisques/ddd-kit/issues/181)) ([#321](https://github.com/JSisques/ddd-kit/issues/321)) ([c3f1b76](https://github.com/JSisques/ddd-kit/commit/c3f1b76c2332b4d3a3aaa00981372d5b01afaed7))
* **presentation:** accept field names such as constructor in fieldErrors ([#237](https://github.com/JSisques/ddd-kit/issues/237)) ([#342](https://github.com/JSisques/ddd-kit/issues/342)) ([41a07d5](https://github.com/JSisques/ddd-kit/commit/41a07d5ca82dcd10b7bd71e4d2d9254e9b51a40c))
* **presentation:** ignore a problem status outside 400-599 ([#253](https://github.com/JSisques/ddd-kit/issues/253)) ([#334](https://github.com/JSisques/ddd-kit/issues/334)) ([7c84e16](https://github.com/JSisques/ddd-kit/commit/7c84e16e419b85b69b47a209a699a11239fbd95b))
* **presentation:** keep the raw pointer when it cannot be decoded ([#238](https://github.com/JSisques/ddd-kit/issues/238)) ([#346](https://github.com/JSisques/ddd-kit/issues/346)) ([69e1905](https://github.com/JSisques/ddd-kit/commit/69e19056f8fc888f7160f82e020081e317fbd906))
* **presentation:** read a GraphQL error whose path has a lone surrogate ([#438](https://github.com/JSisques/ddd-kit/issues/438)) ([#440](https://github.com/JSisques/ddd-kit/issues/440)) ([9ae8396](https://github.com/JSisques/ddd-kit/commit/9ae8396614a56dac54edb4df18ab4df28603ea87))
* **presentation:** refuse an empty in filter in the query string ([#175](https://github.com/JSisques/ddd-kit/issues/175)) ([#302](https://github.com/JSisques/ddd-kit/issues/302)) ([f0598ec](https://github.com/JSisques/ddd-kit/commit/f0598ec0842b76025a25d31fea2658eda38759e3))
* **presentation:** refuse criteria the query string cannot express ([#235](https://github.com/JSisques/ddd-kit/issues/235), [#236](https://github.com/JSisques/ddd-kit/issues/236)) ([#339](https://github.com/JSisques/ddd-kit/issues/339)) ([f8712cd](https://github.com/JSisques/ddd-kit/commit/f8712cd4e97d85c4e1a43f416f97b22bf6c13bcf))
* **presentation:** refuse field names the query string cannot carry ([#254](https://github.com/JSisques/ddd-kit/issues/254)) ([#336](https://github.com/JSisques/ddd-kit/issues/336)) ([a18fd60](https://github.com/JSisques/ddd-kit/commit/a18fd6052a25521cb9239f9ad823f417e96fb1a4))
* **presentation:** send the Idempotency-Key once in any casing ([#239](https://github.com/JSisques/ddd-kit/issues/239)) ([#344](https://github.com/JSisques/ddd-kit/issues/344)) ([168fd88](https://github.com/JSisques/ddd-kit/commit/168fd88b29a591df79e663544ed29e5ba3f90fd2))
* **transport:** accept only ISO 8601 dates and decimal numbers in filters ([#244](https://github.com/JSisques/ddd-kit/issues/244), [#245](https://github.com/JSisques/ddd-kit/issues/245)) ([#349](https://github.com/JSisques/ddd-kit/issues/349)) ([b39fd34](https://github.com/JSisques/ddd-kit/commit/b39fd344366595fdd4e620e125f113af1239d115))
* **transport:** answer 400 for a bad value of a custom GraphQL scalar ([#250](https://github.com/JSisques/ddd-kit/issues/250)) ([#356](https://github.com/JSisques/ddd-kit/issues/356)) ([2735bd2](https://github.com/JSisques/ddd-kit/commit/2735bd2f9d47053ea4a981aaf637a04586c1e94c))
* **transport:** answer 400 when a wrong key has a lone surrogate ([#252](https://github.com/JSisques/ddd-kit/issues/252)) ([#331](https://github.com/JSisques/ddd-kit/issues/331)) ([7274d7d](https://github.com/JSisques/ddd-kit/commit/7274d7d6a1cc3f3ae2667074dff03e48ffdc3613))
* **transport:** answer 401 when an authenticator rejects a token ([#132](https://github.com/JSisques/ddd-kit/issues/132)) ([#147](https://github.com/JSisques/ddd-kit/issues/147)) ([24f738e](https://github.com/JSisques/ddd-kit/commit/24f738e5509e065aef4bca63a5dc9ba34eb60852))
* **transport:** call serializeResult on its MCP tool ([#117](https://github.com/JSisques/ddd-kit/issues/117)) ([#149](https://github.com/JSisques/ddd-kit/issues/149)) ([11b184c](https://github.com/JSisques/ddd-kit/commit/11b184cd3c27ae4e19f9dd34b10cedad0611a43b))
* **transport:** check GraphQL filter values at runtime ([#122](https://github.com/JSisques/ddd-kit/issues/122)) ([#144](https://github.com/JSisques/ddd-kit/issues/144)) ([d7cefc2](https://github.com/JSisques/ddd-kit/commit/d7cefc25afc334e84d7eeda40555574ed958c117))
* **transport:** convert GraphQL filter values by field type ([#255](https://github.com/JSisques/ddd-kit/issues/255)) ([#354](https://github.com/JSisques/ddd-kit/issues/354)) ([316e949](https://github.com/JSisques/ddd-kit/commit/316e9496490e56b02be27a811f3308c1754a824d))
* **transport:** hide the issues of an error answered from 500 on ([#251](https://github.com/JSisques/ddd-kit/issues/251)) ([#316](https://github.com/JSisques/ddd-kit/issues/316)) ([be02845](https://github.com/JSisques/ddd-kit/commit/be028455659d50ce7f601db7312b5e2e8c05976a))
* **transport:** ignore a traceparent with an all-zero parent-id ([#128](https://github.com/JSisques/ddd-kit/issues/128)) ([#153](https://github.com/JSisques/ddd-kit/issues/153)) ([8cc4a0a](https://github.com/JSisques/ddd-kit/commit/8cc4a0a4b8e932af8bb84759943538bf25061c3a))
* **transport:** keep the original cause in mapped GraphQL errors ([#123](https://github.com/JSisques/ddd-kit/issues/123)) ([#160](https://github.com/JSisques/ddd-kit/issues/160)) ([d07ec96](https://github.com/JSisques/ddd-kit/commit/d07ec96c56767da4ef3e2f3492b9763714e67ec9))
* **transport:** keep thrown error messages out of the readiness response ([#243](https://github.com/JSisques/ddd-kit/issues/243)) ([#348](https://github.com/JSisques/ddd-kit/issues/348)) ([bb13c0a](https://github.com/JSisques/ddd-kit/commit/bb13c0a8f316ecdf6793adb2c0f2841e90e7deb3))
* **transport:** limit the length and characters of x-correlation-id ([#129](https://github.com/JSisques/ddd-kit/issues/129)) ([#154](https://github.com/JSisques/ddd-kit/issues/154)) ([3fbdafb](https://github.com/JSisques/ddd-kit/commit/3fbdafb605a208f208053635a4772ab03419fa5a))
* **transport:** map GraphQL errors already wrapped by graphql-js ([#120](https://github.com/JSisques/ddd-kit/issues/120)) ([#145](https://github.com/JSisques/ddd-kit/issues/145)) ([f863e5e](https://github.com/JSisques/ddd-kit/commit/f863e5e41a5bfc744a60ac2310933e4cd97be895))
* **transport:** reject a GraphQL page too large to be a safe integer ([#437](https://github.com/JSisques/ddd-kit/issues/437)) ([#439](https://github.com/JSisques/ddd-kit/issues/439)) ([e92bfe0](https://github.com/JSisques/ddd-kit/commit/e92bfe03232e6214159523003a3a6eae80876374))
* **transport:** reject a page or pageSize too large to be safe ([#174](https://github.com/JSisques/ddd-kit/issues/174)) ([#303](https://github.com/JSisques/ddd-kit/issues/303)) ([cbef81d](https://github.com/JSisques/ddd-kit/commit/cbef81df8d1a9983bcd34051d31566e322407b82))
* **transport:** reject an idempotent payload that JSON cannot tell apart ([#363](https://github.com/JSisques/ddd-kit/issues/363)) ([#434](https://github.com/JSisques/ddd-kit/issues/434)) ([05dd2f5](https://github.com/JSisques/ddd-kit/commit/05dd2f5cb7b7aaab7bb5565bc455364ebce7bf8d))
* **transport:** reject blank or missing MCP tool names ([#142](https://github.com/JSisques/ddd-kit/issues/142)) ([780dedd](https://github.com/JSisques/ddd-kit/commit/780dedd8ef01ce1a5670afba6bca5e07f0c76e06))
* **transport:** send an MCP tool result with no value as null ([#83](https://github.com/JSisques/ddd-kit/issues/83)) ([#115](https://github.com/JSisques/ddd-kit/issues/115)) ([674c3ee](https://github.com/JSisques/ddd-kit/commit/674c3ee9a176047ee804406e8550af44f32a76bb))
* **transport:** send the issues of an invalid request to GraphQL clients ([#143](https://github.com/JSisques/ddd-kit/issues/143)) ([f9c837c](https://github.com/JSisques/ddd-kit/commit/f9c837cc59a4f9c974bf82320e8d89c2d4f2df74))
* **transport:** stop MCP tool failures from exposing internal errors ([#141](https://github.com/JSisques/ddd-kit/issues/141)) ([c7861f2](https://github.com/JSisques/ddd-kit/commit/c7861f2457287d274cf5e6940f47ad3a43b2d744))
* **transport:** treat null GraphQL criteria and pagination arguments as not given ([#85](https://github.com/JSisques/ddd-kit/issues/85)) ([#127](https://github.com/JSisques/ddd-kit/issues/127)) ([7decd51](https://github.com/JSisques/ddd-kit/commit/7decd5173e3c7c6328c490ce469b5db1384fde09))
* **vector:** stabilize norms and cosine similarity ([#296](https://github.com/JSisques/ddd-kit/issues/296)) ([cb8f2bd](https://github.com/JSisques/ddd-kit/commit/cb8f2bd22c8691e2cd7f352517b46e40f5fb0ded))


### Performance Improvements

* **infrastructure:** drop the sent entries of the in-memory outbox ([#220](https://github.com/JSisques/ddd-kit/issues/220)) ([#396](https://github.com/JSisques/ddd-kit/issues/396)) ([03fc071](https://github.com/JSisques/ddd-kit/commit/03fc0713dff9d6be76637796813d6d5b3f0b216a))


### Miscellaneous Chores

* **domain:** check the pagination of a criteria ([e693e5c](https://github.com/JSisques/ddd-kit/commit/e693e5c971dd7b77518fbc833c9fdf3cbe1f184e))
* **domain:** rename the constants of operators and sort directions ([e693e5c](https://github.com/JSisques/ddd-kit/commit/e693e5c971dd7b77518fbc833c9fdf3cbe1f184e))
* **domain:** require the whole envelope in domain events ([e693e5c](https://github.com/JSisques/ddd-kit/commit/e693e5c971dd7b77518fbc833c9fdf3cbe1f184e))
* **domain:** store UUIDs in lowercase ([e693e5c](https://github.com/JSisques/ddd-kit/commit/e693e5c971dd7b77518fbc833c9fdf3cbe1f184e))

## 0.1.0 (2026-12-09)


### Features

* add layered package structure and domain building blocks ([#1](https://github.com/JSisques/ddd-kit/issues/1)) ([a88c8d2](https://github.com/JSisques/ddd-kit/commit/a88c8d284519f88ccee0c766218a9eff03cf4caa))

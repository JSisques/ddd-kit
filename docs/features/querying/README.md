---
title: Querying — overview
owner: Javier Plaza Sisqués
sources:
  - src/domain/querying/**
  - src/domain/repositories/read.repository.ts
  - src/application/querying/**
  - src/infrastructure/querying/**
  - src/infrastructure/repositories/in-memory-read-repository.ts
  - src/transport/querying/**
  - src/transport/graphql/index.ts
  - src/presentation/querying/**
  - tests/contracts/criteria-query-string.spec.ts
  - tests/architecture/layers.spec.ts
verified: e6acdea
status: current
---

# Querying

How an application asks for a filtered, sorted, paginated list of read models. The whole feature turns on one
value object, [Criteria](../../glossary.md): `presentation` writes it to a query string, `transport`
parses it back (or builds it from structured arguments), `infrastructure` applies it, and `presentation` reads
the page back. The query string format is
bracket notation ([ADR-0008](../../decisions/0008-criteria-in-the-query-string-uses-brackets.md)) and the
evaluator is framework-free ([ADR-0004](../../decisions/0004-in-memory-repositories-and-criteria-evaluator.md)).

Main use cases:

- A read model list: `readRepository.findByCriteria(criteria)` returns a `PaginatedResult`.
- An HTTP list endpoint: `parseCriteria(queryString, { fields, defaultPageSize: 20, maxPageSize: 100 })` turns `?filter[name][contains]=ana&sort=-createdAt&page=2&pageSize=20` into a `Criteria`.
- A GraphQL resolver or an MCP tool: `toCriteria(args, options)` builds the same `Criteria` from structured arguments ([GraphQL](../graphql/README.md), [MCP](../mcp/README.md#list-tools)).
- A frontend list: `criteriaToQueryString(criteria)` builds that URL, `toPageViewModel(page)` adds the fields the pagination controls need.
- A list that keeps its state in its own URL: `queryStringToCriteria(location.search, { fields })` reads the `Criteria` back after a reload, a shared link or a step back in the history.

Which function builds the `Criteria` on the server depends on how the arguments arrive. Both come from
`@jsisques/ddd-kit/transport`, take the same options and throw the same exception:

| The arguments arrive as | Use | An issue names |
|---|---|---|
| A query string (REST) | `parseCriteria` | `filter[createdAt][gt]` |
| Filters, sorts and pagination as objects (GraphQL, MCP, a JSON body) | `toCriteria` | `filters[0].value` |

## Components (C4 level 3)

```mermaid
flowchart TB
    subgraph pres["presentation"]
        c2qs["criteriaToQueryString"]
        qs2c["queryStringToCriteria (shared, from application)"]
        pwm["toPageViewModel"]
    end
    subgraph trans["transport"]
        pc["parseCriteria"]
        tc["toCriteria"]
        tp["toPagination"]
    end
    subgraph dom["domain"]
        crit["Criteria (filters, sorts, pagination)"]
        ffr["FilterFieldRegistry.assertAllowed"]
        pr["PaginatedResult"]
        rd["IReadRepository.findByCriteria"]
        iffe["InvalidFilterFieldException"]
    end
    subgraph infra["infrastructure"]
        ac["applyCriteria"]
        imrr["InMemoryReadRepository"]
    end
    ui["Frontend"]
    http["Framework route"]

    ui -->|"Criteria"| c2qs -->|query string| http
    ui -->|"its own URL"| qs2c -->|"Criteria and issues"| ui
    pc -->|"parses with"| qs2c
    http --> pc
    qs2c -->|"check fields"| ffr
    ffr -.->|throws| iffe
    pc -->|Criteria| rd
    rd -.-> imrr
    imrr --> ac
    resolver["GraphQL resolver or MCP tool"] --> tc --> tp
    tc -->|"check fields"| ffr
    tc -->|Criteria| rd
    ac --> pr
    pr -->|JSON| pwm -->|IPageViewModel| ui
```

| Component | Responsibility | Code |
|---|---|---|
| `Criteria` | Immutable description of a query: `filters`, `sorts`, `pagination`; `addFilter`, `addSort`, `paginate` each return a new instance | `src/domain/querying/criteria/criteria.ts:Criteria` |
| `IFilter` | One predicate: `field`, `operator`, `value`. A union of `IListFilter` (`in`, with a list) and `ISingleValueFilter` (the other operators, with one value) | `src/domain/querying/filter/filter.ts:IFilter` |
| `FilterOperator` / `FILTER_OPERATOR` | The eight operators, runtime list and type from one source | `src/domain/querying/filter/filter-operator.constants.ts` |
| `FilterFieldType` / `FILTER_OPERATORS_BY_TYPE` | The four types of a field and the default operators of each | `src/domain/querying/filter/filter-operators-by-type.constants.ts` |
| `FilterValue` | What a filter can carry, `FilterSingleValue` or `FilterListValue`; deliberately no `any` or `unknown` | `src/domain/querying/filter/filter-value.ts:FilterValue` |
| `ISort` / `SortDirection` | One sort key and its direction (`SORT_DIRECTION`) | `src/domain/querying/sort/sort.ts`, `src/domain/querying/sort/sort-direction.constants.ts` |
| `IPagination` | `page` (1-based) and `pageSize` | `src/domain/querying/pagination/pagination.ts:IPagination` |
| `FilterFieldRegistry` | Whitelist of filterable and sortable fields with the operators each accepts, declared by type or by operators ([data model](data.md#field-declarations)); `assertAllowed(criteria)`, `typeOf(field)` | `src/domain/querying/filter-field-registry/filter-field-registry.ts:FilterFieldRegistry` |
| `InvalidFilterFieldException` | Code `INVALID_FILTER_FIELD`: unknown field or disallowed operator | `src/domain/querying/filter-field-registry/invalid-filter-field.exception.ts` |
| `PaginatedResult<T>` | One page: `items`, `total`, `page`, `pageSize`, and the getter `totalPages` | `src/domain/querying/paginated-result.ts:PaginatedResult` |
| `IReadRepository` | Read port: `findById`, `findByCriteria`; returns read models, never aggregates | `src/domain/repositories/read.repository.ts:IReadRepository` |
| `applyCriteria` | Filters (AND), sorts in order, then paginates an array, as a database would | `src/infrastructure/querying/apply-criteria.ts:applyCriteria` |
| `InMemoryReadRepository` | `put`, `remove`, `findById`, `findByCriteria`; delegates to `applyCriteria`, with a configurable `readField` | `src/infrastructure/repositories/in-memory-read-repository.ts:InMemoryReadRepository` |
| `queryStringToCriteria` | The one parser of the format: reads a `Criteria` from a raw query string or `URLSearchParams`, converts values by the type of each field, checks the registry. Returns `{ criteria, issues }` and leaves out wrong parameters. Exported from `presentation`, not from `application` | `src/application/querying/query-string-to-criteria.ts:queryStringToCriteria` |
| `parseCriteria` | `queryStringToCriteria` for a server: requires `defaultPageSize` and `maxPageSize`, and throws when there is any issue | `src/transport/querying/parse-criteria.ts:parseCriteria` |
| `toCriteria` | Builds a `Criteria` from structured arguments (`ICriteriaInput`, `ICriteriaFilterInput`, `ICriteriaSortInput`) and checks the registry, with the options of `parseCriteria` | `src/transport/querying/criteria-input.ts:toCriteria` |
| `toPagination` | Turns `ICriteriaPaginationInput` into `IPagination`, with the required `defaultPageSize` and `maxPageSize`; used by `toCriteria` | `src/transport/querying/pagination-input.ts:toPagination` |
| `criteriaToQueryString` | Writes a `Criteria` as a query string without the leading `?` | `src/presentation/querying/criteria-to-query-string.ts:criteriaToQueryString` |
| `toPageViewModel` | Adds `totalPages`, `hasPrevious`, `hasNext` to a page that arrived as JSON | `src/presentation/querying/page-view-model.ts:toPageViewModel` |

Layer rule: `presentation` and `transport` never import each other; the contract test
`tests/contracts/criteria-query-string.spec.ts` writes with `criteriaToQueryString`, reads back with
`parseCriteria` and `queryStringToCriteria`, and expects an exact `toEqual` with the original `Criteria`, to keep both sides of ADR-0008 in
step. `tests/architecture/layers.spec.ts` enforces that no adapter imports another.

## Failures

| Failure | Thrown by | Exception |
|---|---|---|
| Unknown field or disallowed operator (filter or sort), when the application calls the registry itself | `FilterFieldRegistry.assertAllowed` | `InvalidFilterFieldException` (`INVALID_FILTER_FIELD`) |
| Bad query string or structured argument | `parseCriteria`, `toCriteria`, `toPagination` | `InvalidRequestException` (`INVALID_REQUEST`), one issue per problem |
| Bad query string in the browser | nothing is thrown | `queryStringToCriteria` returns one issue per problem next to the valid part |
| A page or a page size that is not a positive integer, in a criteria built in code | `new Criteria`, `Criteria.paginate` | native `RangeError` |
| A value the query string cannot express | `criteriaToQueryString` | native `TypeError` |

[Errors](../errors/README.md) describes how these reach a client.

## Depends on / used by

- Uses: `InvalidRequestException` ([errors](../errors/README.md)) in the `transport` readers. `Criteria` and
  `PaginatedResult` are plain `domain` types.
- Used by: any read side. The kit ships no HTTP route, resolver or query controller: `transport` builds the
  `Criteria`, the application's framework sends the response, and the presentation layer is the frontend side
  ([ADR-0009](../../decisions/0009-presentation-ships-errors-pagination-and-request-state.md)).

## See also

[Data model](data.md) · [Flows](flows.md) · [GraphQL](../graphql/README.md) · [Errors](../errors/README.md) ·
[Glossary](../../glossary.md) · ADRs:
[0004](../../decisions/0004-in-memory-repositories-and-criteria-evaluator.md) (evaluator and in-memory read
repository),
[0008](../../decisions/0008-criteria-in-the-query-string-uses-brackets.md) (bracket format),
[0009](../../decisions/0009-presentation-ships-errors-pagination-and-request-state.md) (pagination view model),
[0021](../../decisions/0021-graphql-and-mcp-ship-as-subpaths-with-optional-peers.md) (GraphQL subpath),
[0030](../../decisions/0030-graphql-criteria-need-a-field-registry.md) (required field registry in GraphQL),
[0032](../../decisions/0032-a-filter-field-declares-its-type-in-the-registry.md) (type of a field in the registry),
[0033](../../decisions/0033-the-server-must-set-its-page-size-limits.md) (required page size limits on the server)

No `states.md`: a `Criteria`, a `Filter` and a `PaginatedResult` are frozen values with no lifecycle. The
querying feature has no persisted data of its own, so its `data.md` documents the type model instead of an
entity/relationship diagram.

## Open questions

- Where does a real `IReadRepository` come from (SQL, a document store, a projection) and who owns the
  `FieldReader` mapping it uses? `TBD (owner: Javier Plaza Sisqués)`
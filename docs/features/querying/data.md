---
title: Querying — data model
owner: Javier Plaza Sisqués
sources:
  - src/domain/querying/**
  - src/infrastructure/querying/apply-criteria.ts
  - src/transport/querying/parse-criteria.ts
  - src/application/querying/**
  - src/transport/querying/criteria-input.ts
  - src/transport/querying/pagination-input.ts
  - src/presentation/querying/**
  - src/infrastructure/repositories/in-memory-read-repository.ts
verified: e6acdea
status: current
---

# Data model

This library ships no storage, so there is no entity/relationship diagram: the data of this feature is the type
model of a query and of a page, plus the constants that fix the operators, the directions and the limits.

## Type model

```mermaid
classDiagram
    class Criteria {
        +filters IFilter[]
        +sorts ISort[]
        +pagination IPagination or null
        +addFilter(filter) Criteria
        +addSort(sort) Criteria
        +paginate(pagination) Criteria
    }
    class IFilter {
        <<union>>
        +field string
        +operator FilterOperator
        +value FilterValue
    }
    class ISort {
        <<interface>>
        +field string
        +direction SortDirection
    }
    class IPagination {
        <<interface>>
        +page number
        +pageSize number
    }
    class FilterFieldRegistry {
        +has(field) boolean
        +typeOf(field) FilterFieldType or undefined
        +assertAllowed(criteria) void
    }
    class InvalidFilterFieldException
    class PaginatedResult~T~ {
        +items T[]
        +total number
        +page number
        +pageSize number
        +totalPages() number
    }
    class IPageData~T~ {
        <<interface>>
        +items T[]
        +total number
        +page number
        +pageSize number
    }
    class IPageViewModel~T~ {
        <<interface>>
        +totalPages number
        +hasPrevious boolean
        +hasNext boolean
    }

    Criteria "1" *-- "0..*" IFilter
    Criteria "1" *-- "0..*" ISort
    Criteria "1" *-- "0..1" IPagination
    FilterFieldRegistry ..> Criteria : assertAllowed
    FilterFieldRegistry ..> InvalidFilterFieldException : throws
    PaginatedResult <.. IPageData~T~ : serialized over JSON
    IPageData~T~ <|-- IPageViewModel~T~
```

`Criteria`, `PaginatedResult` and the view model returned by `toPageViewModel` are frozen: `Object.freeze` in
the constructors and in `toPageViewModel` (`src/domain/querying/criteria/criteria.ts`,
`src/domain/querying/paginated-result.ts`, `src/presentation/querying/page-view-model.ts`). Every `add*` and
`paginate` returns a new `Criteria`, so a criteria is safe to share and to reuse as a base. A `Criteria` also
copies and freezes each filter, its list of values and each sort, so changing what it was built from does not
change it. A `Date` is copied, but JavaScript cannot freeze it.

## Data dictionary

| Field | Type | Meaning | Valid values | Written by |
|---|---|---|---|---|
| `Criteria.filters` | `readonly IFilter[]` | Predicates that must **all** match (AND, `applyCriteria`) | any number; empty means "no filter" | `Criteria.addFilter`, `parseCriteria`, `toCriteria` |
| `Criteria.sorts` | `readonly ISort[]` | Sort keys, applied in order; the first decides, the next breaks ties | any number; empty means "input order" | `Criteria.addSort`, `parseCriteria`, `toCriteria` |
| `Criteria.pagination` | `IPagination \| null` | `null` means "no pagination": everything on one page | never `null` from `parseCriteria` or `toCriteria` | `Criteria.paginate`, `parseCriteria`, `toCriteria` |
| `IFilter.field` | `string` | Field of the read model; dotted paths such as `author.name` are read through the default `readDottedPath` | must be in the `FilterFieldRegistry` when it comes from the wire | caller, `parseCriteria` or `toCriteria` |
| `IFilter.operator` | `FilterOperator` | How the value is compared | see **Operators** below | caller, `parseCriteria` or `toCriteria` |
| `IFilter.value` | `FilterValue` | `string \| number \| boolean \| Date \| null \| readonly (string \| number)[]` | an array only with `in`; only `eq` and `neq` can use `null` | caller, `parseCriteria` or `toCriteria` (both convert text by the type of the field) |
| `ISort.field` | `string` | Field to sort on, dotted paths allowed | must be in the `FilterFieldRegistry` when it comes from the wire | caller, `parseCriteria` or `toCriteria` |
| `ISort.direction` | `SortDirection` | `'asc'` or `'desc'` (`SORT_DIRECTION`) | only those two | caller, `parseCriteria` (`-` prefix means `desc`) or `toCriteria` |
| `IPagination.page` | `number` | 1-based page number | positive integer; `1` when only `pageSize` is given | caller, `parseCriteria` or `toPagination` |
| `IPagination.pageSize` | `number` | Items per page | positive integer, at most `maxPageSize` when it comes from the wire | caller, `parseCriteria` or `toPagination` (`defaultPageSize` when absent) |
| `PaginatedResult.items` | `readonly T[]` | The page's read models; a frozen copy, never the input array | — | `applyCriteria` |
| `PaginatedResult.total` | `number` | Number of matches before pagination | `>= 0` | `applyCriteria` |
| `PaginatedResult.page` / `.pageSize` | `number` | Echo of the requested page; with no pagination, `1` and the number of matches | — | `applyCriteria` |
| `PaginatedResult.totalPages` | getter `number` | `pageSize === 0 ? 0 : ceil(total / pageSize)` | `>= 0` | computed |
| `IPageData` / `IPageViewModel` | interfaces | What a page looks like over JSON and in the UI | — | `toPageViewModel` |

### Operators

`FILTER_OPERATOR = ['eq', 'neq', 'gt', 'gte', 'lt', 'lte', 'in', 'contains']`
(`src/domain/querying/filter/filter-operator.constants.ts`). Semantics in `applyCriteria`'s `matches`
(`src/infrastructure/querying/apply-criteria.ts`):

| Operator | Matches | Notes |
|---|---|---|
| `eq` | `Object.is(actual, value)` | Also matches when the item has no value (`undefined`) and the filter is `null`; dates compare by `getTime()` |
| `neq` | the negation of `eq` | Includes items where the field is missing or `null` and the value is not `null` |
| `gt`, `gte`, `lt`, `lte` | ordered comparison of `number` or `string` | Values of different types, a date and a number included, or `null`, `undefined`, `NaN` or an invalid date on either side, never match |
| `in` | the value appears in the list | `FilterValue` allows only strings and numbers inside the list, so an item with `null` never matches; an empty list matches nothing |
| `contains` | `actual.includes(value)` | Case-sensitive, and only when both sides are strings |

Two dates compare by their epoch milliseconds (`normalize`). A date never matches a number, not even the number of
its own time.

### Field declarations

`FilterFieldRegistry` takes each field in one of three forms, which can be mixed
([ADR-0032](../../decisions/0032-a-filter-field-declares-its-type-in-the-registry.md)):

```ts
new FilterFieldRegistry({
  createdAt: 'date', // by type: every default operator of the type
  authorId: { type: 'string', operators: ['eq', 'in'] }, // by type, with fewer operators
  status: ['eq', 'in'], // only operators: the type comes from `fieldTypes`, or is `string`
});
```

The default operators are `FILTER_OPERATORS_BY_TYPE` (`src/domain/querying/filter/filter-operators-by-type.constants.ts`):

| Type | Default operators | Why not the rest |
|---|---|---|
| `string` | `eq`, `neq`, `in`, `contains` | The order of texts depends on the collation. `gt`, `gte`, `lt` and `lte` can still be listed in `operators` |
| `number` | `eq`, `neq`, `gt`, `gte`, `lt`, `lte`, `in` | `contains` only matches strings |
| `boolean` | `eq`, `neq` | A boolean has no order, and `in` only takes strings and numbers |
| `date` | `eq`, `neq`, `gt`, `gte`, `lt`, `lte` | `in` only takes strings and numbers, and `contains` only matches strings |

Listing an operator the type cannot use, or an unknown type, does not compile. Narrow a field when a default is
wrong for its column, such as `contains` on a `uuid` or on a big column without an index. A map of fields declared
apart needs `as const`, so TypeScript keeps `'date'` and does not widen it to `string`.

### Sort rules

`compareForSort` (`src/infrastructure/querying/apply-criteria.ts`):

- `null`, `undefined`, `NaN` and invalid dates go **last in both directions**.
- Values of the same primitive type compare directly; a `Date` compares by time.
- Values of different types fall back to comparing `String(value)`; the filter step does **not** do that, it
  requires the same type.
- Equal values keep the input order: `applyCriteria` sorts a copy with `Array.prototype.sort`, which is stable,
  and the input array is never reordered or changed.

### Pagination defaults and limits

What `parseCriteria` and `queryStringToCriteria` enforce
(`src/application/querying/query-string-to-criteria.ts:parsePagination`) and what
`applyCriteria` does with it:

| Case | Result |
|---|---|
| No `page`, no `pageSize`, no `defaultPageSize` (only `queryStringToCriteria`) | `pagination = null`: every match on one page, `page = 1`, `pageSize = total` |
| Only `pageSize` | `{ page: 1, pageSize }` |
| Only `page` with `defaultPageSize` | `{ page, pageSize: defaultPageSize }` |
| Only `page`, no `defaultPageSize` (only `queryStringToCriteria`) | issue `pageSize: "required with page"`, no pagination |
| Neither, with `defaultPageSize` | `{ page: 1, pageSize: defaultPageSize }` (every request is paginated) |
| `page` or `pageSize` not matching `/^[1-9]\d*$/` | issue `"<text>" is not a positive integer`; `0` and negatives are rejected |
| `page` or `pageSize` given twice | no issue: the first value is used |
| `page` or `pageSize` above `Number.MAX_SAFE_INTEGER` | issue `too large`, whatever `maxPageSize` is |
| `pageSize > maxPageSize` | issue `pageSize: "must be at most <maxPageSize>"` |
| Page beyond the last | an empty `items` with the full `total` |

After an issue, `parseCriteria` throws. `queryStringToCriteria` goes on as if the wrong parameter were not given:
page 1 for `page`, `defaultPageSize` for `pageSize`, and `pagination = null` when there is no default.
A wrong `page` hides the `maxPageSize` issue; the size still falls back.

The kit ships **no default page size and no default cap**: both are per context. On the server, `defaultPageSize` and
`maxPageSize` are required in `IParseCriteriaOptions`, so the context has to say them
([ADR-0033](../../decisions/0033-the-server-must-set-its-page-size-limits.md)). In `IQueryStringToCriteriaOptions`, which
`queryStringToCriteria` takes, they are optional. A list that really has no limit says so with `maxPageSize: Infinity`,
which accepts any safe integer.

### Filter value types in the query string

The `FilterFieldType` of a field is the one it declares in the registry, else its entry in `fieldTypes`, else `string`
(`src/application/querying/field-type-of.ts`). In a URL, the `+` of an offset
must be encoded as `%2B`.

| Type | Accepted text | Conversion |
|---|---|---|
| `string` | anything without a NUL character | as it is; a NUL character is an issue `must not have a NUL character`, because PostgreSQL does not store it |
| `number` | a finite decimal number, exponent notation included (`-10.5`, `1e+21`) | `Number`; anything else, such as `0x10`, `+5`, `.5` or `Infinity`, is an issue `"<text>" is not a number` |
| `boolean` | exactly `true` or `false` | `true`/`false`; anything else is an issue |
| `date` | ISO 8601: `YYYY-MM-DD` (UTC), or a date and time with `Z` or `±HH:MM`, seconds and fraction optional; the day must exist, and the date must be, in UTC, in the years 0001 to 9999. A six-digit signed year in that range, such as `+002026`, is accepted | `Date`; otherwise an issue `"<text>" is not a date`, or `"<text>" is not between the years 0001 and 9999` |
| `in` on a field | only `string` and `number` fields | `boolean` and `date` fields give the issue `in only accepts string or number fields` |

### Structured arguments

`toCriteria(input, options)` (`src/transport/querying/criteria-input.ts`) takes `filters`, `sorts` and
`pagination`, each optional, and as options (`IParseCriteriaOptions`, the same as `parseCriteria`) the required `fields`, `defaultPageSize` and
`maxPageSize`, and the optional `fieldTypes`; an explicit `null` counts as not given. It reports every problem in one
`InvalidRequestException`, with parameters such as `filters[0].value` or `pagination.pageSize`.

| Argument | Rule |
|---|---|
| list item | must not be `null` |
| `filters[].operator` | one of `FILTER_OPERATOR` |
| `filters[].value` | required, and an explicit `null` is a value; `in` needs a list of strings and numbers; other operators take a string, number, boolean, `Date` or `null`. A number that is not finite, an invalid `Date`, a `Date` outside the years 0001 to 9999 and a text with a NUL character are rejected, also inside the list of `in` |
| `sorts[].direction` | `asc` or `desc` |
| `field` | must be in the `FilterFieldRegistry` given as `fields`, and a filter's operator allowed on it; the issue is on `filters[0].field`, `filters[0].operator` or `sorts[0].field` |
| `pagination` | `toPagination`: `page` and `pageSize` must be positive integers; `defaultPageSize` and `maxPageSize` work as above, and an integer above `Number.MAX_SAFE_INTEGER` is an issue `too large` |

The type of a field is found as in `parseCriteria`, and converts only values that arrive as text. A field without a type stays what
arrived, so a date sent as text, as JSON always does, needs the type `date` or, in GraphQL, a date scalar.
As in the query string, `in` on a `boolean` or `date` field is an issue, whatever the values are.

## Money rules

Not applicable: this feature holds no money and does no rounding. A `PaginatedResult` counts items only.

## Retention

Not applicable: nothing is persisted. `InMemoryReadRepository` keeps a `Map` that dies with the process
(`src/infrastructure/repositories/in-memory-read-repository.ts`).

## See also

[Overview](README.md) · [Flows](flows.md) · [Glossary](../../glossary.md) ·
[ADR-0008](../../decisions/0008-criteria-in-the-query-string-uses-brackets.md) ·
[ADR-0032](../../decisions/0032-a-filter-field-declares-its-type-in-the-registry.md) ·
[ADR-0033](../../decisions/0033-the-server-must-set-its-page-size-limits.md)

## Open questions

- Should `contains` be case-insensitive, or should that be the application's `readField`'s job?
  `TBD (owner: Javier Plaza Sisqués)`
- Should a kit-wide default `pageSize` or cap exist, or stay per context?
  `TBD (owner: Javier Plaza Sisqués)`
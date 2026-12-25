---
title: Querying — flows
owner: Javier Plaza Sisqués
sources:
  - src/transport/querying/parse-criteria.ts
  - src/application/querying/**
  - src/transport/querying/criteria-input.ts
  - src/transport/querying/pagination-input.ts
  - src/infrastructure/querying/apply-criteria.ts
  - src/infrastructure/repositories/in-memory-read-repository.ts
  - src/domain/querying/filter-field-registry/**
  - src/presentation/querying/**
  - tests/contracts/criteria-query-string.spec.ts
  - tests/architecture/layers.spec.ts
verified: e6acdea
status: current
---

# Flows

The round trip of one list request, from a URL the frontend built to the page it renders. The kit has no HTTP
server: the application's framework calls `parseCriteria` and sends the `PaginatedResult` as JSON
([ADR-0008](../../decisions/0008-criteria-in-the-query-string-uses-brackets.md),
[ADR-0009](../../decisions/0009-presentation-ships-errors-pagination-and-request-state.md) ·
[ADR-0033](../../decisions/0033-the-server-must-set-its-page-size-limits.md)).

## Read a list (happy path)

```mermaid
sequenceDiagram
    autonumber
    actor U as User
    participant FE as Frontend
    participant W as criteriaToQueryString
    participant API as Framework route
    participant P as parseCriteria
    participant R as FilterFieldRegistry
    participant RR as IReadRepository in memory
    participant AC as applyCriteria
    participant V as toPageViewModel
    U->>FE: opens the list, page 2
    FE->>W: Criteria (contains 'ana', sort -createdAt)
    W-->>FE: "filter[name][contains]=ana&sort=-createdAt&page=2&pageSize=20"
    FE->>API: GET /books with the query string
    API->>P: parseCriteria(rawQuery, { fields, defaultPageSize, maxPageSize })
    P->>P: URLSearchParams, group the filter[field][operator] keys
    P->>P: convert each value by the type of its field
    P->>R: assertAllowed(new Criteria({ filters: [filter] }))
    R-->>P: ok (else throws InvalidFilterFieldException)
    P-->>API: Criteria
    API->>RR: findByCriteria(criteria)
    RR->>AC: applyCriteria(views, criteria, readField)
    AC-->>RR: PaginatedResult
    RR-->>API: PaginatedResult (200 JSON: items, total, page, pageSize)
    API-->>FE: JSON
    FE->>V: toPageViewModel(json)
    V-->>FE: IPageViewModel (+ totalPages, hasPrevious, hasNext)
    FE-->>U: page 2 of N
```

`totalPages` is a getter on `PaginatedResult`, so it does **not** survive JSON; that is exactly what
`toPageViewModel` recomputes, and its spec reads a `JSON.parse(JSON.stringify(result))` to prove it
(`src/presentation/querying/page-view-model.spec.ts`).

## Building the query string on the client

`criteriaToQueryString(criteria)` (`src/presentation/querying/criteria-to-query-string.ts`):

1. Filters in order, one `filter[<field>][<operator>]=<value>` each; `in` repeats the key once per value.
   A `Date` is written as ISO 8601. Field names and values go through `encodeURIComponent`, so `a&b = c,d` becomes `a%26b%20%3D%20c%2Cd`.
2. One `sort=` parameter joining the sorts with `,`, `-` prefixed for `desc`, field names encoded.
3. `page=` and `pageSize=` when `criteria.pagination` is not `null`. No leading `?`.

Invalid input on this side raises a native `TypeError`, not a kit exception:

| Input | Error message |
|---|---|
| A filter field that is empty or contains `]` | `Filter on "<field>": the field name cannot be written in a query string` |
| A sort field that is empty, contains `,`, or starts with `-` and is ascending | `Sort on "<field>": the field name cannot be written in a query string` |
| `value === null` on any filter | `Filter on "<field>": null cannot be written in a query string` |
| `operator === 'in'` with a non-array value | `Filter on "<field>": in needs a list of values` |
| `operator === 'in'` with an empty list | `Filter on "<field>": an empty list cannot be written in a query string` |
| a filter other than `in` with an array value | `Filter on "<field>": only in takes a list of values` |
| two filters with the same field and operator, `in` included | `Filter on "<field>": "<operator>" is used more than once, which a query string cannot express` |
| a `NaN` or infinite number | `Filter on "<field>": <value> cannot be written in a query string` |
| an invalid `Date` | `Filter on "<field>": an invalid date cannot be written in a query string` |
| a `Date` outside the years 0001 to 9999 | `Filter on "<field>": a date outside the years 0001 to 9999 cannot be written in a query string` |
| a text with a NUL character | `Filter on "<field>": a NUL character cannot be written in a query string` |

> Inferred: these are programming errors in the caller, not user input, so the kit throws instead of defining an
> exception code. `transport` has no matching reader for `null` either, which is why ADR-0008 says `null`
> cannot be written in `0.2.0`.

## Reading the frontend's own URL

`queryStringToCriteria(query, { fields })`, from `@jsisques/ddd-kit/presentation`, is the inverse of
`criteriaToQueryString`. It takes the options of `parseCriteria`, but `defaultPageSize` and `maxPageSize`
are optional: the server decides them, and a frontend may not know them. It returns `{ criteria, issues }`. It does not throw
for a wrong parameter, because an old or hand-edited link should still open the screen:

```ts
const { criteria, issues } = queryStringToCriteria(location.search, { fields, defaultPageSize: 20 });
```

- A wrong filter is left out whole, also when only one value of an `in` list is wrong.
- A wrong `sort` is left out whole, also when only one of its fields is wrong.
- A wrong `page` or `pageSize` falls back as the [data model](data.md#pagination-defaults-and-limits) describes.
- Each problem is in `issues`, as `{ parameter, detail, code }`; `code` is [one of the kit](../errors/README.md#codes-of-the-problems). A dropped filter shows more rows than the link asked for,
  so the application decides whether to tell the user or rewrite the URL.

## Applying the criteria

`applyCriteria(items, criteria, readField?)` (`src/infrastructure/querying/apply-criteria.ts`) runs three steps
in this order, on a copy of the input:

```mermaid
flowchart LR
    input["items (readonly)"] --> f["filters: every filter must match (AND)"]
    f --> s["sorts in order, nulls last in both directions"]
    s --> p{"pagination?"}
    p -->|null| one["all matches, page 1, pageSize = total"]
    p -->|set| slice["slice((page-1)*pageSize, +pageSize)"]
    one --> out["PaginatedResult"]
    slice --> out
```

- Fields are read through `readField`, defaulting to dotted paths (`readDottedPath`); `InMemoryReadRepository`
  passes its own `options.readField` when the context gives one.
- Filters run before pagination, so `total` counts every match, and a page past the last one gives an empty
  `items` with the full `total`.
- A missing field (`undefined`) matches `eq null`, and `neq` with any value other than `null`. The rest of the
  operator and sort rules are in the [data model](data.md).

## Invalid input: reading a query string

`parseCriteria` collects **every** problem and throws once, as `InvalidRequestException`
(`INVALID_REQUEST`, see [errors](../errors/README.md)), so the client sees all of them at once.
The parsing and the checks are those of `queryStringToCriteria`, shared with the frontend; only the last step, which
throws, belongs to `parseCriteria`.

```mermaid
flowchart TB
    q["query string or URLSearchParams"] --> lead["strip a leading '?' from a string"]
    lead --> filters{"parameter starts with 'filter[' ?"}
    filters -->|no| rest["check sort, then page and pageSize"]
    filters -->|yes| shape{"matches filter[field][operator] ?"}
    shape -->|no| i1["issue: expected filter[field][operator]"]
    shape -->|yes| op{"operator in FILTER_OPERATOR ?"}
    op -->|no| i2["issue: unknown operator"]
    op -->|yes| rep{"repeated key without in, or in on boolean or date?"}
    rep -->|yes| i3["issue"]
    rep -->|no| type{"values convert to the type of the field ?"}
    type -->|no| i4["issue: not a number, true or false, or a date, or has a NUL character"]
    type -->|yes| reg{"registry allows field and operator?"}
    reg -->|no| i5["issue: Invalid filter field"]
    reg -->|yes| keep["keep the filter"]
    keep --> rest
    i1 --> rest
    i2 --> rest
    i3 --> rest
    i4 --> rest
    i5 --> rest
    rest --> any{"any issue?"}
    any -->|yes| throw["throw InvalidRequestException"]
    any -->|no| done["return Criteria"]
```

Issues come in this order: malformed keys and unknown operators, then the other filter problems, then
`sort`, then `page` and `pageSize`. `sort` given twice, or with an empty field, is one issue. A repeated
`page` or `pageSize` is not detected: the first value is used.

Grounded in `src/application/querying/query-string-to-criteria.ts`, `src/transport/querying/parse-criteria.ts` and
their specs. `transport` must receive the raw query string or
`URLSearchParams`, never an object a framework already parsed with its own bracket rules (ADR-0008).

## Criteria from structured arguments

```mermaid
sequenceDiagram
    autonumber
    participant Res as GraphQL resolver or MCP tool
    participant TC as toCriteria
    participant TP as toPagination
    participant R as FilterFieldRegistry
    participant RR as IReadRepository
    Res->>TC: filters, sorts, pagination
    TC->>R: check each filter and sort
    R-->>TC: allowed or not
    TC->>TP: pagination
    TP-->>TC: IPagination or InvalidRequestException
    alt any wrong argument
        TC-->>Res: throws InvalidRequestException
    else all arguments valid
        TC-->>Res: Criteria
        Res->>RR: findByCriteria(criteria)
    end
```

The argument rules are in the [data model](data.md).

## Round-trip contract

```mermaid
sequenceDiagram
    autonumber
    participant T as tests/contracts/criteria-query-string.spec.ts
    participant P as criteriaToQueryString (presentation)
    participant R as parseCriteria (transport)
    T->>P: Criteria with contains, in, gte, eq and lt filters, two sorts, page 3 with pageSize 50
    P-->>T: query string
    T->>R: parseCriteria(queryString, { fields, fieldTypes, defaultPageSize, maxPageSize })
    R-->>T: Criteria
    T->>T: expect(parsed).toEqual(criteria)
    Note over T,R: the same check runs with queryStringToCriteria (presentation)
```

The same spec also checks some of the refusals listed under
[building the query string](#building-the-query-string-on-the-client) against what `parseCriteria` does with
the text such a criteria would give: it rejects it, or reads another sort.
It is the only place that keeps both sides of ADR-0008 in step, because `presentation` and `transport`
may not import each other (`tests/architecture/layers.spec.ts`).

## See also

[Overview](README.md) · [Data model](data.md) · [Glossary](../../glossary.md) ·
[ADR-0004](../../decisions/0004-in-memory-repositories-and-criteria-evaluator.md) ·
[ADR-0008](../../decisions/0008-criteria-in-the-query-string-uses-brackets.md) ·
[ADR-0009](../../decisions/0009-presentation-ships-errors-pagination-and-request-state.md) ·
[ADR-0033](../../decisions/0033-the-server-must-set-its-page-size-limits.md)

## Open questions

- Does a real read repository keep the same semantics as `applyCriteria` (nulls last, `contains`
  case-sensitive, `undefined` matching `eq null`)? Nothing in the kit enforces it for a SQL adapter.
  `TBD (owner: Javier Plaza Sisqués)`
- Should `criteriaToQueryString` accept a `null` value in a later release, and how would `transport` read it?
  `TBD (owner: Javier Plaza Sisqués)`
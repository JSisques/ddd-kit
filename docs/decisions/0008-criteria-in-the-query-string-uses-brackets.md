# ADR-0008: A Criteria travels in the query string with bracket notation

- **Status:** Accepted
- **Date:** 2026-12-14

## Decision

| What | Decision |
|------|----------|
| Filters | `filter[<field>][<operator>]=<value>`, with the operators of `FILTER_OPERATOR` |
| Sorts | `sort=<field>` ascending and `sort=-<field>` descending, comma-separated in order |
| Pagination | `page` (1-based) and `pageSize`, as in `IPagination` |
| Who writes it | `presentation` builds the query string from a `Criteria` ([ADR-0009](0009-presentation-ships-errors-pagination-and-request-state.md)) |
| Who reads it | `transport` parses it into a `Criteria` and checks it with the context's `FilterFieldRegistry`. On the frontend, `presentation` reads it back from its own URL (see below) |
| Invalid input | An unknown field or a disallowed operator is a 400 Problem Details response |

Example: `?filter[name][contains]=ana&sort=-createdAt&page=2&pageSize=20`.

The `pageSize` name follows `IPagination`.

Settled in [#9](https://github.com/JSisques/ddd-kit/issues/9) (2026-12-14):

| What | Decision |
|------|----------|
| `in` lists | The key repeats once per value: `filter[status][in]=open&filter[status][in]=paid`. No separator, so a comma inside a value needs no escaping |
| Value types | Everything travels as text. `transport` converts each field with an optional `fieldTypes` map (`string`, `number`, `boolean` as `true`/`false`, `date` as ISO 8601); fields not listed stay strings. `in` only takes string or number fields, as `FilterValue` does |
| `null` | Cannot be written in 0.2.0; `presentation` throws `TypeError` |
| Empty `in` list | Cannot be written; `presentation` throws `TypeError`, since dropping the filter would match every row ([#175](https://github.com/JSisques/ddd-kit/issues/175)) |
| Repeated keys | A filter other than `in`, or `sort`, given more than once is a 400 |
| Repeated filters | Two filters on one field with the same operator, `in` included, cannot be written; `presentation` throws `TypeError`, since two `in` lists would be read as their union ([#235](https://github.com/JSisques/ddd-kit/issues/235)) |
| Other unwritable criteria | `presentation` also throws `TypeError` for what `transport` would always reject or read differently: an empty filter field or one with `]`, a non-finite number, an invalid date or one outside the years 0001 to 9999, a text with a NUL character ([#469](https://github.com/JSisques/ddd-kit/issues/469)), a sort field that is empty, has a comma or starts with `-` when ascending, and a `page` or `pageSize` that is not a positive safe integer ([#236](https://github.com/JSisques/ddd-kit/issues/236)) |
| Pagination defaults | `pageSize` alone means page 1; `page` alone uses `defaultPageSize`; with `defaultPageSize`, every request is paginated; `maxPageSize` caps it. Both are required on the server and optional in `queryStringToCriteria` ([ADR-0033](0033-the-server-must-set-its-page-size-limits.md)) |
| Input | The raw query string or `URLSearchParams`, never an object a framework already parsed with its own bracket rules |
| Errors | One `InvalidRequestException` issue per wrong parameter, with the parameter name, so every problem is reported at once |

Settled in [#449](https://github.com/JSisques/ddd-kit/issues/449) (2026-12-23):

| What | Decision |
|------|----------|
| Who reads it on the frontend | `presentation`, with `queryStringToCriteria`, so a list keeps its filters, sorts and page in its own URL |
| Where the parser lives | One parser in `application`, which `presentation` and `transport` share. It is not exported from `/application`: the format is not a use case |
| Invalid input on the frontend | Nothing is thrown: a wrong parameter is read as if it were not given, and the result carries the valid `Criteria` and the list of issues. An old or hand-edited link must not break the screen, and dropping a filter in silence would hide that the list shows more rows |
| Invalid input on the server | Unchanged: `parseCriteria` throws `InvalidRequestException` |

[ADR-0032](0032-a-filter-field-declares-its-type-in-the-registry.md) amends the value types: a field can declare its type in the registry, and `fieldTypes` is only for the fields that do not.

## Context

Brackets are readable, cacheable and common (JSON:API uses them), and they express operators. A JSON value in one parameter is trivial to parse but unreadable in URLs and logs. Plain parameters cannot express operators without odd conventions.

## Consequences

- The kit needs a small parser of its own, with no dependency.
- `presentation` and `transport` share one format and one parser, tested from both sides.

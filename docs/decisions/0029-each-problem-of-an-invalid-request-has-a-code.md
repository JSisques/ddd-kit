# ADR-0029: Each problem of an invalid request can carry a code

- **Status:** Accepted
- **Date:** 2026-12-24

## Decision

| What | Decision |
|------|----------|
| Contract | Each problem in `errors` has an optional string `code`, next to `detail` and `pointer` or `parameter`, over REST, GraphQL and MCP |
| Where `validateInput` takes it from | The `code` of the schema issue when it is a string. `codeOf` replaces that rule, for a library that names it otherwise or for codes of the application |
| Problems the kit finds itself | `parseCriteria`, `queryStringToCriteria` and the GraphQL inputs always set a `code` of the kit, from `CRITERIA_ISSUE_CODE`, in the format of the exception codes. The same problem has the same code in the query string and in GraphQL ([#456](https://github.com/JSisques/ddd-kit/issues/456)) |
| Values of the message | Not sent. A minimum length, for example, is only in `detail` |
| How a client reads the code of a field | `fieldIssues` and `formIssues` of `ProblemDetailsError`, grouped as `fieldErrors` and `formErrors`, which do not change |

## Context

A frontend could not translate the errors of a form: the only text of a field was the `detail`, in the language of the server ([#454](https://github.com/JSisques/ddd-kit/issues/454)).

- **The spec has no code:** a Standard Schema issue only guarantees `message` and `path`. Zod and ArkType add a `code`; Valibot has its rule in `type`.
- **The values have no common shape:** each library names them its own way, and some may not be meant for the client. An optional member can add them later without breaking anything.
- **`fieldErrors` holds texts:** changing its type would break every client that shows them.

## Consequences

- Without `codeOf`, the codes are those of the schema library, so changing the library, or a major version of it, can change them. An application that wants stable codes maps them with `codeOf`.
- An application on Zod or ArkType starts to send `code` with no change of its own.
- The codes of `CRITERIA_ISSUE_CODE` do not depend on a schema library. Clients translate by them, so renaming or removing one is a breaking change.
- A value of the wrong type has one code per expected type, because the values are not sent and a translation could not tell them apart. An unknown field and an operator that is not allowed also have different codes, although `InvalidFilterFieldException` has only one.
- A translation cannot say "at least 8 characters" unless the client knows the limit.

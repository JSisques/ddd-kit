# ADR-0029: Each problem of an invalid request can carry a code

- **Status:** Accepted
- **Date:** 2026-12-24

## Decision

| What | Decision |
|------|----------|
| Contract | Each problem in `errors` has an optional string `code`, next to `detail` and `pointer` or `parameter`, over REST, GraphQL and MCP |
| Where `validateInput` takes it from | The `code` of the schema issue when it is a string. `codeOf` replaces that rule, for a library that names it otherwise or for codes of the application |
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
- The problems the kit itself finds, in `parseCriteria` and the GraphQL inputs, have no `code` yet.
- A translation cannot say "at least 8 characters" unless the client knows the limit.

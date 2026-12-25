# ADR-0034: A command says which fields of its input are wrong

- **Status:** Accepted
- **Date:** 2026-12-26

## Decision

| What | Decision |
|------|----------|
| API | `convertFields(input, { title: (value) => new NoteTitle(value) })` returns the converted fields. `convertItems` does the same for a list. Each can be used inside the other |
| Failure | One `InvalidRequestException` with a problem per wrong field: its `pointer`, the message of the exception as `detail` and its `code` |
| `code` of the answer | `INVALID_REQUEST`, as with a schema. The one of the exception, such as `INVALID_STRING`, is in its problem |
| What is caught | Only a `DomainException`. Any other error is thrown at once, so a bug is still a 500 |
| Names | A pointer uses the name of the field in the input. The field of the command can have another one |
| Where it lives | `application`, together with `InvalidRequestException` and `IRequestIssue`. `transport` still exports both |

## Context

A value object does not know in which field it is used, and the constructor of a command stopped at the first one that failed. A form or an MCP client could not tell what to correct ([#472](https://github.com/JSisques/ddd-kit/issues/472)).

- **Repeating the rules in the schema of each transport:** the limits would be written twice and could differ.
- **Passing the name of the field to each value object:** the same class is used in several fields.
- **A method of `Command`:** it would only work inside a command, after `super()`, and not for a nested object.
- **A code of its own, such as `INVALID_FIELDS`:** a client would have to handle two codes for the same thing.
- **An option to rename a field:** the command would have to know the names of each transport.

## Consequences

- A client that read `INVALID_STRING` as the `code` of the answer finds it in `errors` once the command uses `convertFields`. A command that does not use it answers as before.
- The input of a command should have the names of the request. A transport that renames a field gives the client a pointer to a name it did not send.
- The message of any `DomainException` thrown by a conversion reaches the client with a 400, even if its code is not in the `ErrorStatusRegistry`.
- REST, GraphQL and MCP did not change: they already send the `issues` of an `InvalidRequestException`.

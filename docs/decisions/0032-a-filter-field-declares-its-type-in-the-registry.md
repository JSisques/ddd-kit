# ADR-0032: A filter field declares its type in the registry

- **Status:** Accepted
- **Date:** 2026-12-24

## Decision

| What | Decision |
|------|----------|
| How a field is declared | `FilterFieldRegistry` takes a type (`'date'`), a type with fewer operators (`{ type: 'string', operators: ['eq', 'in'] }`), or only operators (`['eq', 'in']`), as before |
| Default operators | Those of `FILTER_OPERATORS_BY_TYPE`. A string can also use `gt`, `gte`, `lt` and `lte`, but only when it lists them: the order of texts depends on the collation |
| Which type converts the text | The one of the registry, else the one of `fieldTypes`, else `string` |
| What the domain knows | Only the type of the field. Converting text stays in `application` |

This amends [ADR-0008](0008-criteria-in-the-query-string-uses-brackets.md), which left the type of a field to `fieldTypes`. [ADR-0030](0030-graphql-criteria-need-a-field-registry.md) still holds.

## Context

A context declared each field twice, with its operators in the registry and with its type in `fieldTypes`, and nothing connected both ([#462](https://github.com/JSisques/ddd-kit/issues/462)). A date missing from `fieldTypes`, or misspelled there, was compared as text, and `yesterday` was accepted as its value. The registry also allowed operators that the type cannot use, such as `in` on a date.

- **Typing the keys of `fieldTypes` with those of the registry:** finds the typo, but not the missing entry.
- **Throwing when a field has no type:** breaks every current registry and keeps both maps.
- **Exporting only lists of operators:** removes the repeated lists, but the type is still declared apart.

## Consequences

- An operator that the type cannot use, or an unknown type, does not compile.
- It breaks nobody: `fieldTypes` still works for the fields declared only with operators. A date declared that way and missing from `fieldTypes` is still compared as text.
- The whitelist stays explicit, but a type opens all its default operators. A field that should not accept one, such as `contains` on a `uuid` column, must list its operators.

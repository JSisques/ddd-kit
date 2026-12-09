# @jsisques/ddd-kit

Framework-free DDD building blocks for TypeScript: aggregate root with domain events, value objects, criteria and paginated results.

> Work in progress. `0.0.0` is an empty placeholder; the first building blocks ship in `0.1.0`.

## Install

```sh
pnpm add @jsisques/ddd-kit
```

## Layers

Each layer ships as its own subpath export. The package root re-exports `domain`.

| Import | Layer | May depend on |
| --- | --- | --- |
| `@jsisques/ddd-kit/domain` | Aggregates, value objects, domain events, criteria, repository ports | nothing |
| `@jsisques/ddd-kit/application` | Commands, queries, handlers, use-case results, application ports | domain |
| `@jsisques/ddd-kit/infrastructure` | Framework-free adapters for domain and application ports | domain, application |
| `@jsisques/ddd-kit/presentation` | Frontend: view models, presenters, UI-facing mapping | domain, application |
| `@jsisques/ddd-kit/transport` | Backend: request parsing, response envelopes, error mapping | domain, application |

`tests/architecture/layers.spec.ts` enforces the dependency rule on every relative import.

## License

MIT

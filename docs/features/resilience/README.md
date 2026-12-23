---
title: Resilience — overview
owner: Javier Plaza Sisqués
sources:
  - src/infrastructure/resilience/**
  - src/application/clock/assert-timer-delay.ts
  - src/application/cache/**
  - src/infrastructure/cache/**
  - src/application/health/**
  - src/transport/health/**
verified: 0d96693
status: current
---

# Resilience

Building blocks for an application that depends on something that can be slow or down: a circuit breaker, a
timeout, a cache with a time to live and health checks
([ADR-0017](../../decisions/0017-resilience-retries-circuit-breaker-timeout-cache-and-health.md)). Retries belong
to [messaging](../messaging/README.md).

Main use cases:

- Stop calling a dependency that keeps failing, and probe it again after a cool-down.
- Cut a call that takes too long.
- Keep a value in memory for a limited time.
- Answer liveness and readiness requests from the state of the dependencies.

## Components (C4 level 3)

```mermaid
flowchart TB
    subgraph app["application"]
        icache["ICache"]
        ind["IHealthIndicator"]
        agg["HealthAggregator"]
        clock["IClock"]
    end
    subgraph infra["infrastructure"]
        cb["CircuitBreaker"]
        to["Timeout"]
        mem["InMemoryCache"]
    end
    subgraph transport["transport"]
        resp["toLivenessResponse / toReadinessResponse"]
    end
    dep["Dependency (database, queue, HTTP service)"]

    mem -. implements .-> icache
    mem --> clock
    cb --> clock
    cb -->|wraps work| to
    to -->|AbortSignal| dep
    agg -->|check, AbortSignal| ind
    ind --> dep
    resp -->|reads the report of| agg
```

The arrow from `CircuitBreaker` to `Timeout` is a composition the caller writes. Neither class knows the other.

| Component | Responsibility | Code |
|---|---|---|
| `CircuitBreaker` | Rejects calls after repeated failures; see [states](states.md). It reads time only from `IClock` | `src/infrastructure/resilience/circuit-breaker.ts:CircuitBreaker` |
| `CircuitOpenException` | Code `CIRCUIT_OPEN`: the call was rejected and the work never ran | `src/infrastructure/resilience/circuit-breaker.ts:CircuitOpenException` |
| `Timeout` | Rejects a call that does not settle in time and aborts its signal; also takes an external `AbortSignal` | `src/infrastructure/resilience/timeout.ts:Timeout` |
| `TimeoutException` | Code `TIMEOUT`: the time ran out first | `src/infrastructure/resilience/timeout.ts:TimeoutException` |
| `ICache` | Port: `get`, `set` with a time to live in milliseconds, `delete`. All return promises | `src/application/cache/cache.ts:ICache` |
| `InMemoryCache` | `ICache` in one process, for tests and prototypes | `src/infrastructure/cache/in-memory-cache.ts:InMemoryCache` |
| `IHealthIndicator` | Port: a named check of one dependency, `healthy` or `unhealthy` | `src/application/health/health.ts:IHealthIndicator` |
| `HealthAggregator` | Runs every indicator in parallel and builds one report | `src/application/health/health-aggregator.ts:HealthAggregator` |
| `toLivenessResponse`, `toReadinessResponse` | Turn a report into an HTTP status and a body ([ADR-0020](../../decisions/0020-transport-and-presentation-edges.md)) | `src/transport/health/health-response.ts` |

## Timeout

The kit cannot stop the underlying call. The work has to honor the signal it receives to release its resources.
A result that arrives after the time ran out is discarded. If the external signal aborts first, the call rejects
with that signal's reason; if it was already aborted, the work does not run.

`timeoutMs` cannot exceed 2147483647 (about 24.8 days): Node.js replaces a longer timer delay with 1 ms.

## Cache

- Expiry is lazy. An expired entry is dropped when its key is read, and there is no sweep or size limit, so
  entries nobody reads again stay in memory.
- A time to live of zero or less stores nothing and removes the previous value. `NaN` or an infinite one rejects.
- `get` returns `undefined` for a missing key, so a stored `undefined` looks the same as a miss.
- Values are kept by reference, with no serialization.

## Health

- The report is `unhealthy` if any indicator is. With no indicators it is `healthy`.
- An indicator whose `check()` fails is reported `unhealthy` with no `details`. What it threw is in the report
  `errors`, keyed by indicator name, so the server can log it. The same goes for a check that resolves something
  other than a health result, such as `undefined`; its error is a `TypeError`.
- Results are keyed by `name`, so the constructor of `HealthAggregator` throws if two indicators share one.
- Each check has 5 seconds to answer, or the `timeoutMs` given to `new HealthAggregator(indicators, { timeoutMs })`.
  After that the indicator is `unhealthy`, with an error in `errors`, and the report does not wait for it. Set a
  limit below the timeout of the probe (1 second by default in Kubernetes), or the probe gives up before the report
  is ready.
- `check` receives an `AbortSignal` of its own, which aborts when that time passes. An indicator should pass it to its
  client, such as `fetch(url, { signal })`. The kit cannot stop the call itself: if the indicator ignores the signal,
  the call stays open, and each new probe can add another one.
- Both responses answer 200 when healthy and 503 when unhealthy. Liveness sends the status only. Readiness also
  sends the `status` and `details` of every indicator, and nothing else of the report: a thrown error never
  reaches the body. The `details` an indicator returns on purpose are sent as they are.
- Liveness needs its own aggregator, only with indicators of the process itself. An orchestrator such as Kubernetes
  restarts what fails its liveness probe, so with the report of readiness an outage of the database would restart
  every instance.

## Depends on / used by

- Uses: `IClock` (`src/application/clock/clock.ts`) and `ApplicationException`. The HTTP status of
  `CIRCUIT_OPEN` and `TIMEOUT` is documented in [errors](../errors/README.md).
- Used by: applications. No other code in the kit calls these classes. The application writes the indicators, sends
  the HTTP response and, for a real cache such as Redis, writes the adapter.

## See also

[States](states.md) · [Flows](flows.md) · [Messaging](../messaging/README.md) (`RetryPolicy`) ·
[Observability](../observability/README.md) · ADRs:
[0017](../../decisions/0017-resilience-retries-circuit-breaker-timeout-cache-and-health.md),
[0020](../../decisions/0020-transport-and-presentation-edges.md)

No `data.md`: nothing here is persisted.

## Open questions

- Readiness returns the `details` indicators give. Is that endpoint meant to be private?
  `TBD (owner: Javier Plaza Sisqués)`

---
title: Resilience — states
owner: Javier Plaza Sisqués
sources:
  - src/infrastructure/resilience/circuit-breaker.ts
verified: 0d96693
status: current
---

# Resilience: states

## Circuit breaker

The state lives in one `CircuitBreaker` instance, in memory.

```mermaid
stateDiagram-v2
    [*] --> closed
    closed --> open: failures in the window reach the threshold
    open --> half_open: first call after the cool-down
    half_open --> closed: probe succeeds
    half_open --> open: probe fails
    state "half-open" as half_open
```

All transitions happen in `src/infrastructure/resilience/circuit-breaker.ts:CircuitBreaker`.

| From | To | Trigger | Guard | Code |
|---|---|---|---|---|
| closed | open | A call rejects with an error that counts | At least `failureThreshold` failures within `windowMs`, and no opening since the call was admitted | `execute` (catch), `open` |
| open | half-open | A call to `execute`, which becomes the probe | `cooldownMs` has passed since the opening | `execute` |
| half-open | closed | The probe resolves, or rejects with an error `isFailure` refuses; the failure log is cleared | Only the probe | `execute` |
| half-open | open | The probe rejects with an error that counts; the cool-down restarts | Only the probe | `execute` (catch), `open` |

Rules that the diagram does not show:

- No timer moves the breaker. After the cool-down, `state` still reads `open` until a call arrives.
- A failure is stamped when the call rejects. It stops counting once it is `windowMs` old. A success while closed
  does not clear the log.
- While `open`, and while a probe is in flight, `execute` rejects with `CircuitOpenException` without running the work.
- An error that the optional `isFailure(error)` refuses, such as "out of stock", reaches the caller but is treated as
  a success: it is not counted, and a probe that ends with it closes the breaker. By default every error counts.
- A call admitted while closed that settles after the breaker has opened changes nothing, even if the breaker has
  closed again. Its caller still gets the result or the error.

## Findings

The breaker has no deadline of its own. A probe that never settles leaves it `half-open`, rejecting every call for
the life of the instance. The class documentation says to wrap such work in a `Timeout` (see [flows](flows.md)).

Back to the [overview](README.md).

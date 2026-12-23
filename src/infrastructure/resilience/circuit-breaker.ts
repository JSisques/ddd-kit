import type { IClock } from '../../application/clock/clock.js';
import { ApplicationException } from '../../application/exceptions/application.exception.js';

/** States of the circuit breaker state machine ([ADR-0017](../../../docs/decisions/0017-resilience-retries-circuit-breaker-timeout-cache-and-health.md)). */
export type CircuitBreakerState = 'closed' | 'open' | 'half-open';

/** Options that configure a {@link CircuitBreaker}. */
export interface ICircuitBreakerOptions {
  /** Number of failures inside the window that trip the breaker open. Must be an integer >= 1. */
  readonly failureThreshold: number;
  /** Window in milliseconds over which failures count; older failures stop counting. Must be a number > 0. */
  readonly windowMs: number;
  /** Cool-down in milliseconds the breaker stays open before allowing one probe. Must be a number > 0. */
  readonly cooldownMs: number;
  /** Clock that supplies the present; never read from the system clock directly, so time-dependent behavior stays deterministic in tests. */
  readonly clock: IClock;
  /**
   * Says whether an error means that the dependency failed. When it returns false, such as for a
   * business error, the caller still gets the error but the breaker treats the call as answered: it
   * counts nothing, and a probe closes the breaker. Defaults to counting every error.
   */
  readonly isFailure?: (error: unknown) => boolean;
}

/**
 * Thrown when a call is rejected before any work runs: the circuit breaker is open, or it is
 * half-open and its probe is still in flight. The code is the same; the message gives the reason.
 */
export class CircuitOpenException extends ApplicationException<typeof CircuitOpenException.CODE> {
  static readonly CODE = 'CIRCUIT_OPEN';

  constructor(state: Exclude<CircuitBreakerState, 'closed'> = 'open') {
    super(
      CircuitOpenException.CODE,
      state === 'open'
        ? 'Circuit breaker is open; calls are rejected until the cool-down elapses'
        : 'Circuit breaker is half-open; calls are rejected until the in-flight probe settles',
    );
  }
}

/**
 * Circuit breaker with a closed/open/half-open state machine ([ADR-0017](../../../docs/decisions/0017-resilience-retries-circuit-breaker-timeout-cache-and-health.md),
 * issue #37): a failure threshold, a window and a cool-down, wrapping any external call. It combines
 * with the {@link RetryPolicy} of [ADR-0016](../../../docs/decisions/0016-integration-events-travel-through-an-outbox-and-an-inbox.md):
 * pass a work callback that internally uses `RetryPolicy.execute` (as the outbox relay does), and the
 * breaker counts one failure per breaker call — the failure is seen only after the retries are
 * exhausted, and the half-open probe runs only then too.
 *
 * Semantics:
 * - `execute(work)` runs the call; a rejection counts as a failure stamped with the settlement
 *   time — the {@link IClock}'s present re-read when the call rejects. Failures older than
 *   `windowMs` stop counting, and a success does not clear the log. An error that the optional
 *   `isFailure` refuses is treated as a success, and still reaches the caller.
 * - Closed turns open when the failures inside the window reach `failureThreshold`.
 * - Open rejects calls with {@link CircuitOpenException} without running work. After `cooldownMs`
 *   elapse, checked lazily on call (no timers), the breaker turns half-open and allows one probe.
 * - Half-open: a probe success closes the breaker and resets the failure log; a probe failure
 *   re-opens it and restarts the cool-down. While a probe is in flight, further calls are rejected.
 * - A call admitted while closed counts only if the breaker has not opened since: one that settles
 *   late, while the breaker is open, half-open or closed again, is ignored; its result or error
 *   still reaches its caller. Only the probe decides half-open transitions.
 *
 * The wrapped work must settle in bounded time: the breaker has no deadline of its own. A call that
 * never settles is never counted as a failure, and a probe that never settles keeps the breaker
 * half-open, so this instance rejects every later call even after the dependency recovers. Wrap work
 * that may hang in a `Timeout`: `breaker.execute(() => timeout.execute(work))`. A timed-out call
 * rejects, so the breaker counts it as a failure and a stuck probe re-opens the breaker.
 *
 * All time comes from the injected clock (`clock.now().getTime()`), never `Date.now()`, so tests
 * with an advanceable fake clock stay deterministic.
 */
export class CircuitBreaker {
  private readonly failureThreshold: number;
  private readonly windowMs: number;
  private readonly cooldownMs: number;
  private readonly clock: IClock;
  private readonly isFailure: (error: unknown) => boolean;
  private readonly failureTimestamps: number[] = [];
  private currentState: CircuitBreakerState = 'closed';
  private openedAtMs: number | undefined;
  /** Times the breaker has opened; a call admitted before the latest opening no longer counts. */
  private openings = 0;
  private probeInFlight = false;

  constructor(options: ICircuitBreakerOptions) {
    validateCircuitBreakerOptions(options);
    this.failureThreshold = options.failureThreshold;
    this.windowMs = options.windowMs;
    this.cooldownMs = options.cooldownMs;
    this.clock = options.clock;
    this.isFailure = options.isFailure ?? (() => true);
  }

  /** Current state of the state machine: `closed`, `open` or `half-open`. */
  get state(): CircuitBreakerState {
    return this.currentState;
  }

  /**
   * Runs `work` behind the breaker. While open, or while a half-open probe is in flight, rejects
   * with {@link CircuitOpenException} without running work; otherwise resolves with the call's
   * result, counting a rejection as a failure unless `isFailure` refuses it.
   */
  async execute<T>(work: () => Promise<T>): Promise<T> {
    const now = this.clock.now().getTime();
    this.dropExpiredFailures(now);

    if (this.currentState === 'open') {
      if (now - (this.openedAtMs as number) < this.cooldownMs) {
        throw new CircuitOpenException();
      }
      this.currentState = 'half-open';
    }

    if (this.probeInFlight) {
      throw new CircuitOpenException('half-open');
    }
    const isProbe = this.currentState === 'half-open';
    if (isProbe) {
      this.probeInFlight = true;
    }
    const openingsAtAdmission = this.openings;

    try {
      const result = await work();
      if (isProbe) this.closeAfterProbe();
      return result;
    } catch (error) {
      // Released before `isFailure` runs: if it throws, the next call can probe again.
      if (isProbe) this.probeInFlight = false;
      if (!this.isFailure(error)) {
        if (isProbe) this.closeAfterProbe();
        throw error;
      }
      const settledAtMs = this.clock.now().getTime();
      if (isProbe) {
        this.failureTimestamps.push(settledAtMs);
        this.open(settledAtMs);
      } else if (this.openings === openingsAtAdmission) {
        // Not opened since admission, so still closed: only opening leaves that state.
        this.dropExpiredFailures(settledAtMs);
        this.failureTimestamps.push(settledAtMs);
        if (this.failureTimestamps.length >= this.failureThreshold) {
          this.open(settledAtMs);
        }
      }
      throw error;
    }
  }

  private closeAfterProbe(): void {
    this.probeInFlight = false;
    this.currentState = 'closed';
    this.openedAtMs = undefined;
    this.failureTimestamps.length = 0;
  }

  private open(atMs: number): void {
    this.currentState = 'open';
    this.openedAtMs = atMs;
    this.openings += 1;
  }

  /** Drops failures older than the window; a failure exactly `windowMs` old no longer counts. */
  private dropExpiredFailures(now: number): void {
    while (this.failureTimestamps.length > 0 && now - (this.failureTimestamps[0] as number) >= this.windowMs) {
      this.failureTimestamps.shift();
    }
  }
}

function validateCircuitBreakerOptions(options: ICircuitBreakerOptions): void {
  const { failureThreshold, windowMs, cooldownMs, clock, isFailure } = options;
  if (!Number.isInteger(failureThreshold) || failureThreshold < 1) {
    throw new Error('CircuitBreaker requires failureThreshold to be an integer >= 1');
  }
  if (typeof windowMs !== 'number' || !Number.isFinite(windowMs) || windowMs <= 0) {
    throw new Error('CircuitBreaker requires windowMs to be a number > 0');
  }
  if (typeof cooldownMs !== 'number' || !Number.isFinite(cooldownMs) || cooldownMs <= 0) {
    throw new Error('CircuitBreaker requires cooldownMs to be a number > 0');
  }
  if (clock === null || typeof clock !== 'object' || typeof clock.now !== 'function') {
    throw new Error('CircuitBreaker requires clock to provide now()');
  }
  if (isFailure !== undefined && typeof isFailure !== 'function') {
    throw new Error('CircuitBreaker requires isFailure to be a function when provided');
  }
}
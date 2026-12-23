import type { IClock } from '../../application/clock/clock.js';

/**
 * Clock frozen at one instant, for tests. It reports the same instant on every call, as a fresh
 * Date, so callers cannot change the clock by mutating a value they receive. It throws when built with an
 * invalid date, which would make every comparison with it false.
 */
export class FixedClock implements IClock {
  private readonly instant: number;

  constructor(instant: Date) {
    this.instant = instant.getTime();
    if (Number.isNaN(this.instant)) throw new Error('FixedClock requires a valid date');
  }

  now(): Date {
    return new Date(this.instant);
  }
}
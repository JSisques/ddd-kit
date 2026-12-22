/** Longest delay in milliseconds a Node.js timer can hold; it replaces a longer one with 1 ms. */
const MAX_TIMER_DELAY_MS = 2 ** 31 - 1;

/** Throws when a timer cannot hold `delayMs`. `subject` starts the message, such as `Timeout requires timeoutMs`. */
export function assertTimerDelay(subject: string, delayMs: number): void {
  if (delayMs > MAX_TIMER_DELAY_MS) {
    throw new Error(`${subject} to be <= ${MAX_TIMER_DELAY_MS}`);
  }
}

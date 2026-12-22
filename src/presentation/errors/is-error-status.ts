/** Whether `value`, read from a response body, is an HTTP error status: an integer in 400-599. */
export const isErrorStatus = (value: unknown): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= 400 && value <= 599;

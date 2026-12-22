/** Text as given, or `''` for any other type, so that validation rejects it instead of a `TypeError`. */
export const textOrEmpty = (value: unknown): string => (typeof value === 'string' ? value : '');

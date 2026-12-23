/** The value of every filter except `in`. There is deliberately no `any` and no `unknown` here. */
export type FilterSingleValue = string | number | boolean | Date | null;

/** The values of an `in` filter. */
export type FilterListValue = readonly (string | number)[];

/** Values a filter can carry. */
export type FilterValue = FilterSingleValue | FilterListValue;

import type { Criteria } from '../criteria/criteria.js';
import type { FilterOperator } from '../filter/filter-operator.constants.js';
import { FILTER_OPERATORS_BY_TYPE, type FilterFieldType } from '../filter/filter-operators-by-type.constants.js';
import { InvalidFilterFieldException } from './invalid-filter-field.exception.js';

/** The operators a field of this type can use: any for a string, and the defaults for the others. */
type OperatorOf<TType extends FilterFieldType> = TType extends 'string'
  ? FilterOperator
  : (typeof FILTER_OPERATORS_BY_TYPE)[TType][number];

type TypedField = {
  [TType in FilterFieldType]: { readonly type: TType; readonly operators: readonly OperatorOf<TType>[] };
}[FilterFieldType];

/**
 * How a field is declared: by its type, with the operators of `FILTER_OPERATORS_BY_TYPE`; by its type with
 * fewer operators; or only with operators, and then the registry does not know its type.
 */
export type FilterFieldDefinition = FilterFieldType | TypedField | readonly FilterOperator[];

interface IRegisteredField {
  readonly type: FilterFieldType | undefined;
  readonly operators: readonly FilterOperator[];
}

const toRegisteredField = (definition: FilterFieldDefinition): IRegisteredField => {
  if (typeof definition === 'string') return { type: definition, operators: [...FILTER_OPERATORS_BY_TYPE[definition]] };
  if ('type' in definition) return { type: definition.type, operators: [...definition.operators] };
  return { type: undefined, operators: [...definition] };
};

/** Whitelist of the fields a context lets callers filter and sort on, with the operators each accepts. */
export class FilterFieldRegistry {
  private readonly fields: ReadonlyMap<string, IRegisteredField>;

  constructor(fields: Readonly<Record<string, FilterFieldDefinition>>) {
    this.fields = new Map(Object.entries(fields).map(([field, definition]) => [field, toRegisteredField(definition)]));
  }

  has(field: string): boolean {
    return this.fields.has(field);
  }

  /** The type the field was declared with, or `undefined` for an unknown field or one declared only with operators. */
  typeOf(field: string): FilterFieldType | undefined {
    return this.fields.get(field)?.type;
  }

  /** Throws `InvalidFilterFieldException` when a filter or sort uses an unknown field or a disallowed operator. */
  assertAllowed(criteria: Criteria): void {
    for (const { field, operator } of criteria.filters) {
      const operators = this.fields.get(field)?.operators;
      if (operators === undefined) throw new InvalidFilterFieldException(`unknown field "${field}"`);
      if (!operators.includes(operator)) {
        throw new InvalidFilterFieldException(`operator "${operator}" is not allowed on "${field}"`);
      }
    }
    for (const { field } of criteria.sorts) {
      if (!this.fields.has(field)) throw new InvalidFilterFieldException(`unknown field "${field}"`);
    }
  }
}

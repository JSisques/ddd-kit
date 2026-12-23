import type { FilterFieldType } from './parse-criteria.js';

type Converted = { value: string | number | boolean | Date } | { issue: string };

/** Converts the text of a filter value to the type of its field, or says what is wrong with it. */
export const convertFilterText = (text: string, type: FilterFieldType): Converted => {
  if (type === 'number') {
    const value = Number(text);
    return text.trim() !== '' && Number.isFinite(value) ? { value } : { issue: `"${text}" is not a number` };
  }
  if (type === 'boolean') {
    return text === 'true' || text === 'false' ? { value: text === 'true' } : { issue: `"${text}" is not true or false` };
  }
  if (type === 'date') {
    const value = new Date(text);
    return text.trim() !== '' && !Number.isNaN(value.getTime()) ? { value } : { issue: `"${text}" is not a date` };
  }
  return { value: text };
};

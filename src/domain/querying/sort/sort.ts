import type { SortDirection } from './sort-direction.js';

export interface ISort {
  readonly field: string;
  readonly direction: SortDirection;
}

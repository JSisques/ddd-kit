export interface IPagination {
  /** 1-based page number: a positive integer. */
  readonly page: number;
  /** Items per page: a positive integer. */
  readonly pageSize: number;
}

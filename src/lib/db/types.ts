export type DbDriver = 'pglite' | 'postgres';

export interface DbClient {
  /** Trả về mảng row đã map theo alias trong câu SQL. */
  query<T extends Record<string, unknown> = Record<string, unknown>>(
    sql: string,
    params?: unknown[],
  ): Promise<T[]>;
  /** Dùng cho migration / multi-statement SQL (không tham số). */
  exec(sql: string): Promise<void>;
}

export interface Db extends DbClient {
  readonly driver: DbDriver;
  tx<T>(fn: (client: DbClient) => Promise<T>): Promise<T>;
  close(): Promise<void>;
}

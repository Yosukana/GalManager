export interface SqlExecuteResult {
  rowsAffected: number;
  lastInsertId?: number;
}

/**
 * Minimal SQL surface shared by tauri-plugin-sql (`Database`) and the
 * node:sqlite adapter used by the Vitest suite.
 *
 * SQLite is addressed with `?` placeholders only.
 */
export interface SqlExecutor {
  execute(sql: string, params?: unknown[]): Promise<SqlExecuteResult>;
  select<T>(sql: string, params?: unknown[]): Promise<T>;
}

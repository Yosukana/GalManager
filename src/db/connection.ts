import Database from "@tauri-apps/plugin-sql";
import type { SqlExecutor } from "./executor";
import { applySqlitePragmas } from "./pragmas";

export interface AppDatabase {
  db: Database;
  executor: SqlExecutor;
}

/**
 * Opens the app database at an absolute path provided by the Rust
 * `resolve_paths` command, then applies connection-level pragmas.
 */
export async function openAppDatabase(dbPath: string): Promise<AppDatabase> {
  const db = await Database.load(`sqlite:${dbPath}`);
  const executor: SqlExecutor = {
    execute: (sql, params = []) => db.execute(sql, params),
    select: <T>(sql: string, params: unknown[] = []) => db.select<T>(sql, params),
  };
  await applySqlitePragmas(executor);
  return { db, executor };
}

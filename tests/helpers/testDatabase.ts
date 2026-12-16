import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import type { SqlExecutor } from "../../src/db/executor";
import { migrateToLatest } from "../../src/db/migrations";
import { applySqlitePragmas } from "../../src/db/pragmas";

export interface TestDatabase {
  db: DatabaseSync;
  executor: SqlExecutor;
  filePath: string | null;
  directory: string;
  close(): void;
  cleanup(): void;
}

function toSqlParams(params: unknown[]): SQLInputValue[] {
  return params.map((value) => {
    if (value === undefined) return null;
    if (value instanceof Date) return value.toISOString();
    return value as SQLInputValue;
  });
}

/**
 * Test-only SqlExecutor backed by Node's built-in sqlite module. The Tauri
 * plugin uses sqlx underneath; this adapter mimics its single-statement
 * execute/select contract so migrations and repositories can be tested
 * without launching the native shell.
 */
export async function createTestDatabase(options: { file?: boolean } = {}): Promise<TestDatabase> {
  const directory = mkdtempSync(join(tmpdir(), "galmanager-test-"));
  const filePath = options.file ? join(directory, "test.sqlite3") : null;
  const db = new DatabaseSync(filePath ?? ":memory:");

  const executor: SqlExecutor = {
    async execute(sql, params = []) {
      const result = db.prepare(sql).run(...toSqlParams(params));
      return {
        rowsAffected: Number(result.changes),
        lastInsertId: Number(result.lastInsertRowid),
      };
    },
    async select<T>(sql: string, params: unknown[] = []): Promise<T> {
      return db.prepare(sql).all(...toSqlParams(params)) as unknown as T;
    },
  };

  await applySqlitePragmas(executor);

  const close = (): void => {
    try {
      db.close();
    } catch {
      // Already closed by a test.
    }
  };

  return {
    db,
    executor,
    filePath,
    directory,
    close,
    cleanup: () => {
      close();
      rmSync(directory, { recursive: true, force: true });
    },
  };
}

export async function createMigratedDatabase(
  options: { file?: boolean } = {},
): Promise<TestDatabase> {
  const database = await createTestDatabase(options);
  await migrateToLatest(database.executor);
  return database;
}

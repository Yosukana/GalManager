import type { SqlExecutor } from "./executor";

/**
 * Applied once per app database connection after opening.
 * `foreign_keys` is also on by default in sqlx-sqlite, and `journal_mode=WAL`
 * is persistent in the database file; setting them explicitly keeps the
 * contract independent of the connection implementation.
 */
export async function applySqlitePragmas(db: SqlExecutor): Promise<void> {
  await db.execute("PRAGMA foreign_keys = ON");
  await db.select("PRAGMA journal_mode = WAL");
  await db.execute("PRAGMA busy_timeout = 5000");
}

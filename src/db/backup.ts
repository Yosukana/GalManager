import type { SqlExecutor } from "./executor";
import { sqlStringLiteral } from "../utils/validation";

/**
 * Creates a consistent snapshot with SQLite's `VACUUM INTO`.
 * The returned path is the new database file; the source connection stays
 * open and usable. The backups directory is created at startup by the Rust
 * `resolve_paths` command.
 */
export async function backupDatabase(
  db: SqlExecutor,
  backupsDir: string,
  now: () => Date = () => new Date(),
): Promise<string> {
  const directory = backupsDir.trim().replace(/[\\/]+$/, "");
  if (!directory) throw new Error("备份目录为空");

  const stamp = now().toISOString().replace(/[:.]/g, "-");
  const path = `${directory}\\galmanager-${stamp}.sqlite`;
  await db.execute(`VACUUM INTO ${sqlStringLiteral(path)}`);
  return path;
}

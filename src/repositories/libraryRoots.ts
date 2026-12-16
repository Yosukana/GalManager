import type { SqlExecutor } from "../db/executor";
import { ConflictError, isUniqueConstraintError } from "../errors";
import type { LibraryRoot } from "../types/domain";
import {
  assertPositiveInteger,
  normalizeWindowsPath,
} from "../utils/validation";

interface LibraryRootRow {
  id: number;
  path: string;
  added_at: string;
}

function mapLibraryRoot(row: LibraryRootRow): LibraryRoot {
  return { id: row.id, path: row.path, addedAt: row.added_at };
}

export class LibraryRootsRepository {
  constructor(
    private readonly db: SqlExecutor,
    private readonly now: () => string = () => new Date().toISOString(),
  ) {}

  async list(): Promise<LibraryRoot[]> {
    const rows = await this.db.select<LibraryRootRow[]>(
      "SELECT id, path, added_at FROM library_roots ORDER BY added_at ASC, id ASC",
    );
    return rows.map(mapLibraryRoot);
  }

  async add(path: string): Promise<LibraryRoot> {
    const normalized = normalizeWindowsPath(path, "库目录");
    try {
      await this.db.execute(
        "INSERT INTO library_roots (path, added_at) VALUES (?, ?)",
        [normalized, this.now()],
      );
    } catch (error) {
      if (isUniqueConstraintError(error)) {
        throw new ConflictError("该目录已在库目录列表中");
      }
      throw error;
    }

    const rows = await this.db.select<LibraryRootRow[]>(
      "SELECT id, path, added_at FROM library_roots WHERE path = ? COLLATE NOCASE",
      [normalized],
    );
    const row = rows[0];
    if (!row) throw new Error("新增库目录后无法读取该记录");
    return mapLibraryRoot(row);
  }

  async remove(id: number): Promise<void> {
    assertPositiveInteger(id, "库目录 ID");
    await this.db.execute("DELETE FROM library_roots WHERE id = ?", [id]);
  }
}

import type { SqlExecutor } from "../db/executor";
import {
  ConflictError,
  isUniqueConstraintError,
  NotFoundError,
  ValidationError,
} from "../errors";
import type { LabelGroup } from "../types/domain";
import {
  assertPositiveInteger,
  validateRequiredString,
} from "../utils/validation";

interface LabelGroupRow {
  id: number;
  name: string;
  position: number;
  created_at: string;
  updated_at: string;
}

function validateGroupName(name: string): string {
  const normalized = validateRequiredString(name, "标签组名称", 50);
  if (normalized.includes("/") || normalized.includes("\\")) {
    throw new ValidationError("标签组名称不能包含路径分隔符");
  }
  return normalized;
}

function mapGroup(row: LabelGroupRow): LabelGroup {
  return {
    id: row.id,
    name: row.name,
    position: row.position,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export class LabelGroupsRepository {
  constructor(
    private readonly db: SqlExecutor,
    private readonly now: () => string = () => new Date().toISOString(),
  ) {}

  async list(): Promise<LabelGroup[]> {
    const rows = await this.db.select<LabelGroupRow[]>(
      "SELECT id, name, position, created_at, updated_at FROM label_groups ORDER BY position ASC, id ASC",
    );
    return rows.map(mapGroup);
  }

  async get(id: number): Promise<LabelGroup | null> {
    assertPositiveInteger(id, "标签组 ID");
    const rows = await this.db.select<LabelGroupRow[]>(
      "SELECT id, name, position, created_at, updated_at FROM label_groups WHERE id = ?",
      [id],
    );
    return rows[0] ? mapGroup(rows[0]) : null;
  }

  async create(name: string): Promise<LabelGroup> {
    const normalizedName = validateGroupName(name);
    const timestamp = this.now();
    try {
      await this.db.execute(
        `INSERT INTO label_groups (name, position, created_at, updated_at)
         VALUES (?, (SELECT COALESCE(MAX(position), -1) + 1 FROM label_groups), ?, ?)`,
        [normalizedName, timestamp, timestamp],
      );
    } catch (error) {
      if (isUniqueConstraintError(error)) {
        throw new ConflictError("已存在同名标签组");
      }
      throw error;
    }
    const rows = await this.db.select<LabelGroupRow[]>(
      "SELECT id, name, position, created_at, updated_at FROM label_groups WHERE name = ? COLLATE NOCASE",
      [normalizedName],
    );
    const row = rows[0];
    if (!row) throw new Error("新增标签组后无法读取该记录");
    return mapGroup(row);
  }

  async update(id: number, name: string): Promise<LabelGroup> {
    assertPositiveInteger(id, "标签组 ID");
    const existing = await this.get(id);
    if (!existing) throw new NotFoundError("标签组不存在");
    const normalizedName = validateGroupName(name);
    if (normalizedName === existing.name) return existing;
    try {
      await this.db.execute(
        "UPDATE label_groups SET name = ?, updated_at = ? WHERE id = ?",
        [normalizedName, this.now(), id],
      );
    } catch (error) {
      if (isUniqueConstraintError(error)) {
        throw new ConflictError("已存在同名标签组");
      }
      throw error;
    }
    return (await this.get(id)) as LabelGroup;
  }

  async remove(id: number): Promise<void> {
    assertPositiveInteger(id, "标签组 ID");
    const existing = await this.get(id);
    if (!existing) return;
    await this.db.execute(
      "DELETE FROM label_list_orders WHERE scope_type = 'group' AND scope_id = ?",
      [id],
    );
    await this.db.execute("DELETE FROM label_groups WHERE id = ?", [id]);
  }
}

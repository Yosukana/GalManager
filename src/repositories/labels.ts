import type { SqlExecutor } from "../db/executor";
import {
  ConflictError,
  isUniqueConstraintError,
  NotFoundError,
  ValidationError,
} from "../errors";
import type { Label } from "../types/domain";
import {
  assertPositiveInteger,
  validateRequiredString,
} from "../utils/validation";

const COLOR_PATTERN = /^#[0-9a-fA-F]{6}$/;

interface LabelRow {
  id: number;
  name: string;
  color: string | null;
  position: number;
  group_id: number | null;
}

export interface LabelUpdatePatch {
  name?: string;
  color?: string | null;
  groupId?: number | null;
}

function validateLabelName(name: string): string {
  return validateRequiredString(name, "标签名称", 50);
}

function validateLabelColor(color: string | null | undefined): string | null {
  if (color == null) return null;
  const trimmed = color.trim();
  if (!trimmed) return null;
  if (!COLOR_PATTERN.test(trimmed)) {
    throw new ValidationError("标签颜色必须为 #RRGGBB 格式");
  }
  return trimmed;
}

function mapLabel(row: LabelRow): Label {
  return {
    id: row.id,
    name: row.name,
    color: row.color,
    position: row.position,
    groupId: row.group_id,
  };
}

export class LabelsRepository {
  constructor(private readonly db: SqlExecutor) {}

  private async assertGroupExists(groupId: number | null): Promise<void> {
    if (groupId == null) return;
    assertPositiveInteger(groupId, "标签组 ID");
    const rows = await this.db.select<{ ok: number }[]>(
      "SELECT 1 AS ok FROM label_groups WHERE id = ?",
      [groupId],
    );
    if (!rows[0]) throw new ValidationError("标签组不存在");
  }

  async list(): Promise<Label[]> {
    const rows = await this.db.select<LabelRow[]>(
      `SELECT id, name, color, position, group_id
       FROM labels ORDER BY group_id IS NOT NULL, group_id ASC, position ASC, id ASC`,
    );
    return rows.map(mapLabel);
  }

  async get(id: number): Promise<Label | null> {
    assertPositiveInteger(id, "标签 ID");
    const rows = await this.db.select<LabelRow[]>(
      "SELECT id, name, color, position, group_id FROM labels WHERE id = ?",
      [id],
    );
    return rows[0] ? mapLabel(rows[0]) : null;
  }

  async create(
    name: string,
    color: string | null = null,
    groupId: number | null = null,
  ): Promise<Label> {
    const normalizedName = validateLabelName(name);
    const normalizedColor = validateLabelColor(color);
    await this.assertGroupExists(groupId);
    try {
      await this.db.execute(
        `INSERT INTO labels (name, color, position, group_id)
         VALUES (?, ?, (SELECT COALESCE(MAX(position), -1) + 1 FROM labels), ?)`,
        [normalizedName, normalizedColor, groupId],
      );
    } catch (error) {
      if (isUniqueConstraintError(error)) {
        throw new ConflictError("已存在同名标签");
      }
      throw error;
    }

    const rows = await this.db.select<LabelRow[]>(
      "SELECT id, name, color, position, group_id FROM labels WHERE name = ? COLLATE NOCASE",
      [normalizedName],
    );
    const row = rows[0];
    if (!row) throw new Error("新增标签后无法读取该记录");
    return mapLabel(row);
  }

  async update(id: number, patch: LabelUpdatePatch): Promise<Label> {
    assertPositiveInteger(id, "标签 ID");
    const existing = await this.get(id);
    if (!existing) throw new NotFoundError("标签不存在");

    const sets: string[] = [];
    const params: unknown[] = [];
    if (patch.name !== undefined) {
      sets.push("name = ?");
      params.push(validateLabelName(patch.name));
    }
    if (patch.color !== undefined) {
      sets.push("color = ?");
      params.push(validateLabelColor(patch.color));
    }
    if (patch.groupId !== undefined) {
      await this.assertGroupExists(patch.groupId);
      sets.push("group_id = ?");
      params.push(patch.groupId);
    }
    if (!sets.length) return existing;

    params.push(id);
    try {
      await this.db.execute(`UPDATE labels SET ${sets.join(", ")} WHERE id = ?`, params);
    } catch (error) {
      if (isUniqueConstraintError(error)) {
        throw new ConflictError("已存在同名标签");
      }
      throw error;
    }
    return (await this.get(id)) as Label;
  }

  async remove(id: number): Promise<void> {
    assertPositiveInteger(id, "标签 ID");
    const existing = await this.get(id);
    if (!existing) return;
    await this.db.execute(
      "DELETE FROM label_list_orders WHERE scope_type = 'label' AND scope_id = ?",
      [id],
    );
    await this.db.execute("DELETE FROM game_labels WHERE label_id = ?", [id]);
    await this.db.execute("DELETE FROM character_labels WHERE label_id = ?", [id]);
    await this.db.execute("DELETE FROM labels WHERE id = ?", [id]);
  }
}

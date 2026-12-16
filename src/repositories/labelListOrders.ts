import type { SqlExecutor } from "../db/executor";
import { ValidationError } from "../errors";
import type { LabelListEntityType, LabelListScopeType } from "../types/domain";
import { assertPositiveInteger, validateRequiredString } from "../utils/validation";

const SCOPE_TYPES: readonly LabelListScopeType[] = ["group", "label"];
const ENTITY_TYPES: readonly LabelListEntityType[] = ["game", "character"];

function validateScopeType(value: string): LabelListScopeType {
  if (!(SCOPE_TYPES as readonly string[]).includes(value)) {
    throw new ValidationError("列表排序范围无效");
  }
  return value as LabelListScopeType;
}

function validateEntityType(value: string): LabelListEntityType {
  if (!(ENTITY_TYPES as readonly string[]).includes(value)) {
    throw new ValidationError("列表排序实体类型无效");
  }
  return value as LabelListEntityType;
}

export class LabelListOrdersRepository {
  constructor(
    private readonly db: SqlExecutor,
    private readonly now: () => string = () => new Date().toISOString(),
  ) {}

  async getOrder(
    scopeType: LabelListScopeType,
    scopeId: number,
    entityType: LabelListEntityType,
  ): Promise<string[]> {
    const normalizedScopeType = validateScopeType(scopeType);
    const normalizedScopeId = assertPositiveInteger(scopeId, "列表排序范围 ID");
    const normalizedEntityType = validateEntityType(entityType);
    const rows = await this.db.select<Array<{ entity_id: string }>>(
      `SELECT entity_id FROM label_list_orders
       WHERE scope_type = ? AND scope_id = ? AND entity_type = ?
       ORDER BY position ASC`,
      [normalizedScopeType, normalizedScopeId, normalizedEntityType],
    );
    return rows.map((row) => row.entity_id);
  }

  async saveOrder(
    scopeType: LabelListScopeType,
    scopeId: number,
    entityType: LabelListEntityType,
    entityIds: readonly string[],
  ): Promise<void> {
    const normalizedScopeType = validateScopeType(scopeType);
    const normalizedScopeId = assertPositiveInteger(scopeId, "列表排序范围 ID");
    const normalizedEntityType = validateEntityType(entityType);
    if (!Array.isArray(entityIds)) {
      throw new ValidationError("列表排序 ID 格式无效");
    }
    const uniqueIds = [...new Set(entityIds)].map((id) =>
      validateRequiredString(id, "列表排序实体 ID", 300),
    );
    await this.db.execute(
      `DELETE FROM label_list_orders
       WHERE scope_type = ? AND scope_id = ? AND entity_type = ?`,
      [normalizedScopeType, normalizedScopeId, normalizedEntityType],
    );
    const timestamp = this.now();
    for (const [position, entityId] of uniqueIds.entries()) {
      await this.db.execute(
        `INSERT INTO label_list_orders
          (scope_type, scope_id, entity_type, entity_id, position, updated_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [
          normalizedScopeType,
          normalizedScopeId,
          normalizedEntityType,
          entityId,
          position,
          timestamp,
        ],
      );
    }
  }

  async clearOrder(
    scopeType: LabelListScopeType,
    scopeId: number,
    entityType: LabelListEntityType,
  ): Promise<void> {
    const normalizedScopeType = validateScopeType(scopeType);
    const normalizedScopeId = assertPositiveInteger(scopeId, "列表排序范围 ID");
    const normalizedEntityType = validateEntityType(entityType);
    await this.db.execute(
      `DELETE FROM label_list_orders
       WHERE scope_type = ? AND scope_id = ? AND entity_type = ?`,
      [normalizedScopeType, normalizedScopeId, normalizedEntityType],
    );
  }
}

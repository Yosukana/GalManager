import type { SqlExecutor } from "../db/executor";
import { ValidationError } from "../errors";

const SETTING_KEY_PATTERN = /^[A-Za-z0-9_.-]{1,100}$/;

function assertSettingKey(key: string): void {
  if (typeof key !== "string" || !SETTING_KEY_PATTERN.test(key)) {
    throw new ValidationError("设置项键名无效");
  }
}

interface SettingRow {
  key: string;
  value: string;
  updated_at: string;
}

export class SettingsRepository {
  constructor(
    private readonly db: SqlExecutor,
    private readonly now: () => string = () => new Date().toISOString(),
  ) {}

  async get(key: string): Promise<string | null> {
    assertSettingKey(key);
    const rows = await this.db.select<Array<Pick<SettingRow, "value">>>(
      "SELECT value FROM settings WHERE key = ?",
      [key],
    );
    return rows[0]?.value ?? null;
  }

  async set(key: string, value: string): Promise<void> {
    assertSettingKey(key);
    if (typeof value !== "string") {
      throw new ValidationError("设置项的值必须是字符串");
    }
    await this.db.execute(
      `INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
      [key, value, this.now()],
    );
  }

  async remove(key: string): Promise<void> {
    assertSettingKey(key);
    await this.db.execute("DELETE FROM settings WHERE key = ?", [key]);
  }

  async all(): Promise<Record<string, string>> {
    const rows = await this.db.select<SettingRow[]>(
      "SELECT key, value, updated_at FROM settings ORDER BY key ASC",
    );
    const result: Record<string, string> = {};
    for (const row of rows) result[row.key] = row.value;
    return result;
  }
}

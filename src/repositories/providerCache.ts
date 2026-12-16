import type { SqlExecutor } from "../db/executor";
import { validateOptionalString, validateRequiredString } from "../utils/validation";

export interface ProviderCacheEntry {
  provider: string;
  kind: string;
  cacheKey: string;
  payload: string;
  fetchedAt: string;
  expiresAt: string | null;
}

interface ProviderCacheRow {
  provider: string;
  kind: string;
  cache_key: string;
  payload: string;
  fetched_at: string;
  expires_at: string | null;
}

function mapEntry(row: ProviderCacheRow): ProviderCacheEntry {
  return {
    provider: row.provider,
    kind: row.kind,
    cacheKey: row.cache_key,
    payload: row.payload,
    fetchedAt: row.fetched_at,
    expiresAt: row.expires_at,
  };
}

function validateKeyPart(value: string, label: string): string {
  return validateRequiredString(value, label, 200);
}

export class ProviderCacheRepository {
  constructor(private readonly db: SqlExecutor) {}

  async get(
    provider: string,
    kind: string,
    cacheKey: string,
  ): Promise<ProviderCacheEntry | null> {
    const rows = await this.db.select<ProviderCacheRow[]>(
      `SELECT provider, kind, cache_key, payload, fetched_at, expires_at
       FROM provider_cache
       WHERE provider = ? AND kind = ? AND cache_key = ?`,
      [
        validateKeyPart(provider, "缓存来源"),
        validateKeyPart(kind, "缓存类型"),
        validateKeyPart(cacheKey, "缓存键"),
      ],
    );
    return rows[0] ? mapEntry(rows[0]) : null;
  }

  async set(entry: ProviderCacheEntry): Promise<void> {
    const provider = validateKeyPart(entry.provider, "缓存来源");
    const kind = validateKeyPart(entry.kind, "缓存类型");
    const cacheKey = validateKeyPart(entry.cacheKey, "缓存键");
    const payload = validateRequiredString(entry.payload, "缓存内容", 10_000_000);
    const fetchedAt = validateRequiredString(entry.fetchedAt, "缓存抓取时间", 100);
    const expiresAt = validateOptionalString(entry.expiresAt, "缓存过期时间", 100);

    await this.db.execute(
      `INSERT INTO provider_cache
         (provider, kind, cache_key, payload, fetched_at, expires_at)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(provider, kind, cache_key) DO UPDATE SET
         payload = excluded.payload,
         fetched_at = excluded.fetched_at,
         expires_at = excluded.expires_at`,
      [provider, kind, cacheKey, payload, fetchedAt, expiresAt],
    );
  }

  async remove(provider: string, kind: string, cacheKey: string): Promise<void> {
    await this.db.execute(
      "DELETE FROM provider_cache WHERE provider = ? AND kind = ? AND cache_key = ?",
      [
        validateKeyPart(provider, "缓存来源"),
        validateKeyPart(kind, "缓存类型"),
        validateKeyPart(cacheKey, "缓存键"),
      ],
    );
  }
}

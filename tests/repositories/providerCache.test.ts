import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ProviderCacheRepository } from "../../src/repositories/providerCache";
import {
  createMigratedDatabase,
  type TestDatabase,
} from "../helpers/testDatabase";

describe("ProviderCacheRepository", () => {
  let database: TestDatabase;
  let cache: ProviderCacheRepository;

  beforeEach(async () => {
    database = await createMigratedDatabase();
    cache = new ProviderCacheRepository(database.executor);
  });

  afterEach(() => {
    database.cleanup();
  });

  it("stores, updates and removes cache entries by provider, kind and key", async () => {
    await cache.set({
      provider: "vndb",
      kind: "vn",
      cacheKey: "v9001",
      payload: '{"id":"v9001"}',
      fetchedAt: "2026-01-01T00:00:00.000Z",
      expiresAt: "2026-01-02T00:00:00.000Z",
    });
    await cache.set({
      provider: "vndb",
      kind: "vn",
      cacheKey: "v9001",
      payload: '{"id":"v9001","title":"updated"}',
      fetchedAt: "2026-01-01T01:00:00.000Z",
      expiresAt: null,
    });

    const entry = await cache.get("vndb", "vn", "v9001");
    expect(entry).toMatchObject({
      provider: "vndb",
      kind: "vn",
      cacheKey: "v9001",
      expiresAt: null,
      fetchedAt: "2026-01-01T01:00:00.000Z",
    });
    expect(entry?.payload).toContain("updated");

    await cache.remove("vndb", "vn", "v9001");
    await expect(cache.get("vndb", "vn", "v9001")).resolves.toBeNull();
  });
});

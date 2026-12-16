import { describe, expect, it } from "vitest";
import {
  getSchemaVersion,
  LATEST_SCHEMA_VERSION,
  MIGRATIONS,
  migrateToLatest,
  validateMigrations,
} from "../../src/db/migrations";
import { createTestDatabase } from "../helpers/testDatabase";

const EXPECTED_TABLES = [
  "character_aliases",
  "character_appearances",
  "character_labels",
  "character_links",
  "characters",
  "external_links",
  "game_covers",
  "game_labels",
  "game_titles",
  "games",
  "images",
  "label_groups",
  "label_list_orders",
  "labels",
  "legacy_imports",
  "legacy_records",
  "library_roots",
  "provider_cache",
  "settings",
];

describe("database migrations", () => {
  it("applies the latest schema to an empty database", async () => {
    const database = await createTestDatabase();
    try {
      expect(await getSchemaVersion(database.executor)).toBe(0);
      expect(await migrateToLatest(database.executor)).toBe(LATEST_SCHEMA_VERSION);
      expect(await getSchemaVersion(database.executor)).toBe(LATEST_SCHEMA_VERSION);

      const rows = await database.executor.select<Array<{ name: string }>>(
        "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name",
      );
      expect(rows.map((row) => row.name)).toEqual(EXPECTED_TABLES);
    } finally {
      database.cleanup();
    }
  });

  it("is idempotent when run twice", async () => {
    const database = await createTestDatabase();
    try {
      await migrateToLatest(database.executor);
      await migrateToLatest(database.executor);
      expect(await getSchemaVersion(database.executor)).toBe(LATEST_SCHEMA_VERSION);
    } finally {
      database.cleanup();
    }
  });

  it("refuses to open a database newer than the application", async () => {
    const database = await createTestDatabase();
    try {
      await migrateToLatest(database.executor);
      await database.executor.execute("PRAGMA user_version = 99");
      await expect(migrateToLatest(database.executor)).rejects.toThrow(
        `数据库版本 99 高于当前应用支持的版本 ${LATEST_SCHEMA_VERSION}`,
      );
    } finally {
      database.cleanup();
    }
  });

  it("upgrades a v1 database to the latest schema", async () => {
    const database = await createTestDatabase();
    try {
      await migrateToLatest(database.executor, MIGRATIONS.slice(0, 1));
      expect(await getSchemaVersion(database.executor)).toBe(1);
      await migrateToLatest(database.executor);
      expect(await getSchemaVersion(database.executor)).toBe(LATEST_SCHEMA_VERSION);
      const rows = await database.executor.select<Array<{ name: string }>>(
        "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'game_covers'",
      );
      expect(rows).toEqual([{ name: "game_covers" }]);
    } finally {
      database.cleanup();
    }
  });

  it("upgrades character appearances when applying the character migration", async () => {
    const database = await createTestDatabase();
    try {
      await migrateToLatest(database.executor, MIGRATIONS.slice(0, 2));
      await database.executor.execute(
        "INSERT INTO games (id, directory_path, display_title, added_at, updated_at) VALUES ('game_old', 'E:\\\\Old', 'Old Game', '2026-01-01', '2026-01-01')",
      );
      await database.executor.execute(
        "INSERT INTO characters (id, name, created_at, updated_at) VALUES ('character_c1', 'Old Character', '2026-01-01', '2026-01-01')",
      );
      await database.executor.execute(
        "INSERT INTO character_appearances (character_id, game_id, role, spoiler) VALUES ('character_c1', 'game_old', 'main', 1)",
      );
      await migrateToLatest(database.executor);
      const rows = await database.executor.select<
        Array<{ character_id: string; game_id: string; role: string; spoiler: number; voice_actors_json: string }>
      >("SELECT * FROM character_appearances");
      expect(rows).toEqual([
        {
          character_id: "character_c1",
          game_id: "game_old",
          role: "main",
          spoiler: 1,
          voice_actors_json: "[]",
        },
      ]);
    } finally {
      database.cleanup();
    }
  });

  it("drops legacy wiki descriptions and traits while adding label tables", async () => {
    const database = await createTestDatabase();
    try {
      await migrateToLatest(database.executor, MIGRATIONS.slice(0, 3));
      await database.executor.execute(
        "INSERT INTO characters (id, name, description, created_at, updated_at) VALUES ('character_c1', 'Legacy', 'Old description', '2026-01-01', '2026-01-01')",
      );
      await database.executor.execute(
        "INSERT INTO character_traits (character_id, trait_id, name) VALUES ('character_c1', 'i1', 'Long Hair')",
      );
      await database.executor.execute(
        "INSERT INTO provider_cache (provider, kind, cache_key, payload, fetched_at) VALUES ('vndb', 'vn', 'v1', '{\"description\":\"old\",\"tags\":[]}', '2026-01-01')",
      );
      await database.executor.execute(
        "INSERT INTO provider_cache (provider, kind, cache_key, payload, fetched_at) VALUES ('vndb', 'vn_characters', 'v1', '[]', '2026-01-01')",
      );
      await database.executor.execute(
        "INSERT INTO provider_cache (provider, kind, cache_key, payload, fetched_at) VALUES ('vndb', 'ulist_labels', 'u1', '[]', '2026-01-01')",
      );

      await migrateToLatest(database.executor);
      const tables = await database.executor.select<Array<{ name: string }>>(
        "SELECT name FROM sqlite_master WHERE type = 'table' AND name IN ('character_traits', 'character_labels', 'label_groups') ORDER BY name",
      );
      expect(tables.map((row) => row.name)).toEqual([
        "character_labels",
        "label_groups",
      ]);
      const columns = await database.executor.select<Array<{ name: string }>>(
        "PRAGMA table_info(characters)",
      );
      expect(columns.map((row) => row.name)).not.toContain("description");
      const labelColumns = await database.executor.select<Array<{ name: string }>>(
        "PRAGMA table_info(labels)",
      );
      expect(labelColumns.map((row) => row.name)).not.toContain("vndb_label_id");
      const cache = await database.executor.select<Array<{ kind: string }>>(
        "SELECT kind FROM provider_cache ORDER BY kind",
      );
      expect(cache).toEqual([]);
      const characters = await database.executor.select<Array<{ id: string }>>(
        "SELECT id FROM characters",
      );
      expect(characters).toEqual([{ id: "character_c1" }]);
    } finally {
      database.cleanup();
    }
  });

  it("removes VNDB custom label mapping in v5 while keeping local labels", async () => {
    const database = await createTestDatabase();
    try {
      await migrateToLatest(database.executor, MIGRATIONS.slice(0, 4));
      await database.executor.execute(
        "INSERT INTO label_groups (name, position, created_at, updated_at) VALUES ('分类', 0, '2026-01-01', '2026-01-01')",
      );
      await database.executor.execute(
        "INSERT INTO labels (name, color, position, group_id, vndb_label_id) VALUES ('示例标签', '#7c3aed', 0, 1, 10)",
      );
      await database.executor.execute(
        "INSERT INTO provider_cache (provider, kind, cache_key, payload, fetched_at) VALUES ('vndb', 'ulist_labels', 'u1', '[]', '2026-01-01')",
      );

      await migrateToLatest(database.executor);
      const labels = await database.executor.select<
        Array<{ name: string; group_id: number | null }>
      >("SELECT name, group_id FROM labels");
      expect(labels).toEqual([{ name: "示例标签", group_id: 1 }]);
      const labelColumns = await database.executor.select<Array<{ name: string }>>(
        "PRAGMA table_info(labels)",
      );
      expect(labelColumns.map((row) => row.name)).not.toContain("vndb_label_id");
      const cache = await database.executor.select<Array<{ kind: string }>>(
        "SELECT kind FROM provider_cache",
      );
      expect(cache).toEqual([]);
    } finally {
      database.cleanup();
    }
  });

  it("adds character notes and label list ordering in v6", async () => {
    const database = await createTestDatabase();
    try {
      await migrateToLatest(database.executor, MIGRATIONS.slice(0, 5));
      await database.executor.execute(
        "INSERT INTO characters (id, name, created_at, updated_at) VALUES ('character_c1', 'Old Character', '2026-01-01', '2026-01-01')",
      );
      await migrateToLatest(database.executor);
      const columns = await database.executor.select<Array<{ name: string }>>(
        "PRAGMA table_info(characters)",
      );
      expect(columns.map((row) => row.name)).toContain("notes");
      const characters = await database.executor.select<
        Array<{ id: string; notes: string | null }>
      >("SELECT id, notes FROM characters");
      expect(characters).toEqual([{ id: "character_c1", notes: null }]);
      const orders = await database.executor.select<Array<{ name: string }>>(
        "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'label_list_orders'",
      );
      expect(orders).toEqual([{ name: "label_list_orders" }]);
    } finally {
      database.cleanup();
    }
  });

  it("adds VNDB metadata and marks custom display titles in v7", async () => {
    const database = await createTestDatabase();
    try {
      await migrateToLatest(database.executor, MIGRATIONS.slice(0, 6));
      for (const [id, title] of [
        ["game_auto", "Auto Title"],
        ["game_custom", "Custom Title"],
        ["game_manual", "Manual Title"],
      ]) {
        await database.executor.execute(
          `INSERT INTO games (id, directory_path, display_title, added_at, updated_at) VALUES ('${id}', 'E:\\\\${id}', '${title}', '2026-01-01', '2026-01-01')`,
        );
      }
      await database.executor.execute(
        "INSERT INTO game_titles (game_id, kind, language, title) VALUES ('game_auto', 'folder', 'ja', 'Auto Title'), ('game_custom', 'folder', 'ja', 'Original Folder')",
      );

      await migrateToLatest(database.executor);
      const games = await database.executor.select<
        Array<{
          id: string;
          display_title_custom: number;
          vndb_average: number | null;
          vndb_title_original: string | null;
          vndb_title_zh_hans: string | null;
          vndb_title_en: string | null;
        }>
      >(
        "SELECT id, display_title_custom, vndb_average, vndb_title_original, vndb_title_zh_hans, vndb_title_en FROM games ORDER BY id",
      );
      expect(games).toEqual([
        {
          id: "game_auto",
          display_title_custom: 0,
          vndb_average: null,
          vndb_title_original: null,
          vndb_title_zh_hans: null,
          vndb_title_en: null,
        },
        {
          id: "game_custom",
          display_title_custom: 1,
          vndb_average: null,
          vndb_title_original: null,
          vndb_title_zh_hans: null,
          vndb_title_en: null,
        },
        {
          id: "game_manual",
          display_title_custom: 1,
          vndb_average: null,
          vndb_title_original: null,
          vndb_title_zh_hans: null,
          vndb_title_en: null,
        },
      ]);
    } finally {
      database.cleanup();
    }
  });

  it("rejects malformed migration lists before running SQL", () => {
    expect(() =>
      validateMigrations([
        { version: 2, name: "gap", statements: ["SELECT 1"] },
      ]),
    ).toThrow(/应为 1/);
    expect(() =>
      validateMigrations([{ version: 1, name: "  ", statements: ["SELECT 1"] }]),
    ).toThrow(/缺少名称/);
    expect(() =>
      validateMigrations([{ version: 1, name: "empty", statements: ["  "] }]),
    ).toThrow(/SQL 语句为空/);
    expect(() => validateMigrations([])).not.toThrow();
  });
});

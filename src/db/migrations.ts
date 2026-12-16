import type { SqlExecutor } from "./executor";

export interface Migration {
  readonly version: number;
  readonly name: string;
  readonly statements: readonly string[];
}

/**
 * SQLite DDL for schema v1. Every statement is executed separately because
 * the sqlx-backed Tauri sql plugin runs one statement per `execute` call.
 */
export const INITIAL_SCHEMA: readonly string[] = [
  `CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS library_roots (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    path TEXT NOT NULL COLLATE NOCASE UNIQUE,
    added_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS games (
    id TEXT PRIMARY KEY,
    directory_path TEXT NOT NULL COLLATE NOCASE UNIQUE,
    exe_path TEXT,
    working_dir TEXT,
    launch_args TEXT,
    display_title TEXT NOT NULL,
    status INTEGER NOT NULL DEFAULT 0 CHECK (status BETWEEN 0 AND 5),
    vote INTEGER CHECK (vote IS NULL OR (vote BETWEEN 0 AND 100)),
    start_date TEXT,
    finish_date TEXT,
    played_minutes INTEGER CHECK (played_minutes IS NULL OR played_minutes >= 0),
    notes TEXT,
    rating_vndb REAL,
    rating_bangumi REAL,
    added_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    last_played_at TEXT
  )`,
  `CREATE INDEX IF NOT EXISTS idx_games_status ON games(status)`,
  `CREATE TABLE IF NOT EXISTS game_titles (
    game_id TEXT NOT NULL REFERENCES games(id) ON DELETE CASCADE,
    kind TEXT NOT NULL CHECK (kind IN ('original','romaji','zh','alias','folder')),
    language TEXT NOT NULL DEFAULT '',
    title TEXT NOT NULL,
    PRIMARY KEY (game_id, kind, language, title)
  )`,
  `CREATE INDEX IF NOT EXISTS idx_game_titles_title ON game_titles(title)`,
  `CREATE TABLE IF NOT EXISTS labels (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL COLLATE NOCASE UNIQUE,
    color TEXT CHECK (color IS NULL OR (color GLOB '#[0-9A-Fa-f][0-9A-Fa-f][0-9A-Fa-f][0-9A-Fa-f][0-9A-Fa-f][0-9A-Fa-f]')),
    position INTEGER NOT NULL DEFAULT 0
  )`,
  `CREATE TABLE IF NOT EXISTS game_labels (
    game_id TEXT NOT NULL REFERENCES games(id) ON DELETE CASCADE,
    label_id INTEGER NOT NULL REFERENCES labels(id) ON DELETE CASCADE,
    PRIMARY KEY (game_id, label_id)
  )`,
  `CREATE INDEX IF NOT EXISTS idx_game_labels_label ON game_labels(label_id)`,
  `CREATE TABLE IF NOT EXISTS external_links (
    game_id TEXT NOT NULL REFERENCES games(id) ON DELETE CASCADE,
    provider TEXT NOT NULL CHECK (provider IN ('vndb','bangumi')),
    external_id TEXT NOT NULL,
    matched_title TEXT,
    url TEXT,
    linked_at TEXT NOT NULL,
    PRIMARY KEY (game_id, provider),
    UNIQUE (provider, external_id)
  )`,
  `CREATE TABLE IF NOT EXISTS provider_cache (
    provider TEXT NOT NULL,
    kind TEXT NOT NULL,
    cache_key TEXT NOT NULL,
    payload TEXT NOT NULL,
    fetched_at TEXT NOT NULL,
    expires_at TEXT,
    PRIMARY KEY (provider, kind, cache_key)
  )`,
  `CREATE TABLE IF NOT EXISTS characters (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    original_name TEXT,
    description TEXT,
    image_url TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS character_links (
    character_id TEXT NOT NULL REFERENCES characters(id) ON DELETE CASCADE,
    provider TEXT NOT NULL CHECK (provider IN ('vndb','bangumi')),
    external_id TEXT NOT NULL,
    linked_at TEXT NOT NULL,
    PRIMARY KEY (character_id, provider),
    UNIQUE (provider, external_id)
  )`,
  `CREATE TABLE IF NOT EXISTS character_appearances (
    character_id TEXT NOT NULL REFERENCES characters(id) ON DELETE CASCADE,
    game_id TEXT NOT NULL REFERENCES games(id) ON DELETE CASCADE,
    role TEXT,
    spoiler INTEGER NOT NULL DEFAULT 0 CHECK (spoiler IN (0, 1)),
    PRIMARY KEY (character_id, game_id)
  )`,
  `CREATE INDEX IF NOT EXISTS idx_character_appearances_game ON character_appearances(game_id)`,
  `CREATE TABLE IF NOT EXISTS images (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    owner_type TEXT NOT NULL,
    owner_id TEXT NOT NULL,
    kind TEXT NOT NULL,
    provider TEXT,
    external_id TEXT,
    sha256 TEXT NOT NULL,
    local_path TEXT NOT NULL,
    width INTEGER,
    height INTEGER,
    fetched_at TEXT NOT NULL,
    UNIQUE (provider, external_id, kind, sha256)
  )`,
  `CREATE TABLE IF NOT EXISTS legacy_imports (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    source_file TEXT NOT NULL,
    imported_at TEXT NOT NULL,
    records_imported INTEGER NOT NULL DEFAULT 0,
    records_skipped INTEGER NOT NULL DEFAULT 0,
    conflicts INTEGER NOT NULL DEFAULT 0,
    notes TEXT
  )`,
  `CREATE TABLE IF NOT EXISTS legacy_records (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    import_id INTEGER NOT NULL REFERENCES legacy_imports(id) ON DELETE CASCADE,
    record_type TEXT NOT NULL,
    record_key TEXT NOT NULL,
    raw_json TEXT NOT NULL,
    imported_at TEXT NOT NULL
  )`,
];

export const GAME_COVERS_SCHEMA: readonly string[] = [
  `CREATE TABLE IF NOT EXISTS game_covers (
    game_id TEXT PRIMARY KEY REFERENCES games(id) ON DELETE CASCADE,
    source TEXT NOT NULL CHECK (source IN ('vndb','custom')),
    url TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
];

export const CHARACTER_SCHEMA: readonly string[] = [
  `ALTER TABLE characters ADD COLUMN sex_apparent TEXT`,
  `ALTER TABLE characters ADD COLUMN sex_real TEXT`,
  `ALTER TABLE characters ADD COLUMN gender_apparent TEXT`,
  `ALTER TABLE characters ADD COLUMN gender_real TEXT`,
  `ALTER TABLE characters ADD COLUMN blood_type TEXT`,
  `ALTER TABLE characters ADD COLUMN birthday_month INTEGER`,
  `ALTER TABLE characters ADD COLUMN birthday_day INTEGER`,
  `ALTER TABLE characters ADD COLUMN age INTEGER`,
  `ALTER TABLE characters ADD COLUMN height_cm INTEGER`,
  `ALTER TABLE characters ADD COLUMN weight_kg INTEGER`,
  `ALTER TABLE characters ADD COLUMN bust_cm INTEGER`,
  `ALTER TABLE characters ADD COLUMN waist_cm INTEGER`,
  `ALTER TABLE characters ADD COLUMN hips_cm INTEGER`,
  `ALTER TABLE characters ADD COLUMN cup_size TEXT`,
  `CREATE TABLE IF NOT EXISTS character_aliases (
    character_id TEXT NOT NULL REFERENCES characters(id) ON DELETE CASCADE,
    alias TEXT NOT NULL,
    position INTEGER NOT NULL,
    PRIMARY KEY (character_id, alias)
  )`,
  `CREATE TABLE IF NOT EXISTS character_traits (
    character_id TEXT NOT NULL REFERENCES characters(id) ON DELETE CASCADE,
    trait_id TEXT NOT NULL,
    name TEXT NOT NULL,
    group_name TEXT,
    spoiler INTEGER NOT NULL DEFAULT 0 CHECK (spoiler BETWEEN 0 AND 2),
    lie INTEGER NOT NULL DEFAULT 0 CHECK (lie IN (0, 1)),
    PRIMARY KEY (character_id, trait_id)
  )`,
  `CREATE TABLE character_appearances_v3 (
    character_id TEXT NOT NULL REFERENCES characters(id) ON DELETE CASCADE,
    game_id TEXT NOT NULL REFERENCES games(id) ON DELETE CASCADE,
    role TEXT NOT NULL CHECK (role IN ('main', 'primary')),
    spoiler INTEGER NOT NULL DEFAULT 0 CHECK (spoiler BETWEEN 0 AND 2),
    voice_actors_json TEXT NOT NULL DEFAULT '[]',
    PRIMARY KEY (character_id, game_id)
  )`,
  `INSERT INTO character_appearances_v3 (character_id, game_id, role, spoiler)
   SELECT character_id, game_id, COALESCE(role, 'primary'), spoiler
   FROM character_appearances
   WHERE role IS NULL OR role IN ('main', 'primary')`,
  `DROP TABLE character_appearances`,
  `ALTER TABLE character_appearances_v3 RENAME TO character_appearances`,
  `CREATE INDEX IF NOT EXISTS idx_character_appearances_game ON character_appearances(game_id)`,
];

export const LABEL_GROUPS_SCHEMA: readonly string[] = [
  `CREATE TABLE IF NOT EXISTS label_groups (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL COLLATE NOCASE UNIQUE,
    position INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `ALTER TABLE labels ADD COLUMN group_id INTEGER REFERENCES label_groups(id) ON DELETE SET NULL`,
  `ALTER TABLE labels ADD COLUMN vndb_label_id INTEGER`,
  `CREATE UNIQUE INDEX IF NOT EXISTS idx_labels_vndb_label_id ON labels(vndb_label_id) WHERE vndb_label_id IS NOT NULL`,
  `CREATE TABLE IF NOT EXISTS character_labels (
    character_id TEXT NOT NULL REFERENCES characters(id) ON DELETE CASCADE,
    label_id INTEGER NOT NULL REFERENCES labels(id) ON DELETE CASCADE,
    PRIMARY KEY (character_id, label_id)
  )`,
  `CREATE INDEX IF NOT EXISTS idx_character_labels_label ON character_labels(label_id)`,
  `DROP TABLE IF EXISTS character_traits`,
  `ALTER TABLE characters DROP COLUMN description`,
  `DELETE FROM provider_cache WHERE provider = 'vndb' AND kind IN ('vn', 'vn_characters')`,
];

export const LOCAL_LABELS_SCHEMA: readonly string[] = [
  `DROP INDEX IF EXISTS idx_labels_vndb_label_id`,
  `ALTER TABLE labels DROP COLUMN vndb_label_id`,
  `DELETE FROM provider_cache WHERE provider = 'vndb' AND kind = 'ulist_labels'`,
];

export const LABEL_BROWSER_SCHEMA: readonly string[] = [
  `ALTER TABLE characters ADD COLUMN notes TEXT`,
  `CREATE TABLE IF NOT EXISTS label_list_orders (
    scope_type TEXT NOT NULL CHECK (scope_type IN ('group', 'label')),
    scope_id INTEGER NOT NULL,
    entity_type TEXT NOT NULL CHECK (entity_type IN ('game', 'character')),
    entity_id TEXT NOT NULL,
    position INTEGER NOT NULL,
    updated_at TEXT NOT NULL,
    PRIMARY KEY (scope_type, scope_id, entity_type, entity_id)
  )`,
  `CREATE INDEX IF NOT EXISTS idx_label_list_orders_scope
    ON label_list_orders(scope_type, scope_id, entity_type, position)`,
];

export const VNDB_METADATA_AND_PREFERENCES_SCHEMA: readonly string[] = [
  `ALTER TABLE games ADD COLUMN vndb_average REAL`,
  `ALTER TABLE games ADD COLUMN vndb_title_original TEXT`,
  `ALTER TABLE games ADD COLUMN vndb_title_zh_hans TEXT`,
  `ALTER TABLE games ADD COLUMN vndb_title_en TEXT`,
  `ALTER TABLE games ADD COLUMN display_title_custom INTEGER NOT NULL DEFAULT 0`,
  `UPDATE games
   SET display_title_custom = 1
   WHERE EXISTS (
     SELECT 1 FROM game_titles t
     WHERE t.game_id = games.id AND t.kind = 'folder' AND t.title <> games.display_title
   )
   OR NOT EXISTS (
     SELECT 1 FROM game_titles t
     WHERE t.game_id = games.id AND t.kind = 'folder'
   )`,
];

export const MIGRATIONS: readonly Migration[] = [
  { version: 1, name: "initial schema", statements: INITIAL_SCHEMA },
  { version: 2, name: "game covers", statements: GAME_COVERS_SCHEMA },
  { version: 3, name: "character profiles", statements: CHARACTER_SCHEMA },
  { version: 4, name: "label groups and custom labels", statements: LABEL_GROUPS_SCHEMA },
  { version: 5, name: "local labels only", statements: LOCAL_LABELS_SCHEMA },
  { version: 6, name: "label browsing and character notes", statements: LABEL_BROWSER_SCHEMA },
  {
    version: 7,
    name: "VNDB metadata and display preferences",
    statements: VNDB_METADATA_AND_PREFERENCES_SCHEMA,
  },
];

export const LATEST_SCHEMA_VERSION = MIGRATIONS[MIGRATIONS.length - 1]?.version ?? 0;

/**
 * Validates that migration versions are contiguous from 1 and that every
 * statement is a non-empty string. A bad list must fail before any SQL runs.
 */
export function validateMigrations(migrations: readonly Migration[]): void {
  migrations.forEach((migration, index) => {
    if (migration.version !== index + 1) {
      throw new Error(
        `数据库迁移列表无效：第 ${index + 1} 个迁移的版本为 ${migration.version}，应为 ${index + 1}`,
      );
    }
    if (!migration.name.trim()) {
      throw new Error(`数据库迁移 ${migration.version} 缺少名称`);
    }
    if (!Array.isArray(migration.statements)) {
      throw new Error(`数据库迁移 ${migration.version} 缺少 SQL 语句`);
    }
    migration.statements.forEach((statement, statementIndex) => {
      if (typeof statement !== "string" || !statement.trim()) {
        throw new Error(
          `数据库迁移 ${migration.version} 的第 ${statementIndex + 1} 条 SQL 语句为空`,
        );
      }
    });
  });
}

export async function getSchemaVersion(db: SqlExecutor): Promise<number> {
  const rows = await db.select<Array<{ user_version: number }>>("PRAGMA user_version");
  const value = Number(rows[0]?.user_version ?? 0);
  if (!Number.isInteger(value) || value < 0) {
    throw new Error("无法读取数据库 schema 版本");
  }
  return value;
}

/**
 * Applies pending migrations one by one and records each version in
 * `PRAGMA user_version`. Never attempts to downgrade.
 */
export async function migrateToLatest(
  db: SqlExecutor,
  migrations: readonly Migration[] = MIGRATIONS,
): Promise<number> {
  validateMigrations(migrations);

  const latest = migrations[migrations.length - 1]?.version ?? 0;
  let current = await getSchemaVersion(db);

  if (current > latest) {
    throw new Error(
      `数据库版本 ${current} 高于当前应用支持的版本 ${latest}；请升级 GalManager 或从备份恢复。`,
    );
  }

  for (const migration of migrations) {
    if (migration.version <= current) continue;
    for (const statement of migration.statements) {
      await db.execute(statement);
    }
    await db.execute(`PRAGMA user_version = ${migration.version}`);
    current = migration.version;
  }

  return current;
}

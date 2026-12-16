import type { SqlExecutor } from "../db/executor";
import {
  ConflictError,
  isUniqueConstraintError,
  NotFoundError,
  ValidationError,
} from "../errors";
import {
  GAME_SORT_FIELDS,
  GAME_STATUSES,
  GAME_COVER_SOURCES,
  NAME_LANGUAGES,
  TITLE_KINDS,
  type Game,
  type GameCoverSource,
  type GameCreateInput,
  type GameDetail,
  type GameListPage,
  type GameListOptions,
  type GameSortField,
  type GameStatus,
  type GameTitle,
  type GameUpdatePatch,
  type Label,
  type NameLanguage,
  type PagedGameListOptions,
  type TitleInput,
  type TitleKind,
} from "../types/domain";
import {
  assertPositiveInteger,
  escapeLikePattern,
  normalizeWindowsPath,
  validateDateString,
  validateIsoDateTime,
  validateOptionalIntegerInRange,
  validateOptionalNumber,
  validateOptionalString,
  validateRequiredString,
} from "../utils/validation";
import { ExternalLinksRepository } from "./externalLinks";

const MAX_PLAYED_MINUTES = 1_000_000_000;

interface GameRow {
  id: string;
  directory_path: string;
  exe_path: string | null;
  working_dir: string | null;
  launch_args: string | null;
  display_title: string;
  status: number;
  vote: number | null;
  start_date: string | null;
  finish_date: string | null;
  played_minutes: number | null;
  notes: string | null;
  rating_vndb: number | null;
  vndb_average: number | null;
  vndb_title_original: string | null;
  vndb_title_zh_hans: string | null;
  vndb_title_en: string | null;
  display_title_custom: number;
  rating_bangumi: number | null;
  added_at: string;
  updated_at: string;
  last_played_at: string | null;
  cover_url: string | null;
  cover_source: string | null;
}

interface GameTitleRow {
  game_id: string;
  kind: string;
  language: string;
  title: string;
}

interface LabelRow {
  id: number;
  name: string;
  color: string | null;
  position: number;
  group_id: number | null;
}

interface NormalizedTitle {
  kind: TitleKind;
  language: string;
  title: string;
}

function mapGame(row: GameRow): Game {
  return {
    id: row.id,
    directoryPath: row.directory_path,
    exePath: row.exe_path,
    workingDir: row.working_dir,
    launchArgs: row.launch_args,
    displayTitle: row.display_title,
    status: row.status as GameStatus,
    vote: row.vote,
    startDate: row.start_date,
    finishDate: row.finish_date,
    playedMinutes: row.played_minutes,
    notes: row.notes,
    ratingVndb: row.rating_vndb,
    vndbAverage: row.vndb_average,
    vndbTitleOriginal: row.vndb_title_original,
    vndbTitleZhHans: row.vndb_title_zh_hans,
    vndbTitleEn: row.vndb_title_en,
    displayTitleCustom: row.display_title_custom === 1,
    ratingBangumi: row.rating_bangumi,
    addedAt: row.added_at,
    updatedAt: row.updated_at,
    lastPlayedAt: row.last_played_at,
    coverUrl: row.cover_url ?? null,
    coverSource:
      row.cover_source &&
      (GAME_COVER_SOURCES as readonly string[]).includes(row.cover_source)
        ? (row.cover_source as GameCoverSource)
        : null,
  };
}

function mapGameTitle(row: GameTitleRow): GameTitle {
  return {
    gameId: row.game_id,
    kind: row.kind as TitleKind,
    language: row.language,
    title: row.title,
  };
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

function validateStatus(value: GameStatus): GameStatus {
  if (!(GAME_STATUSES as readonly number[]).includes(value)) {
    throw new ValidationError("游戏状态必须是 0–5 之间的整数");
  }
  return value;
}

function validateDisplayTitle(value: string): string {
  return validateRequiredString(value, "游戏名称", 300);
}

function validateNameLanguage(value: NameLanguage | undefined): NameLanguage {
  const language = value ?? "original";
  if (!(NAME_LANGUAGES as readonly string[]).includes(language)) {
    throw new ValidationError("名称语言无效");
  }
  return language;
}

/**
 * The title a user sees in the library. An explicit local rename wins;
 * otherwise a VNDB title for the selected language is preferred.
 */
function effectiveTitleSql(language: NameLanguage): string {
  const localized =
    language === "zh-Hans"
      ? "NULLIF(g.vndb_title_zh_hans, '')"
      : language === "en"
        ? "NULLIF(g.vndb_title_en, '')"
        : "NULLIF(g.vndb_title_original, '')";
  return `(CASE WHEN g.display_title_custom = 1 THEN g.display_title ELSE COALESCE(${localized}, NULLIF(g.vndb_title_original, ''), g.display_title) END)`;
}

function validateDirectoryPath(value: string): string {
  return normalizeWindowsPath(value, "游戏目录");
}

function normalizeOptionalPath(
  value: string | null | undefined,
  label: string,
): string | null {
  if (value == null) return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  return normalizeWindowsPath(trimmed, label);
}

function normalizeTitles(titles: TitleInput[] | undefined): NormalizedTitle[] {
  if (titles == null) return [];
  if (!Array.isArray(titles)) {
    throw new ValidationError("游戏标题列表格式无效");
  }
  const seen = new Set<string>();
  const result: NormalizedTitle[] = [];
  for (const input of titles) {
    if (
      typeof input !== "object" ||
      input === null ||
      !(TITLE_KINDS as readonly string[]).includes(input.kind)
    ) {
      throw new ValidationError("游戏标题类型无效");
    }
    const title = validateRequiredString(input.title, "标题", 500);
    const language = validateOptionalString(input.language, "标题语言", 16) ?? "";
    const key = `${input.kind}\u0000${language}\u0000${title}`;
    if (seen.has(key)) continue;
    seen.add(key);
    result.push({ kind: input.kind, language, title });
  }
  return result;
}

function normalizeLabelIds(labelIds: number[] | undefined): number[] {
  if (labelIds == null) return [];
  if (!Array.isArray(labelIds)) {
    throw new ValidationError("标签列表格式无效");
  }
  const unique = new Set<number>();
  for (const id of labelIds) {
    unique.add(assertPositiveInteger(id, "标签 ID"));
  }
  return [...unique];
}

export class GamesRepository {
  constructor(
    private readonly db: SqlExecutor,
    private readonly now: () => string = () => new Date().toISOString(),
  ) {}

  private async assertLabelsExist(labelIds: number[]): Promise<void> {
    if (!labelIds.length) return;
    const placeholders = labelIds.map(() => "?").join(", ");
    const rows = await this.db.select<Array<{ id: number }>>(
      `SELECT id FROM labels WHERE id IN (${placeholders})`,
      labelIds,
    );
    const found = new Set(rows.map((row) => row.id));
    const missing = labelIds.filter((id) => !found.has(id));
    if (missing.length) {
      throw new ValidationError(`标签不存在：${missing.join(", ")}`);
    }
  }

  private async replaceTitles(
    gameId: string,
    titles: NormalizedTitle[],
  ): Promise<void> {
    await this.db.execute("DELETE FROM game_titles WHERE game_id = ?", [gameId]);
    for (const title of titles) {
      await this.db.execute(
        "INSERT INTO game_titles (game_id, kind, language, title) VALUES (?, ?, ?, ?)",
        [gameId, title.kind, title.language, title.title],
      );
    }
  }

  private async replaceLabels(gameId: string, labelIds: number[]): Promise<void> {
    await this.assertLabelsExist(labelIds);
    await this.db.execute("DELETE FROM game_labels WHERE game_id = ?", [gameId]);
    for (const labelId of labelIds) {
      await this.db.execute(
        "INSERT INTO game_labels (game_id, label_id) VALUES (?, ?)",
        [gameId, labelId],
      );
    }
  }

  async create(input: GameCreateInput): Promise<GameDetail> {
    const directoryPath = validateDirectoryPath(input.directoryPath);
    const displayTitle = validateDisplayTitle(input.displayTitle);
    const exePath = normalizeOptionalPath(input.exePath, "可执行文件");
    const workingDir = normalizeOptionalPath(input.workingDir, "工作目录");
    const launchArgs = validateOptionalString(input.launchArgs, "启动参数", 2000);
    const status = validateStatus(input.status ?? 0);
    const vote = validateOptionalIntegerInRange(input.vote, 0, 100, "评分");
    const startDate = validateDateString(input.startDate, "开始日期");
    const finishDate = validateDateString(input.finishDate, "通关日期");
    const playedMinutes = validateOptionalIntegerInRange(
      input.playedMinutes,
      0,
      MAX_PLAYED_MINUTES,
      "游玩时长",
    );
    const notes = validateOptionalString(input.notes, "备注", 100_000);
    const ratingVndb = validateOptionalNumber(input.ratingVndb, "VNDB 评分");
    const vndbAverage = validateOptionalNumber(input.vndbAverage, "VNDB 平均评分");
    const vndbTitleOriginal = validateOptionalString(
      input.vndbTitleOriginal,
      "VNDB 原始标题",
      500,
    );
    const vndbTitleZhHans = validateOptionalString(
      input.vndbTitleZhHans,
      "VNDB 简体中文标题",
      500,
    );
    const vndbTitleEn = validateOptionalString(
      input.vndbTitleEn,
      "VNDB 英文标题",
      500,
    );
    const displayTitleCustom = input.displayTitleCustom ? 1 : 0;
    const ratingBangumi = validateOptionalNumber(
      input.ratingBangumi,
      "Bangumi 评分",
    );
    const titles = normalizeTitles(input.titles);
    const labelIds = normalizeLabelIds(input.labelIds);
    await this.assertLabelsExist(labelIds);

    const id = `game_${crypto.randomUUID()}`;
    const timestamp = this.now();
    try {
      await this.db.execute(
        `INSERT INTO games
           (id, directory_path, exe_path, working_dir, launch_args, display_title,
            status, vote, start_date, finish_date, played_minutes, notes,
            rating_vndb, vndb_average, vndb_title_original, vndb_title_zh_hans,
            vndb_title_en, display_title_custom, rating_bangumi, added_at,
            updated_at, last_played_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)`,
        [
          id,
          directoryPath,
          exePath,
          workingDir,
          launchArgs,
          displayTitle,
          status,
          vote,
          startDate,
          finishDate,
          playedMinutes,
          notes,
          ratingVndb,
          vndbAverage,
          vndbTitleOriginal,
          vndbTitleZhHans,
          vndbTitleEn,
          displayTitleCustom,
          ratingBangumi,
          timestamp,
          timestamp,
        ],
      );
    } catch (error) {
      if (isUniqueConstraintError(error)) {
        throw new ConflictError("该游戏目录已存在于库中");
      }
      throw error;
    }

    try {
      await this.replaceTitles(id, titles);
      await this.replaceLabels(id, labelIds);
    } catch (error) {
      await this.remove(id).catch(() => undefined);
      throw error;
    }

    const created = await this.get(id);
    if (!created) throw new Error("创建游戏后无法读取该记录");
    return created;
  }

  async update(id: string, patch: GameUpdatePatch): Promise<GameDetail> {
    const existing = await this.get(id);
    if (!existing) throw new NotFoundError("游戏不存在");

    const sets: string[] = [];
    const params: unknown[] = [];
    const set = (column: string, value: unknown): void => {
      sets.push(`${column} = ?`);
      params.push(value);
    };

    if (patch.directoryPath !== undefined) {
      set("directory_path", validateDirectoryPath(patch.directoryPath));
    }
    if (patch.displayTitle !== undefined) {
      set("display_title", validateDisplayTitle(patch.displayTitle));
      if (patch.displayTitleCustom === undefined) set("display_title_custom", 1);
    }
    if (patch.displayTitleCustom !== undefined) {
      set("display_title_custom", patch.displayTitleCustom ? 1 : 0);
    }
    if (patch.exePath !== undefined) {
      set("exe_path", normalizeOptionalPath(patch.exePath, "可执行文件"));
    }
    if (patch.workingDir !== undefined) {
      set("working_dir", normalizeOptionalPath(patch.workingDir, "工作目录"));
    }
    if (patch.launchArgs !== undefined) {
      set("launch_args", validateOptionalString(patch.launchArgs, "启动参数", 2000));
    }
    if (patch.status !== undefined) {
      set("status", validateStatus(patch.status));
    }
    if (patch.vote !== undefined) {
      set("vote", validateOptionalIntegerInRange(patch.vote, 0, 100, "评分"));
    }
    if (patch.startDate !== undefined) {
      set("start_date", validateDateString(patch.startDate, "开始日期"));
    }
    if (patch.finishDate !== undefined) {
      set("finish_date", validateDateString(patch.finishDate, "通关日期"));
    }
    if (patch.playedMinutes !== undefined) {
      set(
        "played_minutes",
        validateOptionalIntegerInRange(
          patch.playedMinutes,
          0,
          MAX_PLAYED_MINUTES,
          "游玩时长",
        ),
      );
    }
    if (patch.notes !== undefined) {
      set("notes", validateOptionalString(patch.notes, "备注", 100_000));
    }
    if (patch.ratingVndb !== undefined) {
      set("rating_vndb", validateOptionalNumber(patch.ratingVndb, "VNDB 评分"));
    }
    if (patch.vndbAverage !== undefined) {
      set(
        "vndb_average",
        validateOptionalNumber(patch.vndbAverage, "VNDB 平均评分"),
      );
    }
    if (patch.vndbTitleOriginal !== undefined) {
      set(
        "vndb_title_original",
        validateOptionalString(patch.vndbTitleOriginal, "VNDB 原始标题", 500),
      );
    }
    if (patch.vndbTitleZhHans !== undefined) {
      set(
        "vndb_title_zh_hans",
        validateOptionalString(patch.vndbTitleZhHans, "VNDB 简体中文标题", 500),
      );
    }
    if (patch.vndbTitleEn !== undefined) {
      set(
        "vndb_title_en",
        validateOptionalString(patch.vndbTitleEn, "VNDB 英文标题", 500),
      );
    }
    if (patch.ratingBangumi !== undefined) {
      set(
        "rating_bangumi",
        validateOptionalNumber(patch.ratingBangumi, "Bangumi 评分"),
      );
    }
    if (patch.lastPlayedAt !== undefined) {
      set("last_played_at", validateIsoDateTime(patch.lastPlayedAt, "最后启动时间"));
    }

    const titles = patch.titles !== undefined ? normalizeTitles(patch.titles) : null;
    const labelIds =
      patch.labelIds !== undefined ? normalizeLabelIds(patch.labelIds) : null;
    if (labelIds) await this.assertLabelsExist(labelIds);

    const timestamp = this.now();
    if (sets.length) {
      sets.push("updated_at = ?");
      params.push(timestamp, id);
      try {
        await this.db.execute(
          `UPDATE games SET ${sets.join(", ")} WHERE id = ?`,
          params,
        );
      } catch (error) {
        if (isUniqueConstraintError(error)) {
          throw new ConflictError("该游戏目录已存在于库中");
        }
        throw error;
      }
    }

    if (titles) await this.replaceTitles(id, titles);
    if (labelIds) await this.replaceLabels(id, labelIds);
    if (!sets.length && (titles !== null || labelIds !== null)) {
      await this.db.execute("UPDATE games SET updated_at = ? WHERE id = ?", [
        timestamp,
        id,
      ]);
    }

    return (await this.get(id)) as GameDetail;
  }

  async get(id: string): Promise<GameDetail | null> {
    const rows = await this.db.select<GameRow[]>(
      `SELECT g.*, c.url AS cover_url, c.source AS cover_source
       FROM games g
       LEFT JOIN game_covers c ON c.game_id = g.id
       WHERE g.id = ?`,
      [id],
    );
    const row = rows[0];
    if (!row) return null;

    const titleRows = await this.db.select<GameTitleRow[]>(
      `SELECT game_id, kind, language, title
       FROM game_titles WHERE game_id = ? ORDER BY kind ASC, language ASC, title ASC`,
      [id],
    );
    const labelRows = await this.db.select<LabelRow[]>(
      `SELECT l.id, l.name, l.color, l.position, l.group_id
       FROM labels l
       INNER JOIN game_labels gl ON gl.label_id = l.id
       WHERE gl.game_id = ?
       ORDER BY l.position ASC, l.id ASC`,
      [id],
    );
    const externalLinks = await new ExternalLinksRepository(this.db).listByGame(id);

    return {
      ...mapGame(row),
      titles: titleRows.map(mapGameTitle),
      labels: labelRows.map(mapLabel),
      externalLinks,
    };
  }

  private buildListFilter(options: GameListOptions): {
    where: string[];
    params: unknown[];
  } {
    const params: unknown[] = [];
    const where: string[] = [];

    if (options.labelId != null) {
      where.push(
        "EXISTS (SELECT 1 FROM game_labels gl WHERE gl.game_id = g.id AND gl.label_id = ?)",
      );
      params.push(assertPositiveInteger(options.labelId, "标签 ID"));
    }
    if (options.labelGroupId != null) {
      where.push(
        `EXISTS (
          SELECT 1 FROM game_labels gl
          JOIN labels l ON l.id = gl.label_id
          WHERE gl.game_id = g.id AND l.group_id = ?
        )`,
      );
      params.push(assertPositiveInteger(options.labelGroupId, "标签组 ID"));
    }
    if (options.status != null) {
      where.push("g.status = ?");
      params.push(validateStatus(options.status));
    }
    const search = options.search?.trim();
    if (search) {
      const pattern = `%${escapeLikePattern(search)}%`;
      const titleExpr = effectiveTitleSql(
        validateNameLanguage(options.nameLanguage),
      );
      where.push(
        `(${titleExpr} LIKE ? ESCAPE '\\' OR g.display_title LIKE ? ESCAPE '\\' OR EXISTS (SELECT 1 FROM game_titles t WHERE t.game_id = g.id AND t.title LIKE ? ESCAPE '\\'))`,
      );
      params.push(pattern, pattern, pattern);
    }
    return { where, params };
  }

  private buildListOrder(options: GameListOptions): string[] {
    const sortBy = options.sortBy ?? "title";
    if (!(GAME_SORT_FIELDS as readonly string[]).includes(sortBy)) {
      throw new ValidationError("排序字段无效");
    }
    const sortDir = options.sortDir ?? "asc";
    if (sortDir !== "asc" && sortDir !== "desc") {
      throw new ValidationError("排序方向无效");
    }
    const direction = sortDir === "asc" ? "ASC" : "DESC";
    const titleExpr = effectiveTitleSql(validateNameLanguage(options.nameLanguage));

    const order: string[] = [];
    switch (sortBy as GameSortField) {
      case "title":
        order.push(`${titleExpr} COLLATE NOCASE ${direction}`, "g.id ASC");
        break;
      case "status":
        order.push(`g.status ${direction}`);
        break;
      case "vote":
        order.push("(g.vote IS NULL) ASC", `g.vote ${direction}`);
        break;
      case "startDate":
        order.push("(g.start_date IS NULL) ASC", `g.start_date ${direction}`);
        break;
      case "finishDate":
        order.push("(g.finish_date IS NULL) ASC", `g.finish_date ${direction}`);
        break;
      case "vndbAverage":
        order.push(
          "(g.vndb_average IS NULL) ASC",
          `g.vndb_average ${direction}`,
        );
        break;
    }
    if (sortBy !== "title") {
      order.push(`${titleExpr} COLLATE NOCASE ASC`, "g.id ASC");
    }
    return order;
  }

  async list(options: GameListOptions = {}): Promise<Game[]> {
    const filter = this.buildListFilter(options);
    const whereSql = filter.where.length
      ? ` WHERE ${filter.where.join(" AND ")}`
      : "";
    const sql = `SELECT g.*, c.url AS cover_url, c.source AS cover_source
                 FROM games g
                 LEFT JOIN game_covers c ON c.game_id = g.id${whereSql}
                 ORDER BY ${this.buildListOrder(options).join(", ")}`;

    const rows = await this.db.select<GameRow[]>(sql, filter.params);
    return rows.map(mapGame);
  }

  async listPage(options: PagedGameListOptions = {}): Promise<GameListPage> {
    const page = options.page ?? 1;
    const pageSize = options.pageSize ?? 20;
    if (!Number.isInteger(page) || page < 1) {
      throw new ValidationError("页码必须是正整数");
    }
    if (!Number.isInteger(pageSize) || pageSize < 1 || pageSize > 100) {
      throw new ValidationError("每页条数必须是 1–100 之间的整数");
    }
    const filter = this.buildListFilter(options);
    const whereSql = filter.where.length
      ? ` WHERE ${filter.where.join(" AND ")}`
      : "";
    const countRows = await this.db.select<Array<{ total: number }>>(
      `SELECT COUNT(*) AS total FROM games g${whereSql}`,
      filter.params,
    );
    const total = Number(countRows[0]?.total ?? 0);
    const rows = await this.db.select<GameRow[]>(
      `SELECT g.*, c.url AS cover_url, c.source AS cover_source
       FROM games g
       LEFT JOIN game_covers c ON c.game_id = g.id${whereSql}
       ORDER BY ${this.buildListOrder(options).join(", ")}
       LIMIT ? OFFSET ?`,
      [...filter.params, pageSize, (page - 1) * pageSize],
    );
    return {
      items: rows.map(mapGame),
      total,
      page,
      pageSize,
    };
  }

  async getRecentlyPlayed(): Promise<Game | null> {
    const rows = await this.db.select<GameRow[]>(
      `SELECT g.*, c.url AS cover_url, c.source AS cover_source
       FROM games g
       LEFT JOIN game_covers c ON c.game_id = g.id
       WHERE g.last_played_at IS NOT NULL
       ORDER BY g.last_played_at DESC, g.updated_at DESC, g.id ASC
       LIMIT 1`,
    );
    return rows[0] ? mapGame(rows[0]) : null;
  }

  async remove(id: string): Promise<void> {
    const gameId = validateRequiredString(id, "游戏 ID", 100);
    await this.db.execute("DELETE FROM game_labels WHERE game_id = ?", [gameId]);
    await this.db.execute("DELETE FROM character_appearances WHERE game_id = ?", [
      gameId,
    ]);
    await this.db.execute("DELETE FROM external_links WHERE game_id = ?", [gameId]);
    await this.db.execute("DELETE FROM game_titles WHERE game_id = ?", [gameId]);
    await this.db.execute("DELETE FROM game_covers WHERE game_id = ?", [gameId]);
    await this.db.execute("DELETE FROM games WHERE id = ?", [gameId]);
  }
}

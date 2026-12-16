import type { SqlExecutor } from "../db/executor";
import { ValidationError } from "../errors";
import {
  GAME_COVER_SOURCES,
  type GameCoverSource,
} from "../types/domain";
import { validateRequiredString } from "../utils/validation";

const MAX_COVER_URL_LENGTH = 8_000_000;

export interface GameCover {
  gameId: string;
  source: GameCoverSource;
  url: string;
  updatedAt: string;
}

interface GameCoverRow {
  game_id: string;
  source: string;
  url: string;
  updated_at: string;
}

function mapCover(row: GameCoverRow): GameCover {
  return {
    gameId: row.game_id,
    source: row.source as GameCoverSource,
    url: row.url,
    updatedAt: row.updated_at,
  };
}

function validateGameId(gameId: string): string {
  return validateRequiredString(gameId, "游戏 ID", 100);
}

function validateSource(source: GameCoverSource): GameCoverSource {
  if (!(GAME_COVER_SOURCES as readonly string[]).includes(source)) {
    throw new ValidationError("封面来源无效");
  }
  return source;
}

function validateCoverUrl(url: string): string {
  const value = validateRequiredString(url, "封面地址", MAX_COVER_URL_LENGTH);
  if (!/^(https?:\/\/|data:image\/)/i.test(value)) {
    throw new ValidationError("封面地址必须是图片链接或 data URL");
  }
  return value;
}

export class GameCoversRepository {
  constructor(
    private readonly db: SqlExecutor,
    private readonly now: () => string = () => new Date().toISOString(),
  ) {}

  async get(gameId: string): Promise<GameCover | null> {
    const rows = await this.db.select<GameCoverRow[]>(
      `SELECT game_id, source, url, updated_at FROM game_covers WHERE game_id = ?`,
      [validateGameId(gameId)],
    );
    return rows[0] ? mapCover(rows[0]) : null;
  }

  async set(
    gameId: string,
    source: GameCoverSource,
    url: string,
  ): Promise<GameCover> {
    const id = validateGameId(gameId);
    const validSource = validateSource(source);
    const validUrl = validateCoverUrl(url);
    const timestamp = this.now();
    await this.db.execute(
      `INSERT INTO game_covers (game_id, source, url, updated_at)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(game_id) DO UPDATE SET
         source = excluded.source,
         url = excluded.url,
         updated_at = excluded.updated_at`,
      [id, validSource, validUrl, timestamp],
    );
    const cover = await this.get(id);
    if (!cover) throw new Error("保存封面后无法读取记录");
    return cover;
  }

  /**
   * Applies a VNDB cover only while the user has not chosen a custom one.
   * Returns the cover that is effective after the call.
   */
  async setVndb(gameId: string, url: string): Promise<GameCover> {
    const existing = await this.get(gameId);
    if (existing?.source === "custom") return existing;
    return this.set(gameId, "vndb", url);
  }

  async remove(gameId: string): Promise<void> {
    await this.db.execute("DELETE FROM game_covers WHERE game_id = ?", [
      validateGameId(gameId),
    ]);
  }
}

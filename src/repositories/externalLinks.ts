import type { SqlExecutor } from "../db/executor";
import {
  ConflictError,
  isUniqueConstraintError,
  NotFoundError,
  ValidationError,
} from "../errors";
import {
  LINK_PROVIDERS,
  type ExternalLink,
  type LinkProvider,
} from "../types/domain";
import {
  validateOptionalString,
  validateRequiredString,
} from "../utils/validation";

interface ExternalLinkRow {
  game_id: string;
  provider: string;
  external_id: string;
  matched_title: string | null;
  url: string | null;
  linked_at: string;
}

export interface ExternalLinkOptions {
  matchedTitle?: string | null;
  url?: string | null;
}

function validateProvider(provider: LinkProvider): LinkProvider {
  if (!(LINK_PROVIDERS as readonly string[]).includes(provider)) {
    throw new ValidationError("不支持的资料来源");
  }
  return provider;
}

function validateGameId(gameId: string): string {
  return validateRequiredString(gameId, "游戏 ID", 100);
}

function validateExternalId(externalId: string): string {
  return validateRequiredString(externalId, "外部条目 ID", 100);
}

function validateUrl(url: string | null | undefined): string | null {
  if (url == null) return null;
  const trimmed = url.trim();
  if (!trimmed) return null;
  if (!/^https?:\/\//i.test(trimmed)) {
    throw new ValidationError("外部链接必须是 http(s) URL");
  }
  return trimmed;
}

function mapExternalLink(row: ExternalLinkRow): ExternalLink {
  return {
    gameId: row.game_id,
    provider: row.provider as LinkProvider,
    externalId: row.external_id,
    matchedTitle: row.matched_title,
    url: row.url,
    linkedAt: row.linked_at,
  };
}

export class ExternalLinksRepository {
  constructor(
    private readonly db: SqlExecutor,
    private readonly now: () => string = () => new Date().toISOString(),
  ) {}

  async listByGame(gameId: string): Promise<ExternalLink[]> {
    const rows = await this.db.select<ExternalLinkRow[]>(
      `SELECT game_id, provider, external_id, matched_title, url, linked_at
       FROM external_links WHERE game_id = ? ORDER BY provider ASC`,
      [gameId],
    );
    return rows.map(mapExternalLink);
  }

  async findByExternalId(
    provider: LinkProvider,
    externalId: string,
  ): Promise<ExternalLink | null> {
    validateProvider(provider);
    const rows = await this.db.select<ExternalLinkRow[]>(
      `SELECT game_id, provider, external_id, matched_title, url, linked_at
       FROM external_links WHERE provider = ? AND external_id = ?`,
      [provider, validateExternalId(externalId)],
    );
    return rows[0] ? mapExternalLink(rows[0]) : null;
  }

  async listByProvider(provider: LinkProvider): Promise<ExternalLink[]> {
    const rows = await this.db.select<ExternalLinkRow[]>(
      `SELECT game_id, provider, external_id, matched_title, url, linked_at
       FROM external_links WHERE provider = ? ORDER BY game_id ASC`,
      [validateProvider(provider)],
    );
    return rows.map(mapExternalLink);
  }

  async link(
    gameId: string,
    provider: LinkProvider,
    externalId: string,
    options: ExternalLinkOptions = {},
  ): Promise<ExternalLink> {
    const id = validateGameId(gameId);
    const validatedProvider = validateProvider(provider);
    const external = validateExternalId(externalId);
    const matchedTitle = validateOptionalString(options.matchedTitle, "匹配标题", 500);
    const url = validateUrl(options.url);

    const games = await this.db.select<Array<{ id: string }>>(
      "SELECT id FROM games WHERE id = ?",
      [id],
    );
    if (!games[0]) throw new NotFoundError("游戏不存在");

    const conflict = await this.findByExternalId(validatedProvider, external);
    if (conflict && conflict.gameId !== id) {
      throw new ConflictError(`该 ${validatedProvider} 条目已关联到另一款游戏`);
    }

    try {
      await this.db.execute(
        `INSERT INTO external_links
           (game_id, provider, external_id, matched_title, url, linked_at)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(game_id, provider) DO UPDATE SET
           external_id = excluded.external_id,
           matched_title = excluded.matched_title,
           url = excluded.url,
           linked_at = excluded.linked_at`,
        [id, validatedProvider, external, matchedTitle, url, this.now()],
      );
    } catch (error) {
      if (isUniqueConstraintError(error)) {
        throw new ConflictError("该游戏已关联同来源的其他条目");
      }
      throw error;
    }

    const rows = await this.db.select<ExternalLinkRow[]>(
      `SELECT game_id, provider, external_id, matched_title, url, linked_at
       FROM external_links WHERE game_id = ? AND provider = ?`,
      [id, validatedProvider],
    );
    const row = rows[0];
    if (!row) throw new Error("关联外部条目后无法读取记录");
    return mapExternalLink(row);
  }

  async unlink(gameId: string, provider: LinkProvider): Promise<void> {
    validateProvider(provider);
    await this.db.execute(
      "DELETE FROM external_links WHERE game_id = ? AND provider = ?",
      [validateGameId(gameId), provider],
    );
  }
}

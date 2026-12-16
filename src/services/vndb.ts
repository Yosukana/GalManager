import { NotFoundError, ValidationError, errorMessage } from "../errors";
import type { CharactersRepository } from "../repositories/characters";
import type { ExternalLinksRepository } from "../repositories/externalLinks";
import type { GameCoversRepository } from "../repositories/gameCovers";
import type { GamesRepository } from "../repositories/games";
import type { ProviderCacheRepository } from "../repositories/providerCache";
import type { SettingsRepository } from "../repositories/settings";
import type { ExternalLink, GameDetail } from "../types/domain";
import type { GameCharacter } from "../types/character";
import type {
  VndbAuthInfo,
  VndbCharacter,
  VndbUserEntry,
  VndbVn,
  VndbVnSummary,
} from "../types/vndb";
import { SETTING_KEYS } from "./settingsKeys";
import {
  VndbClient,
  isVndbVnId,
  type VndbApi,
} from "./vndbClient";
import {
  VNDB_COLLECTION_FIELDS,
  buildVndbCollectionPatch,
  mergeVndbEntryIntoLocal,
  type VndbCollectionField,
} from "./vndbCollection";
import { mapVndbCharactersForVn } from "./vndbCharacters";
import { extractVndbTitleVariants } from "../utils/vndb";

const VN_TTL_MS = 24 * 60 * 60 * 1000;
const CHARACTER_TTL_MS = VN_TTL_MS;
const USER_ENTRY_TTL_MS = 5 * 60 * 1000;

export interface CachedValue<T> {
  data: T;
  fetchedAt: string;
  fromCache: boolean;
  warning?: string;
}

export interface VndbServiceDeps {
  cache: ProviderCacheRepository;
  links: ExternalLinksRepository;
  games: GamesRepository;
  characters: CharactersRepository;
  covers?: GameCoversRepository;
  settings: SettingsRepository;
  getToken: () => Promise<string | null>;
  client?: VndbApi;
  now?: () => Date;
}

export interface FetchOptions {
  force?: boolean;
}

export interface VndbPushOutcome {
  synced: true;
  updated: boolean;
  game: GameDetail;
  entry: CachedValue<VndbUserEntry | null> | null;
  warning?: string;
}

export interface VndbCollectionMergeResult {
  entry: CachedValue<VndbUserEntry | null>;
  game: GameDetail;
  mergedFields: VndbCollectionField[];
}

export class VndbService {
  private readonly cache: ProviderCacheRepository;
  private readonly links: ExternalLinksRepository;
  private readonly games: GamesRepository;
  private readonly characters: CharactersRepository;
  private readonly covers?: GameCoversRepository;
  private readonly settings: SettingsRepository;
  private readonly getToken: () => Promise<string | null>;
  private readonly client: VndbApi;
  private readonly now: () => Date;

  constructor(deps: VndbServiceDeps) {
    this.cache = deps.cache;
    this.links = deps.links;
    this.games = deps.games;
    this.characters = deps.characters;
    this.covers = deps.covers;
    this.settings = deps.settings;
    this.getToken = deps.getToken;
    this.client = deps.client ?? new VndbClient();
    this.now = deps.now ?? (() => new Date());
  }

  private async cached<T>(
    kind: string,
    cacheKey: string,
    ttlMs: number,
    force: boolean,
    loader: () => Promise<T>,
  ): Promise<CachedValue<T>> {
    const entry = await this.cache.get("vndb", kind, cacheKey);
    let cachedData: T | undefined;
    if (entry) {
      try {
        cachedData = JSON.parse(entry.payload) as T;
      } catch {
        cachedData = undefined;
      }
    }
    const now = this.now();
    if (
      !force &&
      entry &&
      cachedData !== undefined &&
      entry.expiresAt &&
      Date.parse(entry.expiresAt) > now.getTime()
    ) {
      return { data: cachedData, fetchedAt: entry.fetchedAt, fromCache: true };
    }
    try {
      const data = await loader();
      const fetchedAt = now.toISOString();
      await this.cache.set({
        provider: "vndb",
        kind,
        cacheKey,
        payload: JSON.stringify(data),
        fetchedAt,
        expiresAt: new Date(now.getTime() + ttlMs).toISOString(),
      });
      return { data, fetchedAt, fromCache: false };
    } catch (error) {
      if (entry && cachedData !== undefined) {
        return {
          data: cachedData,
          fetchedAt: entry.fetchedAt,
          fromCache: true,
          warning: `刷新失败，已显示过期缓存：${errorMessage(error)}`,
        };
      }
      throw error;
    }
  }

  private async resolveUser(): Promise<{ userId: string; token: string | null }> {
    const stored = (await this.settings.get(SETTING_KEYS.vndbUserId))?.trim() ?? "";
    const token = (await this.getToken())?.trim() || null;
    let userId = stored;
    if (!userId && token) {
      const info = await this.client.authInfo(token);
      userId = info.id;
    }
    if (!userId) {
      throw new ValidationError("未配置 VNDB 用户 ID，且没有可用的 VNDB Token");
    }
    if (!/^u\d+$/.test(userId)) {
      throw new ValidationError("VNDB 用户 ID 格式不正确，应类似 u12345");
    }
    return { userId, token };
  }

  async authInfo(): Promise<VndbAuthInfo> {
    const token = (await this.getToken())?.trim();
    if (!token) {
      throw new ValidationError("请先在“账号与 API 凭据”中保存 VNDB Token");
    }
    return this.client.authInfo(token);
  }

  async search(query: string): Promise<VndbVnSummary[]> {
    return this.client.searchVns(query);
  }

  async getVn(vnId: string, options: FetchOptions = {}): Promise<CachedValue<VndbVn>> {
    const id = vnId.trim();
    if (!isVndbVnId(id)) {
      throw new ValidationError("VNDB 条目 ID 格式不正确，应类似 v12345");
    }
    return this.cached<VndbVn>(
      "vn",
      id,
      VN_TTL_MS,
      options.force === true,
      () => this.client.getVn(id),
    );
  }

  async getUserEntry(
    vnId: string,
    options: FetchOptions = {},
  ): Promise<CachedValue<VndbUserEntry | null>> {
    const id = vnId.trim();
    if (!isVndbVnId(id)) {
      throw new ValidationError("VNDB 条目 ID 格式不正确，应类似 v12345");
    }
    const { userId, token } = await this.resolveUser();
    return this.cached<VndbUserEntry | null>(
      "ulist",
      `${userId}:${id}`,
      USER_ENTRY_TTL_MS,
      options.force === true,
      () => this.client.getUserEntry(userId, id, token ?? undefined),
    );
  }

  async getCharacters(
    vnId: string,
    options: FetchOptions = {},
  ): Promise<CachedValue<VndbCharacter[]>> {
    const id = vnId.trim();
    if (!isVndbVnId(id)) {
      throw new ValidationError("VNDB 条目 ID 格式不正确，应类似 v12345");
    }
    return this.cached<VndbCharacter[]>(
      "vn_characters",
      id,
      CHARACTER_TTL_MS,
      options.force === true,
      () => this.client.getCharactersByVn(id),
    );
  }

  private async requireLink(gameId: string): Promise<ExternalLink> {
    const detail = await this.games.get(gameId);
    if (!detail) throw new NotFoundError("游戏不存在");
    const link = detail.externalLinks.find((item) => item.provider === "vndb");
    if (!link) throw new NotFoundError("该游戏尚未绑定 VNDB 条目");
    return link;
  }

  private async updateVndbCover(gameId: string, vn: VndbVn): Promise<void> {
    if (!this.covers || !vn.image?.url) return;
    await this.covers.setVndb(gameId, vn.image.url);
  }

  private async updateVndbMetadata(gameId: string, vn: VndbVn): Promise<void> {
    const titles = extractVndbTitleVariants(vn);
    await this.games.update(gameId, {
      ratingVndb: vn.rating ?? null,
      vndbAverage: vn.average ?? null,
      vndbTitleOriginal: titles.original,
      vndbTitleZhHans: titles.zhHans,
      vndbTitleEn: titles.en,
    });
  }

  /**
   * Fills unknown local collection fields from the cloud entry and returns
   * the resulting game. Unknown means local status 0, no vote/dates/notes.
   */
  private async applyEntryToLocal(
    gameId: string,
    entry: VndbUserEntry | null,
  ): Promise<{ game: GameDetail; mergedFields: VndbCollectionField[] }> {
    const detail = await this.games.get(gameId);
    if (!detail) throw new NotFoundError("游戏不存在");
    const { patch, mergedFields } = mergeVndbEntryIntoLocal(detail, entry);
    if (!mergedFields.length) return { game: detail, mergedFields };
    const game = await this.games.update(gameId, patch);
    return { game, mergedFields };
  }

  async mergeCollectionFromCloud(
    gameId: string,
    options: FetchOptions = {},
  ): Promise<VndbCollectionMergeResult> {
    const link = await this.requireLink(gameId);
    const entry = await this.getUserEntry(link.externalId, options);
    const merged = await this.applyEntryToLocal(gameId, entry.data);
    return {
      entry,
      game: merged.game,
      mergedFields: merged.mergedFields,
    };
  }

  /**
   * Rehydrates VNDB covers for linked games from cached VN payloads. Called
   * at startup so existing links show covers without extra API requests.
   */
  async syncCachedCovers(): Promise<void> {
    const links = await this.links.listByProvider("vndb");
    for (const link of links) {
      const cached = await this.cache.get("vndb", "vn", link.externalId);
      if (!cached) continue;
      try {
        const vn = JSON.parse(cached.payload) as VndbVn;
        await this.updateVndbMetadata(link.gameId, vn);
        if (!this.covers) continue;
        const existing = await this.covers.get(link.gameId);
        if (existing?.source === "custom") continue;
        if (vn.image?.url) await this.covers.setVndb(link.gameId, vn.image.url);
      } catch {
        // Ignore malformed cache payloads; a refresh will repair them.
      }
    }
  }

  async getGameVn(
    gameId: string,
    options: FetchOptions = {},
  ): Promise<CachedValue<VndbVn>> {
    const link = await this.requireLink(gameId);
    const result = await this.getVn(link.externalId, options);
    await this.updateVndbCover(gameId, result.data);
    await this.updateVndbMetadata(gameId, result.data);
    return result;
  }

  async getGameUserEntry(
    gameId: string,
    options: FetchOptions = {},
  ): Promise<CachedValue<VndbUserEntry | null>> {
    const link = await this.requireLink(gameId);
    return this.getUserEntry(link.externalId, options);
  }

  async getGameCharacters(
    gameId: string,
    options: FetchOptions = {},
  ): Promise<CachedValue<GameCharacter[]>> {
    const link = await this.requireLink(gameId);
    const [characters, vn] = await Promise.all([
      this.getCharacters(link.externalId, options),
      this.getVn(link.externalId, options),
    ]);
    const mapped = mapVndbCharactersForVn(link.externalId, characters.data, vn.data);
    const appearances = [];
    for (const item of mapped) {
      const characterId = await this.characters.upsertVndbCharacter(item.profile);
      appearances.push({
        characterId,
        role: item.role,
        spoiler: item.spoiler,
        voiceActors: item.voiceActors,
      });
    }
    await this.characters.setGameCharacters(gameId, appearances);
    const data = await this.characters.listByGame(gameId);
    const warning = characters.warning ?? vn.warning;
    return {
      data,
      fetchedAt: characters.fetchedAt,
      fromCache: characters.fromCache,
      ...(warning ? { warning } : {}),
    };
  }

  /**
   * Writes local collection fields to VNDB. Unknown local fields are first
   * filled from the remote account entry; known local fields win. Returns
   * null when the game has no VNDB link.
   */
  async pushGame(
    gameId: string,
    fields?: readonly VndbCollectionField[],
  ): Promise<VndbPushOutcome | null> {
    const detail = await this.games.get(gameId);
    if (!detail) throw new NotFoundError("游戏不存在");
    const link = detail.externalLinks.find((item) => item.provider === "vndb");
    if (!link) return null;

    const currentEntry = await this.getUserEntry(link.externalId, { force: true });
    const merged = await this.applyEntryToLocal(gameId, currentEntry.data);
    const patch = buildVndbCollectionPatch(
      merged.game,
      fields ?? VNDB_COLLECTION_FIELDS,
    );
    if (Object.keys(patch).length === 0) {
      return {
        synced: true,
        updated: false,
        game: merged.game,
        entry: currentEntry,
        ...(currentEntry.warning ? { warning: currentEntry.warning } : {}),
      };
    }
    const token = (await this.getToken())?.trim();
    if (!token) {
      throw new ValidationError("请先在“账号与 API 凭据”中保存 VNDB Token");
    }

    await this.client.updateUserEntry(link.externalId, token, patch);
    try {
      const entry = await this.getUserEntry(link.externalId, { force: true });
      const updated = await this.applyEntryToLocal(gameId, entry.data);
      return {
        synced: true,
        updated: true,
        game: updated.game,
        entry,
        ...(entry.warning ? { warning: entry.warning } : {}),
      };
    } catch (cause) {
      return {
        synced: true,
        updated: true,
        game: merged.game,
        entry: null,
        warning: `已写入 VNDB，但刷新收藏记录失败：${errorMessage(cause)}`,
      };
    }
  }

  async linkGame(gameId: string, vnId: string): Promise<GameDetail> {
    const id = vnId.trim();
    if (!isVndbVnId(id)) {
      throw new ValidationError("VNDB 条目 ID 格式不正确，应类似 v12345");
    }
    const result = await this.getVn(id, { force: true });
    const vn = result.data;
    await this.links.link(gameId, "vndb", id, {
      matchedTitle: vn.title,
      url: `https://vndb.org/${id}`,
    });
    await this.updateVndbMetadata(gameId, vn);
    await this.updateVndbCover(gameId, vn);
    const detail = await this.games.get(gameId);
    if (!detail) throw new NotFoundError("游戏不存在");
    return detail;
  }

  async unlinkGame(gameId: string): Promise<GameDetail> {
    const detail = await this.games.get(gameId);
    if (!detail) throw new NotFoundError("游戏不存在");
    await this.characters.clearGameCharacters(gameId);
    await this.links.unlink(gameId, "vndb");
    await this.games.update(gameId, {
      ratingVndb: null,
      vndbAverage: null,
      vndbTitleOriginal: null,
      vndbTitleZhHans: null,
      vndbTitleEn: null,
    });
    const next = await this.games.get(gameId);
    if (!next) throw new NotFoundError("游戏不存在");
    return next;
  }
}
